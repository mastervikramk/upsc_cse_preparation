from typing import Literal

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from ninja.errors import HttpError
from pydantic import Field

from apps.syllabus.models import Subtopic
from .auth import TokenAuth
from .credentials import (
    check_limit, clear_login_failures, consume_code, normalize_email, student_username, send_code, student, verify_code,
)
from .models import AuthToken, EmailChallenge, UserSubtopicProgress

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


class AuthOut(Schema):
    token: str
    username: str


class MeOut(Schema):
    username: str


def session(user):
    token = AuthToken.create_for_user(user)
    response = JsonResponse({"token": token.key, "username": user.first_name or user.username})
    response["Cache-Control"] = "no-store"
    return response


def check_password_strength(user, password):
    if len(password) > 128:
        raise HttpError(400, "Use a password with at most 128 characters.")
    try:
        validate_password(password, user)
    except ValidationError as exc:
        raise HttpError(400, " ".join(exc.messages))


@router.post("/code")
def request_code(request, payload: CodeRequest):
    send_code(request, normalize_email(payload.email), payload.purpose)
    if settings.EMAIL_BACKEND == "django.core.mail.backends.console.EmailBackend":
        return {"ok": True, "console": True}
    return {"ok": True}


@router.post("/register", response=AuthOut)
def register(request, payload: RegisterIn):
    email = normalize_email(payload.email)
    name = payload.name.strip() or email.split("@")[0].capitalize()[:60]
    if len(name) > 60:
        raise HttpError(400, "Use a name with up to 60 characters.")
    user = User(username=student_username(email), email=email, first_name=name)
    check_password_strength(user, payload.password)
    verified = verify_code(request, email, "signup", payload.code)
    user.set_password(payload.password)
    try:
        with transaction.atomic():
            consume_code(verified)
            user.save(force_insert=True)
            clear_login_failures(email)
            return session(user)
    except IntegrityError:
        raise HttpError(409, "This address is already registered. Sign in instead.")


@router.post("/login", response=AuthOut)
def login(request, payload: LoginIn):
    email = normalize_email(payload.email)
    check_limit("login-ip", request.META.get("REMOTE_ADDR", ""), 60, 300)
    check_limit("login", email, 10, 300)
    user = None
    if len(payload.password) <= 128:
        user = authenticate(request, username=student_username(email), password=payload.password)
    if not user or user.is_staff or user.is_superuser or user.email != email:
        raise HttpError(401, "Incorrect email address or UPSC Prep password.")
    clear_login_failures(email)
    return session(user)


@router.post("/password/reset")
def reset_password(request, payload: VerificationIn):
    email = normalize_email(payload.email)
    verified = verify_code(request, email, "reset", payload.code)
    with transaction.atomic():
        consume_code(verified)
        user = student(email).select_for_update().first()
        if not user:
            raise HttpError(400, "This code is invalid or expired.")
        check_password_strength(user, payload.password)
        user.set_password(payload.password)
        user.save(update_fields=["password"])
        AuthToken.objects.filter(user=user).delete()
        EmailChallenge.objects.filter(email=email).delete()
    clear_login_failures(email)
    return {"ok": True}


@router.post("/logout", auth=TokenAuth())
def logout_view(request):
    header = request.headers.get("Authorization", "")
    if header.startswith("Bearer "):
        AuthToken.objects.filter(key=header[7:].strip()).delete()
    return {"ok": True}


@router.get("/me", response=MeOut, auth=TokenAuth())
def me(request):
    return {"username": request.auth.first_name or request.auth.username}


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


@router.get("/progress", response=ProgressOut, auth=TokenAuth())
def get_progress(request):
    rows = UserSubtopicProgress.objects.filter(user=request.auth)
    return {
        "completed_subtopic_ids": list(UserSubtopicProgress.completed(request.auth).values_list("subtopic_id", flat=True)),
        "stages": {row.subtopic_id: row for row in rows},
    }


@router.post("/progress/toggle", response=ProgressOut, auth=TokenAuth())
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
