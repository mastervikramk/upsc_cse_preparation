from django.core.management.base import BaseCommand
from apps.notifications.queue import cleanup


class Command(BaseCommand):
    help = "Purge expired challenges, sessions, limits and old delivery metadata."

    def handle(self, *args, **options):
        cleanup()
        self.stdout.write("Expired records cleared.")
