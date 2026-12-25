from django.contrib import admin
from django.db.models import Count
from django.utils import timezone

from .models import (EmailDeliveryAttempt, EmailOutbox, EmailProviderEvent, EmailSuppression, WorkerStatus)
from .providers import provider
from .queue import retry_failed


def health():
    worker = WorkerStatus.objects.filter(pk=provider()).first()
    now = timezone.now()
    jobs = EmailOutbox.objects.filter(provider=provider())
    counts = dict(jobs.values_list("state").annotate(total=Count("pk")))
    oldest = jobs.filter(state__in=["queued", "retry"]).order_by("created_at").first()
    return {
        "provider": provider(),
        "worker": "online" if worker and (now - worker.heartbeat).total_seconds() <= 30 else "offline",
        "heartbeat": worker.heartbeat if worker else None,
        "oldest_seconds": int((now - oldest.created_at).total_seconds()) if oldest else 0,
        "pending": counts.get("queued", 0) + counts.get("retry", 0),
        "failed": counts.get("failed", 0),
        "review": counts.get("review", 0),
        "accepted": counts.get("accepted", 0),
        "delivered": counts.get("delivered", 0),
    }


class ReadOnly:
    def has_add_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False


class AttemptInline(ReadOnly, admin.TabularInline):
    model = EmailDeliveryAttempt
    fields = ("created_at", "number", "outcome", "reason")
    readonly_fields = fields
    extra = 0


class EventInline(ReadOnly, admin.TabularInline):
    model = EmailProviderEvent
    fields = ("created_at", "kind")
    readonly_fields = fields
    extra = 0


@admin.register(EmailOutbox)
class DeliveryAdmin(ReadOnly, admin.ModelAdmin):
    change_list_template = "notifications/delivery_list.html"
    list_display = ("created_at", "kind", "masked", "state", "provider", "attempts", "reason", "updated_at")
    list_filter = ("provider", "state", "kind")
    fields = ("id", *list_display, "available_at", "lease_until")
    readonly_fields = fields
    inlines = [AttemptInline, EventInline]
    actions = ["retry"]

    def changelist_view(self, request, extra_context=None):
        return super().changelist_view(request, {"health": health()})

    def has_retry_permission(self, request):
        return request.user.has_perm("notifications.change_emailoutbox")

    @admin.action(permissions=["retry"], description="Retry confirmed failures (excluding verification codes)")
    def retry(self, request, queryset):
        count = retry_failed(queryset)
        self.message_user(request, f"Queued {count} eligible messages.")


@admin.register(EmailSuppression)
class SuppressionAdmin(ReadOnly, admin.ModelAdmin):
    list_display = ("masked", "reason", "created_at")
    fields = list_display
    readonly_fields = fields
