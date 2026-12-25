import atexit
import threading

from django.conf import settings
from django.contrib.staticfiles.management.commands.runserver import Command as StaticServer

from apps.notifications.providers import provider, configuration_error
from apps.notifications.queue import work


class Command(StaticServer):
    def stop_worker(self):
        self.mail_stop.set()
        if self.mail_worker:
            self.mail_worker.join(timeout=2)

    def inner_run(self, *args, **options):
        # Django invokes inner_run only in the serving child (also with --noreload).
        self.mail_stop = threading.Event()
        self.mail_worker = None
        try:
            super().inner_run(*args, **options)
        finally:
            self.stop_worker()
            atexit.unregister(self.stop_worker)

    def get_handler(self, *args, **options):
        handler = super().get_handler(*args, **options)
        if provider() == "gmail" and settings.DEBUG and not settings.TESTING:
            problem = configuration_error()
            if problem:
                self.stderr.write("Development mail disabled. " + problem)
            elif not self.mail_worker:
                self.mail_worker = threading.Thread(target=work, args=(self.mail_stop,), daemon=True, name="local-mail")
                self.mail_worker.start()
                # Reloads exit from the main thread while inner_run is still serving.
                atexit.register(self.stop_worker)
                self.stdout.write("Development Gmail worker enabled. Student emails will be sent to real inboxes.")
        return handler
