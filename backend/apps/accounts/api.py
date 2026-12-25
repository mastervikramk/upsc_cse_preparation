from typing import Literal

from django.contrib.auth import authenticate, get_user_model, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import F
from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from ninja.errors import HttpError
from pydantic import Field

from apps.syllabus.models import Subtopic
from apps.notifications.service import enqueue
from .auth import PublicCSRF, StudentAuth, current_student, identity, result, start_session
from .credentials import (
    check_limit, clear_login_failures, consume_code, normalize_email, student_username, send_code, student, verify_code,
)
from .models import AccountSecurity, EmailChallenge, RecognizedBrowser, SecurityEvent, UserSubtopicProgress

User = get_user_model()
router = Router()


class CodeRequest(Schema):
    email: str
    purpose: Literal["signup", "reset"]


class LoginIn(Schema):
    email: str
    password: str


class VerificationIn(LoginIn):
    code: str


class RegisterIn(VerificationIn):
    name: str = ""


class CurrentPassword(Schema):
    current_password: str


class ChangePassword(Schema):
    code: str
    password: str


@router.get("/session")
def bootstrap(request):
    user = current_student(request)
    return result(request, user=identity(user) if user else None)


def check_password_strength(user, password):
    if len(password) > 128:
        raise HttpError(400, "Use a password with at most 128 characters.")
    try:
        validate_password(password, user)
    except ValidationError as exc:
        raise HttpError(400, " ".join(exc.messages))


@router.post("/code", auth=PublicCSRF())
def request_code(request, payload: CodeRequest):
    send_code(request, normalize_email(payload.email), payload.purpose)
    return {"ok": True, "retry_after": 60}


@router.post("/register", auth=PublicCSRF())
def register(request, payload: RegisterIn):
    email = normalize_email(payload.email)
    name = payload.name.strip() or email.split("@")[0].capitalize()[:60]
    if len(name) > 60 or not name.isprintable():
        raise HttpError(400, "Use a single-line name with up to 60 characters.")
    user = User(username=student_username(email), email=email, first_name=name)
    check_password_strength(user, payload.password)
    verified = verify_code(request, email, "signup", payload.code)
    user.set_password(payload.password)
    try:
        with transaction.atomic():
            consume_code(verified)
            user.save(force_insert=True)
            clear_login_failures(email)
            return start_session(request, user, joining=True)
    except IntegrityError:
        raise HttpError(409, "Could not create the account. Try signing in instead.") from None


def limit_login(request, email):
    check_limit("login-ip", request.META.get("REMOTE_ADDR", ""), 60, 300)
    check_limit("login", email, 10, 300)


@router.post("/login", auth=PublicCSRF())
def login(request, payload: LoginIn):
    email = normalize_email(payload.email)
    limit_login(request, email)
    user = None
    if len(payload.password) <= 128:
        user = authenticate(request, username=student_username(email), password=payload.password)
    if not user or user.is_staff or user.is_superuser or user.email != email:
        raise HttpError(401, "Incorrect email address or UPSC Prep password.")
    with transaction.atomic():
        # Don't issue a session if a concurrent reset replaced the password.
        if not student(email).select_for_update().filter(pk=user.pk, password=user.password).first():
            raise HttpError(401, "Sign in again.")
        clear_login_failures(email)
        return start_session(request, user)


def revoke_all(user):
    AccountSecurity.objects.get_or_create(user=user)
    AccountSecurity.objects.filter(user=user).update(version=F("version") + 1)
    EmailChallenge.objects.filter(email=user.email).delete()
    RecognizedBrowser.objects.filter(user=user).delete()


def end_session(request, *, forget=False):
    logout(request)
    response = result(request, ok=True)
    if forget:
        response.delete_cookie("prep_browser", samesite="Lax")
    return response


def replace_password(request, email, purpose, payload):
    verified = verify_code(request, email, purpose, payload.code)
    with transaction.atomic():
        user = student(email).select_for_update().first()
        if not user:
            raise HttpError(400, "This code is invalid or expired.")
        if purpose == "change" and user.pk != request.auth.pk:
            raise HttpError(400, "This code is invalid or expired.")
        check_password_strength(user, payload.password)
        if user.check_password(payload.password):
            raise HttpError(400, "Choose a password different from your current one.")
        consume_code(verified)
        user.set_password(payload.password)
        user.save(update_fields=["password"])
        revoke_all(user)
        clear_login_failures(email)
        event = SecurityEvent.objects.create(user=user, kind=purpose + "_complete")
        enqueue(event.kind, f"security:{event.pk}", user=user)
    return end_session(request, forget=True)


@router.post("/password/reset", auth=PublicCSRF())
def reset_password(request, payload: VerificationIn):
    return replace_password(request, normalize_email(payload.email), "reset", payload)


@router.post("/password/change/code", auth=StudentAuth())
def change_code(request, payload: CurrentPassword):
    user = request.auth
    limit_login(request, user.email)
    if len(payload.current_password) > 128 or not user.check_password(payload.current_password):
        raise HttpError(400, "Incorrect current password.")
    clear_login_failures(user.email)
    send_code(request, user.email, "change")
    return {"ok": True, "retry_after": 60}


@router.post("/password/change", auth=StudentAuth())
def change_password(request, payload: ChangePassword):
    return replace_password(request, request.auth.email, "change", payload)


@router.post("/logout", auth=StudentAuth())
def logout_view(request):
    return end_session(request)


@router.post("/logout-all", auth=StudentAuth())
def logout_all(request):
    with transaction.atomic():
        revoke_all(request.auth)
        SecurityEvent.objects.create(user=request.auth, kind="logout_all")
    return end_session(request, forget=True)


@router.get("/security", auth=StudentAuth())
def security(request):
    account = AccountSecurity.objects.get(user=request.auth)
    return result(request, last_login=request.auth.last_login, previous_login=account.previous_login)


@router.get("/me", auth=StudentAuth())
def me(request):
    return identity(request.auth)


class StageOut(Schema):
    confidence: int | None
    read: bool
    notes: bool
    practised: bool
    revised: bool
    notebook: str
    pages: str


class ProgressOut(Schema):
    completed_subtopic_ids: list[int]
    stages: dict[int, StageOut]


class ToggleProgressIn(Schema):
    confidence: int | None = Field(default=None, ge=0, le=5, strict=True)
    subtopic_id: int
    completed: bool | None = None
    stage: Literal["read", "notes", "practised", "revised"] | None = None
    notebook: str | None = None
    pages: str | None = None


@router.get("/progress", response=ProgressOut, auth=StudentAuth())
def get_progress(request):
    rows = UserSubtopicProgress.objects.filter(user=request.auth)
    return {
        "completed_subtopic_ids": list(UserSubtopicProgress.completed(request.auth).values_list("subtopic_id", flat=True)),
        "stages": {row.subtopic_id: row for row in rows},
    }


@router.post("/progress/toggle", response=ProgressOut, auth=StudentAuth())
@transaction.atomic
def toggle_progress(request, payload: ToggleProgressIn):
    subtopic = get_object_or_404(Subtopic, id=payload.subtopic_id)
    children = list(subtopic.children.values_list("id", flat=True))
    targets = children or [subtopic.id]
    changes = {}
    if "confidence" in payload.model_fields_set:
        if children:
            raise HttpError(400, "Choose a microtheme to rate your confidence.")
        changes["confidence"] = payload.confidence
    if payload.notebook is not None or payload.pages is not None:
        if children:
            raise HttpError(400, "Choose a microtheme for your notebook reference.")
        for field, limit in (("notebook", 100), ("pages", 60)):
            value = getattr(payload, field)
            if value is not None:
                if len(value) > limit:
                    raise HttpError(400, "Notebook reference too long.")
                changes[field] = value.strip()
    if payload.stage:
        if payload.completed is None:
            raise HttpError(400, "Select a stage value.")
        changes[payload.stage] = payload.completed
    elif not changes:
        # Retain the original whole-group toggle for older clients.
        completed = payload.completed
        if completed is None:
            completed = UserSubtopicProgress.completed(request.auth).filter(
                subtopic_id__in=targets
            ).count() != len(targets)
        changes.update(dict.fromkeys(("read", "notes", "practised", "revised"), completed))
    if "notes" in changes:
        from apps.study.models import Roadmap
        roadmap = Roadmap.for_user(request.auth)
    for sid in targets:
        UserSubtopicProgress.objects.update_or_create(
            user=request.auth, subtopic_id=sid, defaults=changes
        )
    if "notes" in changes:
        roadmap.record()
    from apps.study.insights import analyse
    analyse(request.auth, save=True)
    return get_progress(request)
