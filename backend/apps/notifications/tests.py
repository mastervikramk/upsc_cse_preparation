import smtplib
import tempfile
from datetime import timedelta
from email.utils import parseaddr
from io import StringIO
from pathlib import Path
from unittest.mock import patch

import httpx
import pymupdf
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command, get_commands
from django.db import transaction
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.accounts.models import EmailChallenge, RateLimitBucket
from .billing import BillingEvent, notify_billing
from .catalog import OTP, TEMPLATES, render
from .models import EmailOutbox, EmailProviderEvent, EmailSuppression, WorkerStatus
from .providers import DeliveryFailure, deliver
from .queue import claim, process_one, recover, retry_failed
from .service import enqueue, key_for

State = EmailOutbox.State
EMAIL = "student@example.org"
SMTP = dict(DEBUG=True, EMAIL_BACKEND="django.core.mail.backends.smtp.EmailBackend",
            EMAIL_HOST_USER="my.sender@gmail.com", EMAIL_HOST_PASSWORD="a" * 16,
            DEFAULT_FROM_EMAIL="my.sender@gmail.com", MAIL_SUPPORT="my.sender@gmail.com")
PRODUCTION = dict(DEBUG=False, EMAIL_BACKEND="django.core.mail.backends.dummy.EmailBackend",
                  MAIL_ENABLED=True, BREVO_API_KEY="test-only", DEFAULT_FROM_EMAIL="send@example.org",
                  MAIL_REPLY_TO="support@example.org", MAIL_SUPPORT="support@example.org",
                  MAIL_ORIGIN="https://example.org", BREVO_WEBHOOK_TOKEN="t" * 40)


class DeliveryTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(EMAIL, EMAIL, first_name="Mira")

    def test_catalog_and_escaping(self):
        self.assertEqual(len(TEMPLATES), 11)
        for kind in TEMPLATES:
            code = "001234" if kind in OTP else ""
            subject, text, html = render(kind, name="<b>Mira</b>", code=code, preview=True)
            self.assertNotIn("001234", subject)
            self.assertNotIn("<b>Mira</b>", html)
            self.assertIn("UPSC Prep", text)
            self.assertIn("UPSC Prep", html)
            self.assertNotIn("<script", html)
            if code:
                self.assertIn(code, text)
                self.assertIn(code, html)
                self.assertNotIn(code, html.split("</div>")[0])
        with tempfile.TemporaryDirectory() as root:
            call_command("preview_emails", output=Path(root))
            self.assertEqual(len(list(Path(root).glob("*.txt"))), 11)
            self.assertEqual(len(list(Path(root).glob("*.pdf"))), 3)
        self.assertFalse(mail.outbox)

    def test_registration_rollback_dedup_and_priority(self):
        with self.assertRaises(ValueError), transaction.atomic():
            enqueue("welcome", "account_1", user=self.user)
            raise ValueError("rollback")
        self.assertFalse(EmailOutbox.objects.exists())
        welcome = enqueue("welcome", "account_1", user=self.user)
        self.assertEqual(enqueue("welcome", "account_1", user=self.user), welcome)
        self.client.post("/api/auth/code", {"email": EMAIL, "purpose": "reset"}, content_type="application/json")
        job = EmailOutbox.objects.get(kind="reset_code")
        self.assertFalse(EmailChallenge.objects.get().digest)
        with patch("apps.notifications.service.new_code", return_value="000172"):
            self.assertTrue(process_one())
        self.assertIn("000172", mail.outbox[0].body)
        self.assertNotIn("000172", str(job.payload))
        self.assertNotEqual(EmailChallenge.objects.get().digest, "000172")
        self.assertTrue(process_one())
        self.assertFalse(process_one())
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(mail.outbox[1].alternatives[0][1], "text/html")

    def test_superseded_and_expired_jobs(self):
        for _ in range(2):
            RateLimitBucket.objects.all().delete()
            self.client.post("/api/auth/code", {"email": EMAIL, "purpose": "reset"}, content_type="application/json")
        process_one()
        self.assertEqual(EmailOutbox.objects.filter(state=State.CANCELLED).count(), 1)
        EmailChallenge.objects.update(expires_at=timezone.now())
        process_one()
        self.assertFalse(mail.outbox)

    def test_retries_and_uncertain_outcome(self):
        job = enqueue("welcome", "welcome", user=self.user)
        with patch("apps.notifications.providers.EmailMultiAlternatives.send",
                   side_effect=smtplib.SMTPDataError(451, b"sensitive reply")):
            process_one()
        job.refresh_from_db()
        self.assertEqual(job.state, State.RETRY)
        self.assertEqual(job.reason, "SMTP 451")
        self.assertFalse(process_one())
        EmailOutbox.objects.update(available_at=timezone.now())
        with patch("apps.notifications.providers.EmailMultiAlternatives.send", side_effect=TimeoutError()):
            process_one()
        job.refresh_from_db()
        self.assertEqual(job.state, State.REVIEW)
        self.assertEqual(job.history.count(), 2)
        self.assertEqual(retry_failed(EmailOutbox.objects.all()), 0)

    def test_worker_recovery(self):
        for i in range(2):
            enqueue("welcome", str(i), user=self.user)
        first = claim()
        second = claim()
        self.assertIsNone(claim())
        EmailOutbox.objects.filter(pk=second.pk).update(state=State.SENDING)
        EmailOutbox.objects.update(lease_until=timezone.now() - timedelta(seconds=1))
        recover()
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.state, State.RETRY)
        self.assertEqual(second.state, State.REVIEW)

    def test_worker_drains_available_mail_and_releases_lease(self):
        enqueue("welcome", "event1", user=self.user)
        enqueue("welcome", "event2", user=self.user)
        call_command("process_email_queue", once=True)
        self.assertEqual(len(mail.outbox), 2)
        self.assertFalse(WorkerStatus.objects.exists())
        call_command("process_email_queue", once=True)
        self.assertEqual(len(mail.outbox), 2)

    @override_settings(TESTING=False, **SMTP)
    def test_runserver_starts_one_local_worker_and_stops_on_exit(self):
        from .management.commands.runserver import Command, StaticServer

        self.assertEqual(get_commands()["runserver"], "apps.notifications")
        server = Command(stdout=StringIO())

        def serve():
            server.get_handler()
            server.get_handler()

        with patch.object(StaticServer, "inner_run", side_effect=serve), patch.object(
            StaticServer, "get_handler"
        ), patch("apps.notifications.management.commands.runserver.work") as worker:
            server.inner_run()
            worker.assert_called_once_with(server.mail_stop)
            self.assertTrue(server.mail_stop.is_set())
            self.assertFalse(server.mail_worker.is_alive())

    @override_settings(**SMTP)
    @patch("django.core.mail.backends.smtp.smtplib.SMTP")
    def test_gmail_preflight_and_explicit_test_message(self, smtp):
        server = smtp.return_value
        output = StringIO()
        call_command("check_email", stdout=output)
        server.starttls.assert_called_once()
        server.login.assert_called_once()
        server.sendmail.assert_not_called()
        call_command("send_test_email", stdout=output)
        server.sendmail.assert_called_once()
        sender, recipients, content = server.sendmail.call_args.args
        self.assertEqual(parseaddr(sender), ("UPSC Prep", SMTP["EMAIL_HOST_USER"]))
        self.assertEqual(recipients, [SMTP["EMAIL_HOST_USER"]])
        self.assertIn(b"multipart/alternative", content)
        self.assertNotIn(SMTP["EMAIL_HOST_PASSWORD"], output.getvalue())

    @override_settings(**SMTP)
    @patch("django.core.mail.backends.smtp.smtplib.SMTP")
    def test_gmail_sends_to_new_and_existing_student_addresses(self, smtp):
        signup_address = "newstudent@example.net"
        response = self.client.post("/api/auth/code", {"email": signup_address, "purpose": "signup"},
                                    content_type="application/json")
        self.assertEqual(response.status_code, 200)
        enqueue("new_browser", "login", user=self.user, payload={"browser": "Firefox", "system": "Windows"})
        self.assertTrue(process_one())
        self.assertTrue(process_one())
        sends = smtp.return_value.sendmail.call_args_list
        self.assertEqual([call.args[1] for call in sends], [[signup_address], [EMAIL]])
        self.assertEqual(EmailOutbox.objects.filter(state=State.ACCEPTED).count(), 2)
        self.assertTrue(render("welcome")[0].startswith("[DEV]"))

    @override_settings(**SMTP)
    @patch("django.core.mail.backends.smtp.smtplib.SMTP")
    def test_gmail_rejects_malformed_or_changed_recipients_before_sending(self, smtp):
        with self.assertRaisesMessage(DeliveryFailure, "invalid_recipient"):
            deliver("broken-address", render("welcome"))
        job = enqueue("welcome", "joined", user=self.user)
        self.user.email = "changed@example.net"
        self.user.save(update_fields=["email"])
        self.assertTrue(process_one())
        job.refresh_from_db()
        self.assertEqual(job.state, State.CANCELLED)
        self.assertEqual(job.reason, "recipient_changed")
        smtp.assert_not_called()

    @override_settings(**PRODUCTION)
    @patch("apps.notifications.providers._verified_until", 0)
    @patch("apps.notifications.providers.httpx.request")
    def test_brevo_authentication_and_delivery(self, api):
        api.side_effect = [
            httpx.Response(200, json={"authenticated": True, "verified": True}),
            httpx.Response(200, json={"senders": [{"email": "send@example.org", "active": True}]}),
            httpx.Response(201, json={"messageId": "<message@example.org>"}),
        ]
        job = enqueue("welcome", "welcome", user=self.user)
        process_one()
        job.refresh_from_db()
        self.assertEqual(job.state, State.ACCEPTED)
        self.assertEqual(job.provider_id, "message@example.org")
        self.assertEqual(api.call_args.args, ("POST", "https://api.brevo.com/v3/smtp/email"))
        body = api.call_args.kwargs["json"]
        self.assertEqual(body["to"], [{"email": EMAIL}])
        self.assertNotIn("test-only", str(body))
        self.assertIn("https://example.org/#Home", body["htmlContent"])
        self.assertIn("textContent", body)

    @override_settings(**PRODUCTION)
    @patch("apps.notifications.providers._verified_until", 0)
    @patch("apps.notifications.providers.httpx.request")
    def test_unverified_domain_never_sends(self, api):
        api.return_value = httpx.Response(200, json={"authenticated": False, "verified": True})
        with self.assertRaisesMessage(DeliveryFailure, "unverified_sender_domain"):
            deliver(EMAIL, render("welcome"))
        self.assertEqual(api.call_count, 1)

    @override_settings(**PRODUCTION)
    @patch("apps.notifications.providers.preflight")
    @patch("apps.notifications.providers.httpx.request")
    def test_brevo_rate_limit_honors_retry_after_and_cancels_expiring_code(self, api, _preflight):
        api.return_value = httpx.Response(429, headers={"Retry-After": "720"})
        job = enqueue("welcome", "event", user=self.user)
        self.client.post("/api/auth/code", {"email": EMAIL, "purpose": "reset"}, content_type="application/json")
        before = timezone.now()
        process_one()
        self.assertFalse(EmailChallenge.objects.exists())
        self.assertEqual(EmailOutbox.objects.get(kind="reset_code").state, State.CANCELLED)
        process_one()
        job.refresh_from_db()
        self.assertEqual(job.state, State.RETRY)
        self.assertGreaterEqual(job.available_at, before + timedelta(seconds=720))
        self.assertFalse(process_one())

    @override_settings(**PRODUCTION)
    def test_brevo_events_authentication_replay_and_suppression(self):
        job = enqueue("welcome", "billing-test", user=self.user)
        EmailOutbox.objects.update(provider_id="ref", state=State.ACCEPTED)
        def post(event, token="t" * 40, address=EMAIL):
            return self.client.post("/api/notifications/webhooks/brevo",
                                    {"message-id": "<ref>", "email": address, "event": event},
                                    HTTP_AUTHORIZATION="Bearer " + token, content_type="application/json")

        self.assertEqual(post("hard_bounce", "invalid").status_code, 401)
        self.assertEqual(post("hard_bounce", address="other@example.org").status_code, 404)
        self.assertEqual(post("hard_bounce").status_code, 204)
        self.assertEqual(post("hard_bounce").status_code, 204)
        self.assertEqual(EmailProviderEvent.objects.count(), 1)
        post("delivered")
        job.refresh_from_db()
        self.assertEqual(job.state, State.BOUNCED)
        self.assertEqual(EmailSuppression.objects.get(pk=key_for("recipient", EMAIL)).masked, job.masked)
        blocked = enqueue("welcome", "other", user=self.user)
        with patch("apps.notifications.queue.deliver") as send:
            process_one()
            send.assert_not_called()
        blocked.refresh_from_db()
        self.assertEqual(blocked.state, State.BLOCKED)

    def test_billing_idempotency_documents_and_recipient_isolation(self):
        def invoice(document):
            return BillingEvent("evt-1", "invoice.issued", self.user.pk, "INV-2026-01", "Test plan",
                                "INR", 210020, "24 December 2026", document=document)
        with tempfile.TemporaryDirectory() as root, override_settings(BILLING_DOCUMENT_ROOT=root):
            folder = Path(root) / str(self.user.pk)
            folder.mkdir()
            for name in ("", "../invoice.pdf", "https://invalid.example/invoice.pdf", "invoice.html"):
                with self.assertRaises(ValueError):
                    notify_billing(invoice(name))
            path = folder / "invoice.pdf"
            path.write_bytes(b"invalid")
            with self.assertRaises(ValueError):
                notify_billing(invoice(path.name))
            with pymupdf.open() as doc:
                doc.new_page()
                path.write_bytes(doc.tobytes())
            job = notify_billing(invoice(path.name))
            self.assertIsNone(notify_billing(invoice(path.name)))
            process_one()
            job.refresh_from_db()
            self.assertEqual(job.state, State.ACCEPTED)
            self.assertEqual(job.payload, {})
            self.assertIn("INR 2,100.20", mail.outbox[0].body)
            self.assertEqual(mail.outbox[0].attachments[0][1], path.read_bytes())
            job.delete()
            self.assertIsNone(notify_billing(invoice(path.name)))

    def test_admin_is_private_and_redacted(self):
        job = enqueue("welcome", "event", user=self.user, payload={"private": "not-for-display"})
        path = "/admin/notifications/emailoutbox/"
        self.assertEqual(self.client.get(path).status_code, 302)
        owner = get_user_model().objects.create_superuser("owner", "owner@example.org", "example-test-only")
        self.client.force_login(owner)
        self.assertEqual(self.client.get(path).status_code, 200)
        detail = self.client.get(path + str(job.pk) + "/change/")
        self.assertEqual(detail.status_code, 200)
        self.assertNotContains(detail, "not-for-display")
        self.assertNotContains(detail, EMAIL)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
