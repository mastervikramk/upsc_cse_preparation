import hashlib
import uuid
import re
import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password
from django.db import transaction
from django.utils.crypto import salted_hmac
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db.models import F
from django.utils import timezone
from ninja.errors import HttpError

from .models import EmailChallenge, RateLimitBucket


def normalize_email(value):
    email = value.strip().lower()
    try:
        validate_email(email)
        if len(email) > 254:
            raise ValidationError("Email too long")
        # Preserve existing Gmail account keys without changing other providers' aliases.
        if email.endswith("@gmail.com"):
            mailbox = email.rsplit("@", 1)[0].split("+")[0].replace(".", "")
            email = mailbox + "@gmail.com"
            validate_email(email)
    except ValidationError:
        raise HttpError(400, "Enter a valid email address.")
    return email


def student_username(email):
    # Django's User.username is limited to 150 characters.
    if len(email) <= 150:
        return email
    return "email-" + hashlib.sha256(email.encode()).hexdigest()


def student(email):
    return get_user_model().objects.filter(
        username=student_username(email), email=email, is_staff=False, is_superuser=False, is_active=True
    )


def limit_key(action, identifier):
    return salted_hmac("rate:" + action, identifier, algorithm="sha256").hexdigest()


def check_limit(action, identifier, limit, seconds):
    now = timezone.now()
    with transaction.atomic():
        bucket, _ = RateLimitBucket.objects.select_for_update().get_or_create(
            key=limit_key(action, identifier), defaults={"expires_at": now + timedelta(seconds=seconds)}
        )
        if bucket.expires_at <= now:
            bucket.count = 0
            bucket.expires_at = now + timedelta(seconds=seconds)
        if bucket.count >= limit:
            if limit == 1:
                raise HttpError(429, "Please wait a minute before requesting another code.")
            raise HttpError(429, "Too many attempts. Wait a few minutes and try again.")
        bucket.count += 1
        bucket.save(update_fields=["count", "expires_at"])


def clear_login_failures(email):
    RateLimitBucket.objects.filter(key=limit_key("login", email)).delete()


def binding(request, purpose):
    if purpose != "change":
        return ""
    return salted_hmac("change-session", request.session.session_key, algorithm="sha256").hexdigest()


def send_code(request, email, purpose):
    from apps.notifications.providers import configuration_error
    from apps.notifications.service import enqueue

    if configuration_error():
        raise HttpError(503, "Email delivery is not configured. Contact the app administrator.")
    check_limit("email-ip", request.META.get("REMOTE_ADDR", ""), 30, 3600)
    # Eligibility is checked by the worker. Public responses follow the same
    # database path and never wait for a provider or disclose user existence.
    with transaction.atomic():
        # Rejected resends count against the network limit, not the inbox allowance.
        check_limit("cooldown:" + purpose, email, 1, 60)
        check_limit("email", email, 6, 3600)
        challenge, _ = EmailChallenge.objects.update_or_create(
            email=email, purpose=purpose,
            defaults={"generation": uuid.uuid4(), "binding": binding(request, purpose),
                      "digest": "", "attempts": 0, "expires_at": timezone.now() + timedelta(minutes=10)},
        )
        enqueue(purpose + "_code", str(challenge.generation), challenge=challenge)


def verify_code(request, email, purpose, code):
    check_limit("verify-ip", request.META.get("REMOTE_ADDR", ""), 60, 600)
    active = EmailChallenge.objects.filter(
        email=email, purpose=purpose, expires_at__gt=timezone.now(), binding=binding(request, purpose)
    ).exclude(digest="")
    challenge = active.first()
    error = "This code is invalid or expired. Use the latest code or request a new one."
    if not challenge:
        raise HttpError(400, error)
    # Claim a try before checking. A resend replaces the digest and invalidates in-flight checks.
    current = active.filter(pk=challenge.pk, generation=challenge.generation, digest=challenge.digest)
    if not current.filter(attempts__lt=5).update(attempts=F("attempts") + 1):
        raise HttpError(400, error)
    if not re.fullmatch(r"[0-9]{6}", code) or not check_password(code, challenge.digest):
        raise HttpError(400, error)
    return current


def consume_code(verified):
    # Delete inside the account transaction. Only one submission may consume a code.
    if not verified.filter(expires_at__gt=timezone.now()).delete()[0]:
        raise HttpError(400, "This code is invalid or expired. Request a new one.")
