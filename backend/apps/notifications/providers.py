import base64
import smtplib
import socket
import ssl
import time
from email.utils import formataddr
from urllib.parse import urlsplit

import httpx
from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.mail import EmailMultiAlternatives, get_connection
from django.core.validators import validate_email

from .models import EmailOutbox

State = EmailOutbox.State
BREVO = "https://api.brevo.com/v3"
MEMORY = "django.core.mail.backends.locmem.EmailBackend"


class DeliveryFailure(Exception):
    """Only fixed categories enter the outbox and operator logs."""
    def __init__(self, reason, outcome=State.FAILED, wait=0):
        self.reason = reason
        self.outcome = outcome
        self.wait = wait
        super().__init__(reason)


def provider():
    if settings.EMAIL_BACKEND == MEMORY:
        return "memory"
    return "gmail" if settings.DEBUG else "brevo"


def configuration_error():
    if provider() == "memory":
        return ""
    if not (1 <= settings.EMAIL_TIMEOUT <= 30 and 1 <= settings.MAIL_MAX_ATTEMPTS <= 5
            and settings.MAIL_RETENTION > 0):
        return "Check delivery timeout, attempts and retention."
    if not settings.MAIL_SENDER_NAME or any(c in settings.MAIL_SENDER_NAME for c in "\r\n"):
        return "Invalid sender name."
    try:
        origin = urlsplit(settings.MAIL_ORIGIN)
        if (origin.scheme not in ("http", "https") or not origin.hostname or origin.username
                or origin.password or origin.path or origin.query or origin.fragment):
            return "Configure the application origin without a path."
        if not settings.DEBUG and origin.scheme != "https":
            return "Production links require HTTPS."
        for address in [settings.DEFAULT_FROM_EMAIL, settings.MAIL_SUPPORT,
                        settings.MAIL_REPLY_TO or settings.DEFAULT_FROM_EMAIL]:
            validate_email(address)
    except (ValidationError, ValueError):
        return "Configure the sender, reply address and application origin."
    if provider() == "gmail":
        if (settings.EMAIL_HOST != "smtp.gmail.com" or settings.EMAIL_PORT != 587 or
                not settings.EMAIL_USE_TLS or settings.DEFAULT_FROM_EMAIL != settings.EMAIL_HOST_USER):
            return "Use the Gmail sender and STARTTLS on port 587."
        if len(settings.EMAIL_HOST_PASSWORD) != 16 or not settings.EMAIL_HOST_PASSWORD.isascii():
            return "Configure a 16-character Google App Password."
    elif not settings.MAIL_ENABLED or not settings.BREVO_API_KEY or len(settings.BREVO_WEBHOOK_TOKEN) < 32:
        return "Brevo requires production enablement, an API key and a strong webhook token."
    return ""


def smtp_error(exc):
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        statuses = [result[0] for result in exc.recipients.values()]
        return DeliveryFailure("recipient_refused", State.RETRY if any(400 <= c < 500 for c in statuses) else State.FAILED)
    code = getattr(exc, "smtp_code", None)
    if isinstance(code, int):
        return DeliveryFailure(f"SMTP {code}", State.RETRY if 400 <= code < 500 else State.FAILED)
    if isinstance(exc, (ssl.SSLError, smtplib.SMTPNotSupportedError, ValueError)):
        return DeliveryFailure("smtp_configuration_or_tls")
    return DeliveryFailure("smtp_outcome_unknown", State.REVIEW)


def brevo_call(path, data=None):
    try:
        response = httpx.request("GET" if data is None else "POST", BREVO + path,
                                 headers={"api-key": settings.BREVO_API_KEY},
                                 json=data, timeout=settings.EMAIL_TIMEOUT, follow_redirects=False)
    except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout):
        raise DeliveryFailure("provider_unreachable", State.RETRY) from None
    except httpx.HTTPError:
        raise DeliveryFailure("provider_outcome_unknown", State.REVIEW if data else State.RETRY) from None
    if response.status_code >= 500 or response.status_code == 429:
        delay = response.headers.get("Retry-After", "")
        raise DeliveryFailure(f"HTTP {response.status_code}", State.RETRY,
                              int(delay) if delay.isdigit() and len(delay) <= 8 else 0)
    if not response.is_success:
        raise DeliveryFailure(f"HTTP {response.status_code}")
    try:
        result = response.json()
        if isinstance(result, dict):
            return result
    except ValueError:
        pass
    raise DeliveryFailure("invalid_provider_response", State.REVIEW if data else State.RETRY)


_verified_until = 0


def preflight(*, force=False):
    global _verified_until
    problem = configuration_error()
    if problem:
        raise DeliveryFailure(problem)
    if provider() == "gmail":
        try:
            with get_connection(fail_silently=False):
                pass
        except (OSError, ValueError) as exc:
            raise smtp_error(exc) from None
    if provider() == "brevo" and (force or time.monotonic() >= _verified_until):
        address = settings.DEFAULT_FROM_EMAIL.lower()
        domain = brevo_call("/senders/domains/" + address.rsplit("@", 1)[1])
        if not (domain.get("authenticated") is True and domain.get("verified") is True):
            raise DeliveryFailure("unverified_sender_domain")
        senders = brevo_call("/senders").get("senders", [])
        if not any(s.get("active") and s.get("email", "").lower() == address for s in senders):
            raise DeliveryFailure("inactive_sender")
        _verified_until = time.monotonic() + 300


def deliver(email, content, pdf=None):
    problem = configuration_error()
    if problem:
        raise DeliveryFailure("mail_not_configured")
    try:
        validate_email(email)
    except ValidationError:
        raise DeliveryFailure("invalid_recipient", State.CANCELLED) from None
    subject, text, html = content
    sender = settings.DEFAULT_FROM_EMAIL
    reply = settings.MAIL_REPLY_TO or sender
    if provider() == "brevo":
        preflight()
        body = {
            "sender": {"name": settings.MAIL_SENDER_NAME, "email": sender},
            "replyTo": {"email": reply}, "to": [{"email": email}],
            "subject": subject, "htmlContent": html, "textContent": text,
        }
        if pdf:
            body["attachment"] = [{"name": pdf[0], "content": base64.b64encode(pdf[1]).decode("ascii")}]
        message_id = brevo_call("/smtp/email", body).get("messageId")
        if not isinstance(message_id, str) or not 1 <= len(message_id) <= 255:
            raise DeliveryFailure("missing_provider_id", State.REVIEW)
        return message_id.strip("<>")
    message = EmailMultiAlternatives(subject, text, formataddr((settings.MAIL_SENDER_NAME, sender)),
                                     [email], reply_to=[reply])
    message.attach_alternative(html, "text/html")
    if pdf:
        message.attach(pdf[0], pdf[1], "application/pdf")
    try:
        if message.send() != 1:
            raise DeliveryFailure("not_accepted")
    except (ConnectionRefusedError, socket.gaierror):
        raise DeliveryFailure("smtp_unreachable", State.RETRY) from None
    except (OSError, ValueError) as exc:
        raise smtp_error(exc) from None
    return ""
