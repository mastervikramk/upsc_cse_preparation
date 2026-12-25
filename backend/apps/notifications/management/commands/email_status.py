from django.core.management.base import BaseCommand
from apps.notifications.admin import health


class Command(BaseCommand):
    help = "Show redacted delivery counts and worker health."

    def handle(self, *args, **options):
        for field, value in health().items():
            self.stdout.write(f"{field} = {value}")
