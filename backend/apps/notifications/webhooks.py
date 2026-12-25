import json
import secrets

from django.conf import settings
from django.db import transaction
from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from apps.accounts.credentials import normalize_email
from ninja.errors import HttpError
from .models import EmailOutbox, EmailProviderEvent, EmailSuppression
from .service import key_for

State = EmailOutbox.State
TRANSITIONS = {"delivered": State.DELIVERED, "hard_bounce": State.BOUNCED, "hardbounce": State.BOUNCED,
               "spam": State.BLOCKED, "blocked": State.BLOCKED, "invalid": State.BLOCKED,
               "soft_bounce": None, "softbounce": None, "deferred": None, "request": None}


@csrf_exempt
@require_POST
def brevo_webhook(request):
    # The only non-browser write. Authenticate before touching the payload.
    secret = settings.BREVO_WEBHOOK_TOKEN
    if (settings.DEBUG or not settings.MAIL_ENABLED or len(secret) < 32 or not secrets.compare_digest(
            request.headers.get("Authorization", "").encode(), ("Bearer " + secret).encode())):
        return HttpResponse(status=401)
    if request.content_type != "application/json" or len(request.body) > 65536:
        return HttpResponse(status=400)
    try:
        data = json.loads(request.body)
        kind = data["event"].lower()
        message_id = data["message-id"].strip("<>")
        recipient = key_for("recipient", normalize_email(data["email"]))
    except (ValueError, TypeError, AttributeError, KeyError, HttpError):
        return HttpResponse(status=400)
    if not message_id or len(message_id) > 255:
        return HttpResponse(status=400)
    if kind not in TRANSITIONS:
        return HttpResponse(status=204)
    with transaction.atomic():
        job = EmailOutbox.objects.select_for_update().filter(
            provider="brevo", provider_id=message_id, recipient_hash=recipient
        ).first()
        if not job:
            return HttpResponse(status=404)
        key = key_for("callback", f"{job.pk}:{kind}")
        _, created = EmailProviderEvent.objects.get_or_create(key=key, defaults={"job": job, "kind": kind})
        if created:
            outcome = TRANSITIONS[kind]
            if kind in ("hard_bounce", "hardbounce", "spam", "invalid"):
                EmailSuppression.objects.get_or_create(
                    recipient_hash=recipient, defaults={"masked": job.masked, "reason": kind}
                )
            if outcome and job.state not in (State.BOUNCED, State.BLOCKED):
                job.state = outcome
                job.save(update_fields=["state", "updated_at"])
    return HttpResponse(status=204)
