"""Settings for the PUBLIC copy of the CRM: its own database, debug pages off, no sign-ups by strangers."""
from pathlib import Path

from django.core.management.utils import get_random_secret_key

from config.settings import *  # noqa: F401,F403

SHARE_DIR = Path(__file__).resolve().parent

_key = SHARE_DIR / 'secret.key'
if not _key.exists():
    _key.write_text(get_random_secret_key())
SECRET_KEY = _key.read_text().strip()

DEBUG = False
ALLOWED_HOSTS = ['.trycloudflare.com', '127.0.0.1', 'localhost']
CSRF_TRUSTED_ORIGINS = ['https://*.trycloudflare.com']
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True

DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': SHARE_DIR / 'share.sqlite3'}}
ROOT_URLCONF = 'share_urls'
