import secrets

from django.conf import settings
from django.db import models

from apps.syllabus.models import Subtopic


class EmailChallenge(models.Model):
    email = models.EmailField()
    purpose = models.CharField(max_length=12)
    digest = models.CharField(max_length=128)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["email", "purpose"], name="one_active_email_challenge")
        ]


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
    read = models.BooleanField(default=False)
    notes = models.BooleanField(default=False)
    practised = models.BooleanField(default=False)
    revised = models.BooleanField(default=False)
    confidence = models.PositiveSmallIntegerField(null=True, blank=True)
    notebook = models.CharField(max_length=100, blank=True)
    pages = models.CharField(max_length=60, blank=True)

    @classmethod
    def completed(cls, user):
        return cls.objects.filter(user=user, notes=True)

    class Meta:
        unique_together = ("user", "subtopic")
