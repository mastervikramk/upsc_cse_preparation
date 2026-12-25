import logging
import random
import threading
import time
import uuid
from datetime import timedelta

from django.conf import settings
from django.contrib.sessions.models import Session
from django.db import close_old_connections, connections, transaction, DatabaseError
from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import EmailChallenge, RateLimitBucket, RecognizedBrowser, SecurityEvent
from .models import EmailDeliveryAttempt, EmailOutbox, WorkerStatus
from .providers import DeliveryFailure, deliver, provider
from .service import valid_challenge

logger = logging.getLogger(__name__)
State = EmailOutbox.State
WAITING = [State.QUEUED, State.RETRY]
LEASE = timedelta(minutes=3)
BACKOFF = [15, 60, 300, 900]


def ready():
    return EmailOutbox.objects.filter(provider=provider(), state__in=WAITING,
                                      available_at__lte=timezone.now()).order_by("priority", "created_at")


@transaction.atomic
def claim():
    job = ready().select_for_update().first()
    if job is None:
        return None
    job.state = State.CLAIMED
    job.attempts += 1
    job.lease_until = timezone.now() + LEASE
    job.save()
    return job


def owned(job):
    return EmailOutbox.objects.filter(pk=job.pk, attempts=job.attempts,
                                      state__in=[State.CLAIMED, State.SENDING])


@transaction.atomic
def finish(job, outcome, reason="", message_id="", wait=0):
    now = timezone.now()
    due = now
    if outcome == State.RETRY:
        if job.attempts >= settings.MAIL_MAX_ATTEMPTS:
            outcome = State.FAILED
        else:
            delay = max(wait, BACKOFF[job.attempts - 1]) + random.randint(0, 3)
            due = now + timedelta(seconds=delay)
            if job.generation and not valid_challenge(job).filter(expires_at__gt=due).exists():
                outcome = State.CANCELLED
    values = dict(state=outcome, provider_id=message_id, reason=reason, available_at=due,
                  updated_at=now, lease_until=None)
    if outcome not in (State.RETRY, State.FAILED, State.REVIEW):
        values["payload"] = {}
    if not owned(job).update(**values):
        return
    if job.generation and outcome not in (State.ACCEPTED, State.REVIEW):
        challenge = EmailChallenge.objects.filter(generation=job.generation)
        if outcome == State.RETRY:
            challenge.update(digest="")
        else:
            challenge.delete()
    EmailDeliveryAttempt.objects.create(job=job, number=job.attempts, outcome=outcome, reason=reason)
    if outcome in (State.REVIEW, State.FAILED):
        logger.warning("Mail %s %s (%s)", job.pk, outcome, reason)


def process_one():
    from .service import prepare
    job = claim()
    if not job:
        return False
    sending = False
    try:
        message = prepare(job)
        with transaction.atomic():
            if job.generation and not valid_challenge(job).exists():
                raise DeliveryFailure("expired_or_superseded", State.CANCELLED)
            if not owned(job).filter(state=State.CLAIMED, lease_until__gt=timezone.now()).update(
                    state=State.SENDING, lease_until=timezone.now() + LEASE):
                return True
        # Never hold a database lock during network I/O.
        sending = True
        provider_id = deliver(*message)
    except DeliveryFailure as exc:
        finish(job, exc.outcome, exc.reason, wait=exc.wait)
    except Exception:
        finish(job, State.REVIEW if sending else State.FAILED, "delivery_unknown" if sending else "preparation_error")
    else:
        finish(job, State.ACCEPTED, message_id=provider_id)
    return True


def recover():
    expired = EmailOutbox.objects.filter(
        provider=provider(), state__in=[State.CLAIMED, State.SENDING], lease_until__lte=timezone.now()
    )
    for job in expired[:100]:
        # A process may have died after the provider accepted the message.
        finish(job, State.REVIEW if job.state == State.SENDING else State.RETRY, "expired_lease")


def cleanup():
    now = timezone.now()
    for model in (EmailChallenge, RateLimitBucket, RecognizedBrowser):
        model.objects.filter(expires_at__lte=now).delete()
    Session.objects.filter(expire_date__lte=now).delete()
    SecurityEvent.objects.filter(created_at__lt=now - timedelta(days=90)).delete()
    EmailOutbox.objects.filter(updated_at__lt=now - timedelta(days=settings.MAIL_RETENTION)).exclude(
        state__in=[*WAITING, State.CLAIMED, State.SENDING]).delete()


def retry_failed(jobs):
    # Uncertain sends need provider reconciliation. OTPs always need a new user request.
    return jobs.filter(state=State.FAILED, generation__isnull=True, provider=provider()).update(
        state=State.QUEUED, reason="staff_retry", attempts=0, available_at=timezone.now(), updated_at=timezone.now()
    )


def heartbeat(owner):
    now = timezone.now()
    with transaction.atomic():
        status, _ = WorkerStatus.objects.get_or_create(
            name=provider(), defaults={"heartbeat": now, "owner": owner}
        )
        return WorkerStatus.objects.filter(pk=status.pk).filter(
            Q(owner=owner) | Q(heartbeat__lt=now - timedelta(seconds=30))
        ).update(heartbeat=now, owner=owner)


def work(stop=None, once=False):
    stop = stop or threading.Event()
    owner = uuid.uuid4()
    last_beat = last_cleanup = 0
    try:
        while not stop.is_set():
            try:
                now = time.monotonic()
                if now - last_beat >= 5 or not last_beat:
                    close_old_connections()
                    if not heartbeat(owner):
                        if once:
                            return
                        stop.wait(2)
                        continue
                    last_beat = now
                    recover()
                if not last_cleanup or now - last_cleanup >= 3600:
                    cleanup()
                    last_cleanup = now
                # An empty poll should not acquire SQLite's immediate write lock.
                if not ready().exists() or not process_one():
                    if once:
                        return
                    stop.wait(0.6)
            except DatabaseError:
                if once:
                    raise
                logger.warning("Mail database unavailable. Check database migrations and worker health.")
                close_old_connections()
                stop.wait(5)
    finally:
        try:
            WorkerStatus.objects.filter(owner=owner).delete()
        except DatabaseError:
            pass
        if not once:
            connections.close_all()
