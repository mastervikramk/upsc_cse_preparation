from django.contrib.auth import authenticate, get_user_model
from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from ninja.errors import HttpError

from apps.syllabus.models import Subtopic
from .auth import TokenAuth
from .models import AuthToken, UserSubtopicProgress

User = get_user_model()
router = Router()


class CredentialsIn(Schema):
    username: str
    password: str


class AuthOut(Schema):
    token: str
    username: str


class MeOut(Schema):
    username: str


@router.post("/register", response=AuthOut)
def register(request, payload: CredentialsIn):
    username = payload.username.strip()
    if len(username) < 3 or len(payload.password) < 6:
        raise HttpError(400, "Username must be >= 3 chars and password >= 6 chars.")
    if User.objects.filter(username=username).exists():
        raise HttpError(400, "Username already exists.")

    user = User.objects.create_user(username=username, password=payload.password)
    token = AuthToken.create_for_user(user)
    return {"token": token.key, "username": user.username}


@router.post("/login", response=AuthOut)
def login_view(request, payload: CredentialsIn):
    user = authenticate(username=payload.username.strip(), password=payload.password)
    if not user:
        raise HttpError(401, "Invalid username or password.")
    token = AuthToken.create_for_user(user)
    return {"token": token.key, "username": user.username}


@router.post("/logout", auth=TokenAuth())
def logout_view(request):
    header = request.headers.get("Authorization", "")
    if header.startswith("Bearer "):
        AuthToken.objects.filter(key=header[7:].strip()).delete()
    return {"ok": True}


@router.get("/me", response=MeOut, auth=TokenAuth())
def me(request):
    return {"username": request.auth.username}


class ProgressOut(Schema):
    completed_subtopic_ids: list[int]


class ToggleProgressIn(Schema):
    subtopic_id: int
    completed: bool | None = None


@router.get("/progress", response=ProgressOut, auth=TokenAuth())
def get_progress(request):
    ids = list(
        UserSubtopicProgress.objects.filter(user=request.auth).values_list("subtopic_id", flat=True)
    )
    return {"completed_subtopic_ids": ids}


@router.post("/progress/toggle", response=ProgressOut, auth=TokenAuth())
def toggle_progress(request, payload: ToggleProgressIn):
    subtopic = get_object_or_404(Subtopic, id=payload.subtopic_id)
    child_ids = list(subtopic.children.values_list("id", flat=True))
    target_ids = child_ids if child_ids else [subtopic.id]

    if payload.completed is None:
        all_done = (
            UserSubtopicProgress.objects.filter(user=request.auth, subtopic_id__in=target_ids).count()
            == len(target_ids)
        )
        mark_done = not all_done
    else:
        mark_done = payload.completed

    if mark_done:
        existing = set(
            UserSubtopicProgress.objects.filter(user=request.auth, subtopic_id__in=target_ids).values_list(
                "subtopic_id", flat=True
            )
        )
        UserSubtopicProgress.objects.bulk_create(
            [UserSubtopicProgress(user=request.auth, subtopic_id=sid) for sid in target_ids if sid not in existing]
        )
    else:
        UserSubtopicProgress.objects.filter(user=request.auth, subtopic_id__in=target_ids).delete()

    ids = list(
        UserSubtopicProgress.objects.filter(user=request.auth).values_list("subtopic_id", flat=True)
    )
    return {"completed_subtopic_ids": ids}
