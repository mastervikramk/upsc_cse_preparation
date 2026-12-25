from pathlib import Path

import pymupdf
from django.conf import settings
from django.core.management.base import BaseCommand

from apps.notifications.billing import BillingEvent, summary
from apps.notifications.catalog import BILLING, OTP, TEMPLATES, render


class Command(BaseCommand):
    help = "Render fictional messages, plain text and sample PDFs. Never connects to a provider."

    def add_arguments(self, parser):
        parser.add_argument("--output", type=Path, default=settings.BASE_DIR / "email-previews")

    def handle(self, *args, output, **options):
        output.mkdir(parents=True, exist_ok=True)
        links = []
        for kind in TEMPLATES:
            details = []
            if kind == "new_browser":
                details = [("Browser", "Microsoft Edge"), ("Device", "Windows")]
            if kind in BILLING:
                event = BillingEvent("sample", kind, 0, "SAMPLE-001", "Study plan", "INR",
                                     118000, "24 December 2026", tax_minor=18000)
                details = summary(event)
            attachment = kind in BILLING and kind != "payment.failed"
            if attachment:
                with pymupdf.open() as doc:
                    page = doc.new_page()
                    page.insert_text((54, 72), "UPSC Prep    /    SAMPLE DOCUMENT ONLY", fontsize=16)
                    for index, (key, value) in enumerate(details):
                        page.insert_text((54, 120 + index * 28), f"{key}     {value}")
                    (output / f"{kind}.pdf").write_bytes(doc.tobytes())
            _, text, html = render(kind, name="Vikram", code="048216" if kind in OTP else "",
                                   details=details, attachment=attachment, preview=True)
            for ext, content in (("html", html), ("txt", text)):
                (output / f"{kind}.{ext}").write_text(content, encoding="utf-8")
            items = ["html", "txt"] + (["pdf"] if attachment else [])
            files = " · ".join(f'<a href="{kind}.{ext}">{ext.upper()}</a>' for ext in items)
            links.append(f"<p>{TEMPLATES[kind].subject} &nbsp; {files}</p>")
        (output / "index.html").write_text(
            '<!doctype html><meta charset="utf-8"><title>Email previews</title>'
            '<body style="font:17px/1.6 Arial;background:#f7efe4;color:#203d34;margin:5%">'
            '<h1>UPSC Prep · Email previews</h1>Fictional examples only.' + "".join(links), encoding="utf-8")
        self.stdout.write(f"Rendered {len(TEMPLATES)} previews in {output}")
