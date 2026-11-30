from ninja.security import HttpBearer

from .models import AuthToken


class TokenAuth(HttpBearer):
    def authenticate(self, request, token: str):
        auth_token = AuthToken.objects.select_related("user").filter(key=token).first()
        if auth_token and auth_token.user.is_active:
            return auth_token.user
        return None
