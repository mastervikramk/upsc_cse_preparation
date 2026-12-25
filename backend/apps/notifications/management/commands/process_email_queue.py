from django.core.management.base import BaseCommand, CommandError
from apps.notifications.providers import configuration_error
from apps.notifications.queue import work


class Command(BaseCommand):
    help = "Run the supervised database-backed email worker."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Drain available jobs and exit.")

    def handle(self, *args, **options):
        problem = configuration_error()
        if problem:
            raise CommandError(problem)
        try:
            work(once=options["once"])
        except KeyboardInterrupt:
            pass
