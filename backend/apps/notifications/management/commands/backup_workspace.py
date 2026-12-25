import sqlite3
from contextlib import closing
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connections
from django.utils import timezone


class Command(BaseCommand):
    help = "Back up the SQLite workspace to a new private file and verify its integrity."
    requires_system_checks = []

    def handle(self, *args, **options):
        database = connections["default"]
        source = Path(database.settings_dict["NAME"]).resolve()
        if database.vendor != "sqlite" or not source.is_file():
            raise CommandError("This command needs an existing file-based SQLite workspace.")
        folder = settings.BASE_DIR / "backups"
        folder.mkdir(mode=0o700, exist_ok=True)
        path = folder / timezone.now().strftime("workspace-%Y%m%dT%H%M%S%fZ.sqlite3")
        path.touch(mode=0o600, exist_ok=False)
        with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as original:
            with closing(sqlite3.connect(path)) as copy:
                original.backup(copy)
                if copy.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                    raise CommandError("Backup failed validation. Stop before migrating.")
        self.stdout.write(f"Verified SQLite backup in backups/{path.name}")
