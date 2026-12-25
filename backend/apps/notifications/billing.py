"""Server-side integration only. Only verified payment handlers may call notify_billing."""
import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

import pymupdf
from django.conf import settings
from django.db import transaction

from .catalog import BILLING
from .models import BillingNotification

MAX_PDF = 5 * 1024 * 1024
STATUS = {"invoice.issued": "Issued", "payment.succeeded": "Received",
          "payment.failed": "Failed", "refund.completed": "Refunded"}


@dataclass(frozen=True)
class BillingEvent:
    event_id: str
    kind: str
    user_id: int
    reference: str
    description: str
    currency: str
    amount_minor: int
    date: str
    tax_minor: int = 0
    discount_minor: int = 0
    decimals: int = 2
    document: str = ""


def check_pdf(data):
    if not data.startswith(b"%PDF-") or len(data) > MAX_PDF:
        raise ValueError("Invalid PDF or attachment too large.")
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        if not doc.is_pdf or doc.needs_pass or not doc.page_count:
            raise ValueError("A readable PDF is required.")


def load_document(user_id, filename, digest=None):
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,90}\.pdf", filename):
        raise ValueError("Invalid PDF name.")
    root = Path(settings.BILLING_DOCUMENT_ROOT).resolve()
    folder = root / str(user_id)
    path = folder / filename
    if path.resolve(strict=True) != path or path.stat().st_size > MAX_PDF:
        raise ValueError("Invalid billing document.")
    with path.open("rb") as stream:
        data = stream.read(MAX_PDF + 1)
    check_pdf(data)
    if digest and digest != hashlib.sha256(data).hexdigest():
        raise ValueError("Document changed after issue.")
    return filename, data


def summary(event):
    if event.kind not in BILLING or not re.fullmatch("[A-Z]{3}", event.currency):
        raise ValueError("Invalid event or currency.")
    amounts = (event.amount_minor, event.tax_minor, event.discount_minor)
    if (any(type(n) is not int or not 0 <= n < 10**16 for n in amounts)
            or event.decimals not in (0, 1, 2, 3, 4)):
        raise ValueError("Use non-negative integer minor units.")
    for value in (event.reference, event.description, event.event_id, event.date):
        if not value.strip() or len(value) > 180 or not value.isprintable():
            raise ValueError("Invalid billing field.")

    def money(n):
        whole, fraction = divmod(n, 10 ** event.decimals)
        suffix = f".{fraction:0{event.decimals}d}" if event.decimals else ""
        return f"{event.currency} {whole:,}{suffix}"

    rows = [("Reference", event.reference), ("Date", event.date), ("Description", event.description),
            ("Status", STATUS[event.kind])]
    if event.tax_minor:
        rows.append(("Included taxes", money(event.tax_minor)))
    if event.discount_minor:
        rows.append(("Discount", money(event.discount_minor)))
    return [*rows, ("Total", money(event.amount_minor))]


def notify_billing(event: BillingEvent):
    from django.contrib.auth import get_user_model
    from .service import enqueue, key_for

    user = get_user_model().objects.get(pk=event.user_id, is_active=True, is_staff=False, is_superuser=False)
    payload = {"details": summary(event)}
    if event.kind == "invoice.issued" and not event.document:
        raise ValueError("An invoice PDF is required.")
    if event.document:
        filename, data = load_document(user.pk, event.document)
        payload.update(document=filename, digest=hashlib.sha256(data).hexdigest())
    event_key = key_for("billing", event.kind + ":" + event.event_id)
    with transaction.atomic():
        _, created = BillingNotification.objects.get_or_create(key=event_key)
        if created:
            return enqueue(event.kind, event_key, user=user, payload=payload)
    return None
