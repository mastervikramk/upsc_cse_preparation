import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class EmailOutbox(models.Model):
    class State(models.TextChoices):
        QUEUED = "queued"
        CLAIMED = "claimed"
        SENDING = "sending"
        RETRY = "retry"
        ACCEPTED = "accepted"
        DELIVERED = "delivered"
        FAILED = "failed"
        REVIEW = "review"
        BOUNCED = "bounced"
        BLOCKED = "blocked"
        CANCELLED = "cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event_key = models.CharField(max_length=64, unique=True)
    kind = models.CharField(max_length=40)
    provider = models.CharField(max_length=12)
    priority = models.PositiveSmallIntegerField()
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.CASCADE)
    generation = models.UUIDField(null=True, db_index=True)
    recipient_hash = models.CharField(max_length=64)
    masked = models.CharField(max_length=100)
    payload = models.JSONField(default=dict)
    state = models.CharField(max_length=16, choices=State.choices, default=State.QUEUED)
    available_at = models.DateTimeField(default=timezone.now)
    lease_until = models.DateTimeField(null=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    provider_id = models.CharField(max_length=255, blank=True, db_index=True)
    reason = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "email delivery"
        verbose_name_plural = "email deliveries"
        indexes = [models.Index(fields=["state", "available_at", "priority"])]

    def __str__(self):
        return f"{self.kind} · {self.masked} · {self.state}"


class EmailDeliveryAttempt(models.Model):
    job = models.ForeignKey(EmailOutbox, on_delete=models.CASCADE, related_name="history")
    number = models.PositiveSmallIntegerField()
    outcome = models.CharField(max_length=16)
    reason = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class EmailProviderEvent(models.Model):
    key = models.CharField(max_length=64, primary_key=True)
    job = models.ForeignKey(EmailOutbox, on_delete=models.CASCADE, related_name="events")
    kind = models.CharField(max_length=32)
    created_at = models.DateTimeField(auto_now_add=True)


class EmailSuppression(models.Model):
    recipient_hash = models.CharField(max_length=64, primary_key=True)
    masked = models.CharField(max_length=100)
    reason = models.CharField(max_length=32)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.masked


class WorkerStatus(models.Model):
    name = models.CharField(primary_key=True, max_length=16)
    heartbeat = models.DateTimeField()
    owner = models.UUIDField()


class BillingNotification(models.Model):
    """Keep only a deduplication key after delivery history is pruned."""
    key = models.CharField(max_length=64, primary_key=True)
    created_at = models.DateTimeField(auto_now_add=True)
