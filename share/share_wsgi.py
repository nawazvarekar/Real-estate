import os

from django.core.wsgi import get_wsgi_application

os.environ['DJANGO_SETTINGS_MODULE'] = 'share_settings'
os.environ.pop('ANTHROPIC_API_KEY', None)  # visitors must not be able to spend money on AI calls
application = get_wsgi_application()
