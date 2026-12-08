"""Backend container start: prepare the database, then serve. (Python, so Windows line endings cannot break it.)"""
import os
import shutil
import sys
from pathlib import Path

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings_docker')

data = Path(os.environ.get('DATA_DIR', '/data'))
database = data / 'db.sqlite3'
incoming = Path(os.environ.get('IMPORT_DIR', '/import')) / 'db.sqlite3'

# An existing database is taken over only on the very first start; it never overwrites live data.
if not database.exists() and incoming.is_file():
    shutil.copyfile(incoming, database)
    print('Imported the existing database.', flush=True)

import django  # noqa: E402

django.setup()

from django.contrib.auth.models import User  # noqa: E402
from django.contrib.auth.password_validation import validate_password  # noqa: E402
from django.core.exceptions import ValidationError  # noqa: E402
from django.core.management import call_command  # noqa: E402

call_command('migrate', interactive=False)

if not User.objects.exists():
    name = os.environ.get('ADMIN_USERNAME', 'admin')
    password = os.environ.get('ADMIN_PASSWORD', '')
    if password:
        try:
            validate_password(password, User(username=name))
        except ValidationError as error:
            sys.exit('ADMIN_PASSWORD is too weak: ' + ' '.join(error.messages))
        User.objects.create_superuser(name, os.environ.get('ADMIN_EMAIL', ''), password)
        print(f'Created the first administrator "{name}".', flush=True)
    else:
        print('No users yet. Set ADMIN_PASSWORD in .env and restart, or run createsuperuser.', flush=True)

for user in User.objects.filter(is_active=True):
    if user.check_password('admin123') or user.check_password('market123'):
        print(f'WARNING: "{user.username}" still uses a demo password. Change it before going online.', flush=True)

from waitress import serve  # noqa: E402

from config.wsgi import application  # noqa: E402

# Only the web container can reach this port, so its forwarded headers can be trusted.
serve(application, host='0.0.0.0', port=int(os.environ.get('PORT', '8000')), threads=8,
      trusted_proxy='*', trusted_proxy_headers={'x-forwarded-for', 'x-forwarded-proto'},
      clear_untrusted_proxy_headers=True)
