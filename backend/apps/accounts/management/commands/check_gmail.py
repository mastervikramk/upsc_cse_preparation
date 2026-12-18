from django.conf import settings
from django.core.mail import get_connection
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.delivery import delivery_failure


class Command(BaseCommand):
    help = "Check the configured sender's Gmail SMTP login without sending mail."
    requires_system_checks = []

    def handle(self, *args, **options):
        if settings.EMAIL_BACKEND != "django.core.mail.backends.smtp.EmailBackend":
            raise CommandError("SMTP is disabled. Check EMAIL_TO_CONSOLE.")
        if settings.EMAIL_HOST != "smtp.gmail.com" or settings.EMAIL_PORT not in (465, 587):
            raise CommandError("This check only connects to smtp.gmail.com on port 587 or 465.")
        if not settings.EMAIL_HOST_USER or not settings.EMAIL_HOST_PASSWORD:
            raise CommandError("Missing EMAIL_HOST_USER or EMAIL_HOST_PASSWORD.")
        if len(settings.EMAIL_HOST_PASSWORD) != 16 or not settings.EMAIL_HOST_PASSWORD.isascii():
            raise CommandError("Use a 16-character Google App Password for the sender account.")
        try:
            with get_connection(fail_silently=False):
                pass
        except (OSError, ValueError) as exc:
            raise CommandError(delivery_failure(exc)) from None
        self.stdout.write("Gmail SMTP login succeeded. No email was sent.")
