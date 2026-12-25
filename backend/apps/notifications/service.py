"""Transactional enqueue and challenge preparation. The database never contains a raw OTP."""
import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.utils import timezone
from django.utils.crypto import salted_hmac

from apps.accounts.credentials import student, student_username
from apps.accounts.models import EmailChallenge
from .billing import load_document
from .catalog import BILLING, OTP, SECURITY, TEMPLATES, render
from .models import EmailOutbox, EmailSuppression
from .providers import DeliveryFailure, provider

State = EmailOutbox.State


def key_for(namespace, value):
    return salted_hmac("notifications:" + namespace, value, algorithm="sha256").hexdigest()


def enqueue(kind, event_id, *, user=None, challenge=None, payload=None):
    if kind not in TEMPLATES or (kind in OTP) != (challenge is not None):
        raise ValueError("Unknown notification or missing challenge.")
    email = challenge.email if challenge else user.email
    if not email:
        raise ValueError("Missing notification address.")
    priority = 0 if kind in OTP else 1 if kind in SECURITY else 2 if kind in BILLING else 3
    job, _ = EmailOutbox.objects.get_or_create(
        event_key=key_for(kind, event_id),
        defaults=dict(kind=kind, provider=provider(), priority=priority, user=user,
                      generation=challenge.generation if challenge else None,
                      recipient_hash=key_for("recipient", email),
                      masked=email[0] + "***@" + email.rsplit("@", 1)[-1][:90],
                      payload=payload or {}),
    )
    return job


def valid_challenge(job):
    return EmailChallenge.objects.filter(
        generation=job.generation, purpose=job.kind.removesuffix("_code"),
        expires_at__gt=timezone.now() + timedelta(seconds=10), attempts__lt=5,
    )


def new_code():
    return f"{secrets.randbelow(1_000_000):06d}"


def prepare(job):
    if job.provider != provider():
        raise DeliveryFailure("wrong_environment", State.CANCELLED)
    if job.kind in OTP:
        challenge = valid_challenge(job).first()
        if not challenge:
            raise DeliveryFailure("expired_or_superseded", State.CANCELLED)
        email = challenge.email
        if challenge.purpose == "signup":
            eligible = not get_user_model().objects.filter(username=student_username(email)).exists()
        else:
            eligible = student(email).filter(date_joined__lte=job.created_at).exists()
        if not eligible:
            raise DeliveryFailure("ineligible", State.CANCELLED)
    else:
        user = job.user
        if not user or not user.is_active or user.is_staff or user.is_superuser:
            raise DeliveryFailure("inactive", State.CANCELLED)
        email = user.email
    if key_for("recipient", email) != job.recipient_hash:
        raise DeliveryFailure("recipient_changed", State.CANCELLED)
    if EmailSuppression.objects.filter(pk=job.recipient_hash).exists():
        raise DeliveryFailure("suppressed", State.BLOCKED)
    code = name = ""
    details = []
    pdf = None
    if job.kind in OTP:
        code = new_code()
        if not valid_challenge(job).update(digest=make_password(code)):
            raise DeliveryFailure("expired_or_superseded", State.CANCELLED)
    elif job.kind == "welcome":
        name = user.first_name
    elif job.kind == "new_browser":
        details = [("Browser", job.payload["browser"]), ("Device", job.payload["system"])]
    elif job.kind in BILLING:
        details = job.payload["details"]
        if job.payload.get("document"):
            pdf = load_document(user.pk, job.payload["document"], job.payload["digest"])
        elif job.kind == "invoice.issued":
            raise DeliveryFailure("missing_document")
    content = render(job.kind, name=name, code=code, timestamp=job.created_at,
                     details=details, attachment=bool(pdf))
    return email, content, pdf
