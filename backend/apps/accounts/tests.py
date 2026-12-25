import re
import smtplib
from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command, CommandError
from django.test import Client, RequestFactory, TestCase, override_settings
from django.utils import timezone
from ninja.errors import HttpError

from apps.study.models import StudyProfile
from apps.notifications.models import EmailOutbox
from apps.notifications.queue import process_one
from .credentials import consume_code, verify_code
from .models import EmailChallenge, RateLimitBucket, RecognizedBrowser

User = get_user_model()
EMAIL = "aspirant@gmail.com"
PASSWORD = "Study-today-347!"


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
                   DEFAULT_FROM_EMAIL="test@localhost",
                   PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class StudentAuthTests(TestCase):
    def post(self, path, **data):
        return self.client.post("/api/auth/" + path, data, content_type="application/json")

    def send(self, purpose="signup", email=EMAIL):
        response = self.post("code", email=email, purpose=purpose)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(process_one())
        message = mail.outbox[-1]
        self.assertEqual(message.to, [EMAIL])
        code = re.search(r"\b[0-9]{6}\b", message.body).group()
        self.assertNotIn(code, str(response.json()))
        self.assertNotEqual(EmailChallenge.objects.get(purpose=purpose).digest, code)
        return code

    def register(self, code, password=PASSWORD, email=EMAIL):
        return self.post("register", email=email, password=password, code=code, name="Aditi")

    def test_signup_login_and_logout(self):
        code = self.send(email=" As.Pirant+study@Gmail.com ")
        self.assertFalse(User.objects.exists())
        self.assertEqual(self.register(code, "12345678").status_code, 400)
        result = self.register(code)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["username"], "Aditi")
        self.assertTrue(User.objects.get().check_password(PASSWORD))
        self.assertEqual(self.register(code).status_code, 400)
        self.assertEqual(self.post("login", email=EMAIL, password="wrong").status_code, 401)
        first_session = self.client.session.session_key
        logged_in = self.post("login", email=EMAIL.upper(), password=PASSWORD)
        self.assertEqual(logged_in.status_code, 200)
        self.assertNotEqual(self.client.session.session_key, first_session)
        self.assertNotIn("token", logged_in.json())
        self.assertTrue(self.client.cookies["sessionid"]["httponly"])
        self.assertEqual(self.client.get("/api/auth/me").status_code, 200)
        self.assertEqual(self.client.post("/api/auth/logout").status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

    def test_csrf_required_for_all_browser_mutations(self):
        client = Client(enforce_csrf_checks=True)
        params = {"email": EMAIL, "purpose": "signup"}
        self.assertEqual(client.post("/api/auth/code", params, content_type="application/json").status_code, 403)
        csrf = client.get("/api/auth/session").json()["csrf"]
        result = client.post("/api/auth/code", params, content_type="application/json", HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(result.status_code, 200)
        self.assertTrue(process_one())
        code = re.search(r"\b[0-9]{6}\b", mail.outbox[-1].body).group()
        result = client.post("/api/auth/register", {"email": EMAIL, "password": PASSWORD, "code": code},
                             content_type="application/json", HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(client.post("/api/auth/logout").status_code, 403)
        self.assertEqual(client.post("/api/auth/logout", HTTP_X_CSRFTOKEN=csrf).status_code, 403)
        self.assertEqual(client.post("/api/auth/logout", HTTP_X_CSRFTOKEN=result.json()["csrf"]).status_code, 200)

    def test_invalid_email_addresses(self):
        for email in ("", "student", "a@invalid", "a@.example", "foo@@gmail.com"):
            self.assertEqual(self.post("code", email=email, purpose="signup").status_code, 400)
            self.assertEqual(self.post("login", email=email, password=PASSWORD).status_code, 400)
            self.assertEqual(self.register("123456", email=email).status_code, 400)
        self.assertFalse(mail.outbox)

    def test_bad_expired_or_overused_code(self):
        code = self.send()
        self.assertEqual(self.post("code", email=EMAIL, purpose="signup").status_code, 429)
        self.assertEqual(self.post("password/reset", email=EMAIL, password=PASSWORD, code=code).status_code, 400)
        wrong = "000001" if code == "000000" else "000000"
        for _ in range(5):
            self.assertEqual(self.register(wrong).status_code, 400)
        self.assertEqual(self.register(code).status_code, 400)
        RateLimitBucket.objects.all().delete()
        code = self.send()
        EmailChallenge.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.register(code).status_code, 400)
        self.assertFalse(User.objects.exists())

    def test_password_reset_preserves_progress_and_invalidates_all_tokens(self):
        self.register(self.send())
        student = User.objects.get()
        StudyProfile.objects.create(user=student, goal=95)
        other = Client()
        self.assertEqual(other.post("/api/auth/login", {"email": EMAIL, "password": PASSWORD},
                                    content_type="application/json").status_code, 200)
        code = self.send("reset")
        fields = {"email": EMAIL, "password": "Changed-Pass!742", "code": code}
        self.assertEqual(self.register(code).status_code, 400)
        self.assertEqual(self.post("password/reset", **{**fields, "password": "weak"}).status_code, 400)
        self.assertEqual(other.get("/api/auth/me").status_code, 200)
        self.assertEqual(self.post("password/reset", **fields).status_code, 200)
        self.assertEqual(other.get("/api/auth/me").status_code, 401)
        self.assertFalse(RecognizedBrowser.objects.exists())
        self.assertEqual(self.post("password/reset", **fields).status_code, 400)
        self.assertEqual(self.post("login", email=EMAIL, password=PASSWORD).status_code, 401)
        self.assertEqual(self.post("login", email=EMAIL, password=fields["password"]).status_code, 200)
        self.assertEqual(StudyProfile.objects.get(user=student).goal, 95)

    def test_no_account_information_in_response(self):
        result = self.post("code", email=EMAIL, purpose="reset")
        self.assertEqual(result.json(), {"ok": True, "retry_after": 60})
        process_one()
        self.assertFalse(mail.outbox)
        User.objects.create_user(EMAIL, EMAIL, PASSWORD, is_staff=True)
        RateLimitBucket.objects.all().delete()
        self.assertEqual(self.post("code", email=EMAIL, purpose="reset").json(), result.json())
        self.assertEqual(self.post("code", email=EMAIL, purpose="signup").json(), result.json())
        self.assertEqual(self.post("login", email=EMAIL, password=PASSWORD).status_code, 401)
        self.assertFalse(mail.outbox)

    def test_failed_provider_invalidates_code_and_redacts_details(self):
        error = smtplib.SMTPAuthenticationError(535, b"private SMTP response")
        self.assertEqual(self.post("code", email=EMAIL, purpose="signup").status_code, 200)
        with patch("apps.notifications.providers.EmailMultiAlternatives.send", side_effect=error), self.assertLogs(
            "apps.notifications.queue", level="WARNING"
        ) as logs:
            process_one()
        self.assertIn("SMTP 535", logs.output[0])
        self.assertNotIn("private SMTP response", logs.output[0])
        self.assertNotIn(EMAIL, logs.output[0])
        self.assertFalse(EmailChallenge.objects.exists())

    @override_settings(DEBUG=True, EMAIL_BACKEND="django.core.mail.backends.smtp.EmailBackend",
                       EMAIL_HOST_USER="", EMAIL_HOST_PASSWORD="")
    def test_missing_configuration_never_issues_a_code(self):
        self.assertEqual(self.post("code", email=EMAIL, purpose="signup").status_code, 503)
        self.assertFalse(EmailChallenge.objects.exists())

    def test_change_requires_current_password_and_same_session(self):
        self.register(self.send())
        other = Client()
        other.post("/api/auth/login", {"email": EMAIL, "password": PASSWORD}, content_type="application/json")
        self.assertEqual(self.post("password/change/code", current_password="wrong").status_code, 400)
        with patch("apps.notifications.service.new_code", return_value="003411"):
            self.assertEqual(self.post("password/change/code", current_password=PASSWORD).status_code, 200)
            process_one()
        new = {"password": "A brand new passphrase 2027", "code": "003411"}
        result = other.post("/api/auth/password/change", new, content_type="application/json")
        self.assertEqual(result.status_code, 400)
        self.assertEqual(self.post("password/change", code="003411", password=PASSWORD).status_code, 400)
        self.assertEqual(self.post("password/change", **new).status_code, 200)
        self.assertEqual(other.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(EmailOutbox.objects.filter(kind="change_complete").count(), 1)

    def test_browser_recognition_and_global_revocation(self):
        self.register(self.send())
        self.assertEqual(EmailOutbox.objects.filter(kind="welcome").count(), 1)
        self.post("logout")
        self.post("login", email=EMAIL, password=PASSWORD)
        self.assertFalse(EmailOutbox.objects.filter(kind="new_browser").exists())
        other = Client()
        other.post("/api/auth/login", {"email": EMAIL, "password": PASSWORD}, content_type="application/json")
        self.assertEqual(EmailOutbox.objects.filter(kind="new_browser").count(), 1)
        self.assertEqual(self.post("logout-all").status_code, 200)
        self.assertEqual(other.get("/api/auth/me").status_code, 401)
        self.assertFalse(RecognizedBrowser.objects.exists())

    def test_session_expiry_and_legacy_password(self):
        short = "Legacy-872!"
        self.assertEqual(self.register(self.send(), password=short).status_code, 400)
        User.objects.create_user(EMAIL, EMAIL, short)
        for field, days in [("started", 30), ("seen", 7)]:
            self.assertEqual(self.post("login", email=EMAIL, password=short).status_code, 200)
            session = self.client.session
            session[field] -= days * 86400
            session.save()
            self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

    def test_resending_replaces_the_old_code(self):
        with patch("apps.notifications.service.new_code", side_effect=["012345", "067890"]):
            old = self.send()
            RateLimitBucket.objects.all().delete()
            new = self.send()
        self.assertEqual(self.register(old).status_code, 400)
        self.assertEqual(self.register(new).status_code, 200)

    def test_two_in_flight_verifications_can_only_consume_once(self):
        code = self.send()
        request = RequestFactory().post("/api/auth/register")
        first = verify_code(request, EMAIL, "signup", code)
        second = verify_code(request, EMAIL, "signup", code)
        consume_code(first)
        with self.assertRaises(HttpError):
            consume_code(second)

    def test_rejected_resends_do_not_exhaust_hourly_inbox_quota(self):
        self.send()
        for _ in range(6):
            self.assertEqual(self.post("code", email=EMAIL, purpose="signup").status_code, 429)
        RateLimitBucket.objects.filter(expires_at__lt=timezone.now() + timedelta(minutes=2)).delete()
        self.assertEqual(self.post("code", email=EMAIL, purpose="signup").status_code, 200)

    def test_login_attempts_limited(self):
        for _ in range(10):
            self.assertEqual(self.post("login", email=EMAIL, password="wrong").status_code, 401)
        self.assertEqual(self.post("login", email=EMAIL, password="wrong").status_code, 429)


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.smtp.EmailBackend",
    EMAIL_HOST="smtp.gmail.com", EMAIL_PORT=587, EMAIL_USE_TLS=True, EMAIL_USE_SSL=False,
    EMAIL_HOST_USER="sender@example.org", EMAIL_HOST_PASSWORD="testpassword1234",
)
class GmailCheckTests(TestCase):
    @patch("django.core.mail.backends.smtp.smtplib.SMTP")
    def test_login_only(self, smtp):
        output = StringIO()
        call_command("check_gmail", stdout=output)
        connection = smtp.return_value
        connection.starttls.assert_called_once()
        connection.login.assert_called_once()
        connection.sendmail.assert_not_called()
        connection.quit.assert_called_once()
        self.assertIn("login succeeded", output.getvalue())
        self.assertNotIn("sender@example.org", output.getvalue())

    @patch("django.core.mail.backends.smtp.smtplib.SMTP")
    def test_rejection_redacted(self, smtp):
        smtp.return_value.login.side_effect = smtplib.SMTPAuthenticationError(535, b"private")
        with self.assertRaisesMessage(CommandError, "SMTP 535") as failure:
            call_command("check_gmail")
        self.assertNotIn("private", str(failure.exception))

    @override_settings(EMAIL_HOST="example.org")
    @patch("django.core.mail.backends.smtp.smtplib.SMTP")
    def test_refuses_other_providers(self, smtp):
        with self.assertRaisesMessage(CommandError, "only connects"):
            call_command("check_gmail")
        smtp.assert_not_called()
