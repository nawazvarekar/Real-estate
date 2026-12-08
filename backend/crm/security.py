"""Slow down password guessing and reset-email flooding. Counts come from the sign-in history."""
from datetime import timedelta

from django.contrib.auth.backends import ModelBackend
from django.core.exceptions import PermissionDenied
from django.utils import timezone

from .models import LoginEvent

WINDOW = timedelta(minutes=15)
PER_ACCOUNT = 5     # wrong passwords for one account from one address
PER_ADDRESS = 20    # wrong passwords from one address, any account
RESETS = 5          # reset requests from one address
BLOCKED = 'Blocked: too many attempts'
RESET_REQUEST = 'Password reset requested'


def _recent(request, **filters):
    return LoginEvent.objects.filter(ip=request.META.get('REMOTE_ADDR', '')[:45],
                                     at__gte=timezone.now() - WINDOW, **filters)


def login_locked(request, username):
    failures = _recent(request, kind='failed').exclude(detail=BLOCKED)
    if failures.count() >= PER_ADDRESS:
        return True
    mine = failures.filter(username__iexact=username[:150])
    last_success = _recent(request, kind='login', username__iexact=username[:150]).first()
    if last_success:  # signing in correctly starts the count again
        mine = mine.filter(at__gt=last_success.at)
    return mine.count() >= PER_ACCOUNT


def too_many_resets(request):
    return _recent(request, kind='change', detail=RESET_REQUEST).count() >= RESETS


class ThrottledBackend(ModelBackend):
    """The normal password check, refused while locked. Covers the app and Django admin."""

    def authenticate(self, request, username=None, password=None, **kwargs):
        if request is not None and username and login_locked(request, username):
            request.login_locked = True
            raise PermissionDenied
        return super().authenticate(request, username=username, password=password, **kwargs)
