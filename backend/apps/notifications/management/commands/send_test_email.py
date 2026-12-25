from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from apps.notifications.catalog import render
from apps.notifications.providers import DeliveryFailure, deliver, preflight


class Command(BaseCommand):
    help = "Explicitly send one welcome template to the configured sender inbox."

    def handle(self, *args, **options):
        try:
            preflight(force=True)
            subject, text, html = render("welcome", name="Test student")
            deliver(settings.DEFAULT_FROM_EMAIL, ("[Test] " + subject, text, html))
        except DeliveryFailure as exc:
            raise CommandError(exc.reason) from None
        self.stdout.write("Test message accepted. Check the sender inbox and spam folder.")
