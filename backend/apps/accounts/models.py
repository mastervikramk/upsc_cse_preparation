import uuid

from django.conf import settings
from django.db import models

from apps.syllabus.models import Subtopic


class EmailChallenge(models.Model):
    email = models.EmailField()
    purpose = models.CharField(max_length=12)
    generation = models.UUIDField(default=uuid.uuid4, db_index=True)
    binding = models.CharField(max_length=64, blank=True)
    digest = models.CharField(max_length=128, blank=True)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["email", "purpose"], name="one_active_email_challenge")
        ]


class AccountSecurity(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    version = models.PositiveIntegerField(default=1)
    previous_login = models.DateTimeField(null=True)


class RecognizedBrowser(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    digest = models.CharField(max_length=64)
    expires_at = models.DateTimeField(db_index=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "digest"], name="recognized_user_browser")
        ]


class SecurityEvent(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    kind = models.CharField(max_length=40)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)


class RateLimitBucket(models.Model):
    key = models.CharField(primary_key=True, max_length=64)
    expires_at = models.DateTimeField(db_index=True)
    count = models.PositiveIntegerField(default=0)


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
