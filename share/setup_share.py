"""Makes the public copy of the database once, with new passwords. Delete share.sqlite3 to start over."""
import os
import secrets
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent / 'backend'
COPY = HERE / 'share.sqlite3'
LOGINS = HERE / 'LOGINS.txt'
SHARED_ACCOUNTS = ['admin', 'marketing1', 'marketing2', 'marketing3']

if COPY.exists():
    sys.exit(0)

source = sqlite3.connect(BACKEND / 'db.sqlite3')
target = sqlite3.connect(COPY)
source.backup(target)
source.close()
target.close()

try:
    sys.path[:0] = [str(HERE), str(BACKEND)]
    os.environ['DJANGO_SETTINGS_MODULE'] = 'share_settings'
    import django

    django.setup()
    from django.conf import settings
    from django.contrib.auth.models import User
    from django.contrib.sessions.models import Session

    from crm import appsettings
    from crm.models import LoginEvent

    assert Path(settings.DATABASES['default']['NAME']) == COPY, 'refusing to change anything but the copy'

    letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # no look-alikes such as 0/O or 1/l
    lines = ['Logins for the SHARED copy only. Your own CRM keeps its old passwords.', '']
    for user in User.objects.all():
        if user.username in SHARED_ACCOUNTS:
            password = ''.join(secrets.choice(letters) for _ in range(14))
            user.set_password(password)
            lines.append(f'{user.username:<12} {password}')
        else:
            user.set_unusable_password()
            user.is_active = False
        user.save()
    Session.objects.all().delete()
    LoginEvent.objects.all().delete()
    appsettings.save({'signup_open': False})
    LOGINS.write_text('\n'.join(lines) + '\n')
except BaseException:
    COPY.unlink(missing_ok=True)  # never serve a copy that still has the old passwords
    raise

print('Shared copy created. Logins are in', LOGINS)
