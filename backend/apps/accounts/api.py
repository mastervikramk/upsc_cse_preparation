from django.contrib.auth import authenticate, get_user_model
from ninja import Router, Schema
from ninja.errors import HttpError

from .auth import TokenAuth
from .models import AuthToken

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
