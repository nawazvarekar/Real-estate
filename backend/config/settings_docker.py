"""Settings used inside Docker. Local development keeps using settings.py."""
import os
from pathlib import Path

from django.core.management.utils import get_random_secret_key

from .settings import *  # noqa: F401,F403
from .settings import BASE_DIR, MIDDLEWARE

DATA_DIR = Path(os.environ.get('DATA_DIR', '/data'))


def _secret_key():
    """From the environment, otherwise generated once and kept with the data so logins survive restarts."""
    if os.environ.get('SECRET_KEY'):
        return os.environ['SECRET_KEY']
    if not DATA_DIR.is_dir():  # while the image is being built
        return get_random_secret_key()
    file = DATA_DIR / 'secret.key'
    if not file.exists():
        file.write_text(get_random_secret_key())
    return file.read_text().strip()


def _list(name, default=''):
    return [item.strip() for item in os.environ.get(name, default).split(',') if item.strip()]


SECRET_KEY = _secret_key()
DEBUG = False
ALLOWED_HOSTS = _list('ALLOWED_HOSTS', 'localhost,127.0.0.1')
CSRF_TRUSTED_ORIGINS = _list('CSRF_TRUSTED_ORIGINS')
# Turn on once the site is served over https; browsers do not send these cookies over plain http.
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = os.environ.get('HTTPS') == '1'

DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': DATA_DIR / 'db.sqlite3',
                         'OPTIONS': {'timeout': 20}}}

# Django admin's own styles and scripts
MIDDLEWARE = [MIDDLEWARE[0], 'whitenoise.middleware.WhiteNoiseMiddleware', *MIDDLEWARE[1:]]
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'

LOGGING = {'version': 1, 'disable_existing_loggers': False,
           'handlers': {'console': {'class': 'logging.StreamHandler'}},
           'loggers': {'django': {'handlers': ['console'], 'level': 'INFO'}}}
