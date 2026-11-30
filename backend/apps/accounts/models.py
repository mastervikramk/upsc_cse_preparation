import secrets

from django.conf import settings
from django.db import models

from apps.syllabus.models import Subtopic


class AuthToken(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="auth_tokens")
    key = models.CharField(max_length=64, unique=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def create_for_user(cls, user) -> "AuthToken":
        return cls.objects.create(user=user, key=secrets.token_urlsafe(32))


class UserSubtopicProgress(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="subtopic_progress")
    subtopic = models.ForeignKey(Subtopic, on_delete=models.CASCADE, related_name="user_progress")
    completed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "subtopic")
