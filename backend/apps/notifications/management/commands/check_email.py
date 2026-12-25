from django.core.management.base import BaseCommand, CommandError
from apps.notifications.providers import DeliveryFailure, preflight, provider


class Command(BaseCommand):
    help = "Check the selected mail provider without sending a message."
    requires_system_checks = []

    def handle(self, *args, **options):
        try:
            preflight(force=True)
        except DeliveryFailure as exc:
            raise CommandError(exc.reason) from None
        self.stdout.write(f"{provider()} connection check succeeded. No email was sent.")
