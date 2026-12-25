import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import login, logout
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.utils import timezone
from django.utils.crypto import salted_hmac
from ninja.security import SessionAuth

from .models import AccountSecurity, RecognizedBrowser, SecurityEvent


class PublicCSRF(SessionAuth):
    """Use Ninja's cookie CSRF check even for anonymous POSTs."""
    def authenticate(self, request, key):
        return True


def current_student(request):
    user = request.user
    if not user.is_authenticated or not user.is_active or user.is_staff or user.is_superuser:
        return None
    now = int(timezone.now().timestamp())
    session = request.session
    remaining = session.get("started", 0) + settings.SESSION_ABSOLUTE_AGE - now
    if (remaining <= 0 or now - session.get("seen", 0) >= settings.SESSION_COOKIE_AGE
            or not AccountSecurity.objects.filter(user=user, version=session.get("version")).exists()):
        logout(request)
        return None
    if now - session["seen"] >= 60:
        session["seen"] = now
        session.set_expiry(min(settings.SESSION_COOKIE_AGE, remaining))
    return user


class StudentAuth(SessionAuth):
    def authenticate(self, request, key):
        return current_student(request)


def stamp(session, version):
    session["version"] = version
    session["started"] = session["seen"] = int(timezone.now().timestamp())
    session.set_expiry(settings.SESSION_COOKIE_AGE)


def identity(user):
    return {"id": user.pk, "username": user.first_name or user.username}


def result(request, **fields):
    response = JsonResponse({**fields, "csrf": get_token(request)})
    response["Cache-Control"] = "no-store"
    return response


def browser_info(request):
    agent = request.headers.get("User-Agent", "")
    browser = next((label for key, label in [
        ("Edg/", "Microsoft Edge"), ("Firefox/", "Firefox"), ("Chrome/", "Chrome"),
        ("Safari/", "Safari")
    ] if key in agent), "Unknown browser")
    system = next((label for key, label in [
        ("Android", "Android"), ("iPhone", "iOS"), ("iPad", "iPadOS"),
        ("Windows", "Windows"), ("Macintosh", "macOS"), ("Linux", "Linux")
    ] if key in agent), "Unknown system")
    return {"browser": browser, "system": system}


def start_session(request, user, *, joining=False):
    from apps.notifications.service import enqueue

    security, _ = AccountSecurity.objects.select_for_update().get_or_create(user=user)
    security.previous_login = user.last_login
    security.save(update_fields=["previous_login"])
    if request.user.is_authenticated and request.user.pk == user.pk:
        # Django already rotates anonymous sessions and flushes a different user's session.
        request.session.cycle_key()
    login(request, user)
    stamp(request.session, security.version)
    now = timezone.now()
    cookie = request.COOKIES.get("prep_browser", "")
    digest = browser_digest(user, cookie)
    known = bool(re.fullmatch(r"[A-Za-z0-9_-]{43}", cookie)) and RecognizedBrowser.objects.filter(
        user=user, digest=digest, expires_at__gt=now
    ).exists()
    response = result(request, **identity(user))
    if not known:
        cookie = secrets.token_urlsafe(32)
        RecognizedBrowser.objects.create(
            user=user, digest=browser_digest(user, cookie), expires_at=now + timedelta(days=90)
        )
        response.set_cookie("prep_browser", cookie, max_age=90 * 86400, httponly=True,
                            secure=settings.SESSION_COOKIE_SECURE, samesite="Lax")
    kind = "welcome" if joining else "login" if known else "new_browser"
    event = SecurityEvent.objects.create(user=user, kind=kind)
    if joining or not known:
        enqueue(kind, f"security:{event.pk}", user=user,
                payload={} if joining else browser_info(request))
    return response


def browser_digest(user, cookie):
    return salted_hmac("recognized-browser", f"{user.pk}:{cookie}", algorithm="sha256").hexdigest()
