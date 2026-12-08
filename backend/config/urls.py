"""Backend URLs: the JSON API and Django's data admin. Pages live in the React frontend."""
from django.contrib import admin
from django.urls import include, path

from crm import api

api_urls = [
    path('me', api.me),
    path('login', api.login_view),
    path('logout', api.logout_view),
    path('signup', api.signup),
    path('password-reset', api.password_reset),
    path('password-reset/confirm', api.password_reset_confirm),
    path('password-change', api.password_change),
    path('users', api.users),
    path('login-activity', api.login_activity),
    path('settings', api.business_settings),
    path('profile', api.profile),
    path('sales-requests', api.sales_requests),
    path('leads/<int:pk>/sales-request', api.lead_sales_request),
    path('dashboard', api.dashboard),
    path('options', api.options),
    path('pipeline', api.pipeline),
    path('leads', api.leads),
    path('leads/upload', api.lead_upload),
    path('leads/export', api.export_leads),
    path('leads/<int:pk>', api.lead_detail),
    path('leads/<int:pk>/note', api.lead_note),
    path('leads/<int:pk>/human-done', api.human_done),
    path('leads/<int:pk>/call', api.call_start),
    path('leads/<int:pk>/email', api.email),
    path('leads/<int:pk>/book', api.book),
    path('calls/<int:pk>', api.call_room),
    path('projects', api.projects),
    path('projects/<int:pk>', api.project_detail),
    path('units', api.units),
    path('units/<int:pk>', api.unit_detail),
    path('bookings', api.bookings),
    path('bookings/<int:pk>', api.booking_detail),
    path('followups', api.followups),
]

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include(api_urls)),
]
