from django.apps import AppConfig
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


class NotificationsConfig(AppConfig):
    name = "apps.notifications"

    def ready(self):
        if settings.TESTING or settings.DEBUG:
            return
        key = settings.SECRET_KEY
        if len(key) < 50 or len(set(key)) < 5 or key.startswith(("dev-only", "django-insecure-")):
            raise ImproperlyConfigured("Set a strong production DJANGO_SECRET_KEY.")
        if settings.MAIL_ENABLED:
            from .providers import configuration_error
            problem = configuration_error()
            if problem:
                raise ImproperlyConfigured(problem)
