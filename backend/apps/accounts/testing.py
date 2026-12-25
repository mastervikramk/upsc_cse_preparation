"""Cookie session fixtures for Django test clients."""
from .auth import stamp
from .models import AccountSecurity


def login_student(client, user):
    client.force_login(user)
    security, _ = AccountSecurity.objects.get_or_create(user=user)
    session = client.session
    stamp(session, security.version)
    session.save()
