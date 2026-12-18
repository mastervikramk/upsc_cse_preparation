import hashlib
import logging
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.core.cache import cache
from django.core.mail import send_mail
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db.models import F
from django.utils import timezone
from ninja.errors import HttpError

from .delivery import delivery_failure
from .models import EmailChallenge

logger = logging.getLogger(__name__)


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


def check_limit(action, identifier, limit, seconds):
    key = limit_key(action, identifier)
    if not cache.add(key, 1, timeout=seconds) and cache.incr(key) > limit:
        raise HttpError(429, "Too many attempts. Wait a few minutes and try again.")


def limit_key(action, identifier):
    return action + ":" + hashlib.sha256(identifier.encode()).hexdigest()


def clear_login_failures(email):
    cache.delete(limit_key("login", email))


def send_code(request, email, purpose):
    if settings.EMAIL_BACKEND == "django.core.mail.backends.smtp.EmailBackend" and not (
        settings.EMAIL_HOST_USER and settings.EMAIL_HOST_PASSWORD
    ):
        raise HttpError(503, "Email delivery is not configured. Contact the app administrator.")
    check_limit("email-ip", request.META.get("REMOTE_ADDR", ""), 30, 3600)
    check_limit("email", email, 6, 3600)
    cooldown = f"code:{purpose}:{email}"
    if not cache.add(cooldown, True, timeout=60):
        raise HttpError(429, "Please wait a minute before requesting another code.")

    EmailChallenge.objects.filter(expires_at__lte=timezone.now()).delete()
    if purpose == "reset" and not student(email).exists():
        return
    if purpose == "signup" and get_user_model().objects.filter(username=student_username(email)).exists():
        return

    code = f"{secrets.randbelow(1_000_000):06d}"
    digest = make_password(code)
    challenge, _ = EmailChallenge.objects.update_or_create(
        email=email, purpose=purpose,
        defaults={"digest": digest, "attempts": 0, "expires_at": timezone.now() + timedelta(minutes=10)},
    )
    action = "create your account" if purpose == "signup" else "reset your password"
    try:
        sent = send_mail(
            "UPSC Prep | Verify your email" if purpose == "signup" else "UPSC Prep | Password reset",
            f"Use {code} to {action} on UPSC Prep. This code expires in 10 minutes.\n\n"
            "Never share this code. If you didn't request it, ignore this email.",
            settings.DEFAULT_FROM_EMAIL, [email],
        )
    except (OSError, ValueError) as exc:
        logger.error("Verification email failed. %s", delivery_failure(exc))
        sent = 0
    else:
        if not sent:
            logger.error("The mail backend accepted no verification messages.")
    if not sent:
        EmailChallenge.objects.filter(pk=challenge.pk, digest=digest).delete()
        cache.delete(cooldown)
        raise HttpError(503, "We couldn't send the email. Please try again later.")


def verify_code(request, email, purpose, code):
    check_limit("verify-ip", request.META.get("REMOTE_ADDR", ""), 60, 600)
    active = EmailChallenge.objects.filter(email=email, purpose=purpose, expires_at__gt=timezone.now())
    challenge = active.first()
    error = "This code is invalid or expired. Use the latest code or request a new one."
    if not challenge:
        raise HttpError(400, error)
    # Claim a try before checking. A resend replaces the digest and invalidates in-flight checks.
    current = active.filter(pk=challenge.pk, digest=challenge.digest)
    if not current.filter(attempts__lt=5).update(attempts=F("attempts") + 1):
        raise HttpError(400, error)
    if not re.fullmatch(r"[0-9]{6}", code) or not check_password(code, challenge.digest):
        raise HttpError(400, error)
    return current


def consume_code(verified):
    # Delete inside the account transaction. Only one submission may consume a code.
    if not verified.filter(expires_at__gt=timezone.now()).delete()[0]:
        raise HttpError(400, "This code is invalid or expired. Request a new one.")
