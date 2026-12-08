"""One server for everything: the API and admin, admin's styles, and the built React app."""
from django.conf import settings
from django.contrib.staticfiles.views import serve as admin_static
from django.urls import re_path
from django.views.static import serve

from config.urls import urlpatterns as crm_urls

BUILD = settings.SHARE_DIR / 'build'


def app(request, path):
    # A real file (script, photo) is sent as it is; any other address is a page inside the React app.
    # `serve` refuses paths that try to leave the build folder.
    wanted = path if path and '..' not in path and (BUILD / path).is_file() else 'index.html'
    return serve(request, wanted, document_root=BUILD)


urlpatterns = [
    *crm_urls,
    re_path(r'^static/(?P<path>.*)$', admin_static, {'insecure': True}),
    re_path(r'^(?!api/|admin)(?P<path>.*)$', app),
]
