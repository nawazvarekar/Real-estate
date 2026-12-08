"""Record sign-ins, sign-outs and failed attempts (from the app and from Manage Data)."""
from django.contrib.auth.models import User
from django.contrib.auth.signals import user_logged_in, user_logged_out, user_login_failed
from django.dispatch import receiver

from .models import LoginEvent
from .security import BLOCKED


def device_of(request):
    ua = request.META.get('HTTP_USER_AGENT', '') if request else ''
    browser = next((name for token, name in [('Edg/', 'Edge'), ('OPR/', 'Opera'), ('Firefox/', 'Firefox'),
                                              ('Chrome/', 'Chrome'), ('Safari/', 'Safari')] if token in ua), 'Unknown browser')
    system = next((name for token, name in [('Android', 'Android'), ('iPhone', 'iPhone'), ('iPad', 'iPad'),
                                             ('Windows', 'Windows'), ('Mac OS', 'Mac'), ('Linux', 'Linux')] if token in ua), 'unknown device')
    return f'{browser} on {system}'


def record(request, kind, username, detail=''):
    LoginEvent.objects.create(kind=kind, username=str(username)[:150], detail=detail[:200],
                              ip=(request.META.get('REMOTE_ADDR', '') if request else '')[:45],
                              device=device_of(request))


@receiver(user_logged_in)
def logged_in(sender, request, user, **kwargs):
    record(request, 'login', user.username, 'Accepted terms' if getattr(request, 'accepted_terms', False) else '')


@receiver(user_logged_out)
def logged_out(sender, request, user, **kwargs):
    if user:
        record(request, 'logout', user.username)


@receiver(user_login_failed)
def login_failed(sender, credentials, request=None, **kwargs):
    name = credentials.get('username', '')
    user = User.objects.filter(username=name).first()
    reason = 'Unknown username' if not user else 'Account not approved or disabled' if not user.is_active else 'Wrong password'
    if getattr(request, 'login_locked', False):
        reason = BLOCKED
    record(request, 'failed', name or '(blank)', reason)
