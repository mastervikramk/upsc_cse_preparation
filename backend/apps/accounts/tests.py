import re
import smtplib
from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.core.management import call_command, CommandError
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.study.models import StudyProfile
from .models import AuthToken, EmailChallenge

User = get_user_model()
EMAIL = "aspirant@gmail.com"
PASSWORD = "Study-today-347!"


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
                   DEFAULT_FROM_EMAIL="test@localhost",
                   PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class StudentAuthTests(TestCase):
    def setUp(self):
        cache.clear()

    def post(self, path, **data):
        return self.client.post("/api/auth/" + path, data, content_type="application/json")

    def send(self, purpose="signup", email=EMAIL):
        response = self.post("code", email=email, purpose=purpose)
        self.assertEqual(response.status_code, 200)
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
        logged_in = self.post("login", email=EMAIL.upper(), password=PASSWORD)
        self.assertEqual(logged_in.status_code, 200)
        headers = {"HTTP_AUTHORIZATION": "Bearer " + logged_in.json()["token"]}
        self.assertEqual(self.client.get("/api/auth/me", **headers).status_code, 200)
        self.assertEqual(self.client.post("/api/auth/logout", **headers).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", **headers).status_code, 401)

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.console.EmailBackend")
    def test_local_console_signup_and_reset(self):
        email = "student+local@example.org"

        def console_code(purpose):
            with patch("sys.stdout", new_callable=StringIO) as output:
                response = self.post("code", email=email, purpose=purpose)
            self.assertTrue(response.json()["console"])
            self.assertIn(email, output.getvalue())
            return re.search(r"Use ([0-9]{6})", output.getvalue()).group(1)

        self.assertEqual(self.register(console_code("signup"), email=email).status_code, 200)
        password = "Updated-study-372!"
        reset = self.post("password/reset", email=email, code=console_code("reset"), password=password)
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(self.post("login", email=email, password=password).status_code, 200)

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
        cache.clear()
        code = self.send()
        EmailChallenge.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.register(code).status_code, 400)
        self.assertFalse(User.objects.exists())

    def test_password_reset_preserves_progress_and_invalidates_all_tokens(self):
        self.register(self.send())
        student = User.objects.get()
        StudyProfile.objects.create(user=student, goal=95)
        AuthToken.create_for_user(student)
        code = self.send("reset")
        fields = {"email": EMAIL, "password": "Changed-Pass!742", "code": code}
        self.assertEqual(self.register(code).status_code, 400)
        self.assertEqual(self.post("password/reset", **{**fields, "password": "weak"}).status_code, 400)
        self.assertEqual(AuthToken.objects.count(), 2)
        self.assertEqual(self.post("password/reset", **fields).status_code, 200)
        self.assertFalse(AuthToken.objects.exists())
        self.assertEqual(self.post("password/reset", **fields).status_code, 400)
        self.assertEqual(self.post("login", email=EMAIL, password=PASSWORD).status_code, 401)
        self.assertEqual(self.post("login", email=EMAIL, password=fields["password"]).status_code, 200)
        self.assertEqual(StudyProfile.objects.get(user=student).goal, 95)

    def test_no_account_information_in_response(self):
        result = self.post("code", email=EMAIL, purpose="reset")
        self.assertEqual(result.json(), {"ok": True})
        self.assertFalse(mail.outbox)
        User.objects.create_user(EMAIL, EMAIL, PASSWORD, is_staff=True)
        cache.clear()
        self.assertEqual(self.post("code", email=EMAIL, purpose="reset").json(), result.json())
        self.assertEqual(self.post("code", email=EMAIL, purpose="signup").json(), result.json())
        self.assertEqual(self.post("login", email=EMAIL, password=PASSWORD).status_code, 401)
        self.assertFalse(mail.outbox)

    def test_sender_failure_removes_code_and_allows_retry(self):
        error = smtplib.SMTPAuthenticationError(535, b"private SMTP response")
        with patch("apps.accounts.credentials.send_mail", side_effect=error), self.assertLogs(
            "apps.accounts.credentials", level="ERROR"
        ) as logs:
            response = self.post("code", email=EMAIL, purpose="signup")
        self.assertEqual(response.status_code, 503)
        self.assertIn("SMTP 535", logs.output[0])
        self.assertNotIn("private SMTP response", logs.output[0])
        self.assertNotIn(EMAIL, logs.output[0])
        self.assertNotIn("535", response.json()["detail"])
        self.assertFalse(EmailChallenge.objects.exists())
        self.send()

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.smtp.EmailBackend",
                       EMAIL_HOST_USER="", EMAIL_HOST_PASSWORD="")
    def test_missing_configuration_never_issues_a_code(self):
        self.assertEqual(self.post("code", email=EMAIL, purpose="signup").status_code, 503)
        self.assertFalse(EmailChallenge.objects.exists())

    def test_resending_replaces_the_old_code(self):
        with patch("apps.accounts.credentials.secrets.randbelow", side_effect=[12345, 67890]):
            old = self.send()
            cache.clear()
            new = self.send()
        self.assertEqual(self.register(old).status_code, 400)
        self.assertEqual(self.register(new).status_code, 200)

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
