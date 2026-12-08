"""JSON API used by the React frontend. Session login with CSRF protection."""
import csv
import io
import json
import logging
import os
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from functools import wraps

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.forms import PasswordChangeForm, PasswordResetForm, SetPasswordForm
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.db import transaction
from django.contrib.auth.tokens import default_token_generator
from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDate
from django.http import Http404, HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.utils.http import urlsafe_base64_decode
from django.views.decorators.csrf import ensure_csrf_cookie

from . import ai, appsettings, emailer
from .compliance import can_call
from .models import DOCUMENTS, Booking, CallSession, Lead, LoginEvent, Note, Payment, Profile, Project, SalesRequest, Unit
from .sales import finish_booking, make_booking
from .security import RESET_REQUEST, too_many_resets
from .signals import record
from .services import (AdminLeadForm, LeadForm, NoteForm, SignupForm, clean_phone, is_admin, visible_leads)


logger = logging.getLogger(__name__)


# ---------- helpers ----------
def ok(data=None, **extra):
    return JsonResponse({**(data or {}), **extra})


def fail(message, status=400, **extra):
    return JsonResponse({'error': message, **extra}, status=status)


def form_fail(form):
    errors = {k: [str(e) for e in v] for k, v in form.errors.items()}
    return fail(' '.join(errors.get('__all__', [])) or 'Please correct the highlighted fields.', errors=errors)


def api(methods=('GET',), auth=True, admin=False):
    """Check method and access, and hand the view the parsed JSON body as request.data."""
    def decorate(view):
        @wraps(view)
        def wrapper(request, *a, **kw):
            if request.method not in methods:
                return fail('Method not allowed.', 405)
            if auth and not request.user.is_authenticated:
                return fail('Please log in.', 401)
            if admin and not is_admin(request.user):
                return fail('Admin access only.', 403)
            request.data = {}
            if request.method == 'POST' and request.content_type == 'application/json':
                try:
                    request.data = json.loads(request.body or b'{}')
                except ValueError:
                    return fail('Invalid request.')
                if not isinstance(request.data, dict):
                    return fail('Invalid request.')
            try:
                return view(request, *a, **kw)
            except Http404:
                return fail('Not found.', 404)
        return wrapper
    return decorate


def when(dt):
    return timezone.localtime(dt).isoformat() if dt else None


def lead_row(l):
    return {'id': l.pk, 'name': l.name, 'phone': l.phone, 'stage': l.stage, 'stage_label': l.get_stage_display(),
            'project': l.project.name if l.project else '', 'unit': l.unit.unit_number if l.unit else '',
            'added_by': l.added_by.username, 'created_at': when(l.created_at), 'needs_human': l.needs_human,
            'human_reason': l.human_reason, 'site_visit_at': when(l.site_visit_at),
            'next_followup': when(l.next_followup)}


def unit_row(u):
    return {'id': u.pk, 'number': u.unit_number, 'project_id': u.project_id, 'project': u.project.name,
            'type': u.unit_type, 'type_label': u.get_unit_type_display(), 'tower': u.tower, 'floor': u.floor,
            'facing': u.facing, 'carpet': float(u.carpet_area), 'builtup': float(u.builtup_area),
            'rate': float(u.price_per_sqft), 'price': float(u.total_price), 'other_charges': u.other_charges,
            'status': u.status, 'status_label': u.get_status_display()}


def project_row(p):
    return {'id': p.pk, 'name': p.name, 'location': p.location, 'rera': p.rera_number, 'status': p.status,
            'status_label': p.get_status_display(), 'amenities': p.amenities, 'highlights': [x.strip() for x in p.highlights.splitlines() if x.strip()], 'map_link': p.map_link,
            'brochure_link': p.brochure_link, 'possession': p.possession_date,
            'total_units': p.total_units, 'sold_pct': p.sold_pct,
            'price_from': float(p.price_from) if p.price_from else None,
            'summary': [{'label': label, 'key': key, 'n': n} for label, key, n in p.summary]}


def booking_row(b):
    return {'id': b.pk, 'lead_id': b.lead_id, 'lead': b.lead.name, 'unit': str(b.unit),
            'booked_on': b.booked_on, 'price': float(b.agreed_price), 'paid': float(b.paid),
            'balance': float(b.balance), 'paid_pct': b.paid_pct, 'docs_missing': b.docs_missing,
            'status': b.status, 'status_label': b.get_status_display()}


def user_info(user):
    if not user.is_authenticated:
        return None
    return {'username': user.username, 'name': user.first_name or user.username,
            'role': 'admin' if is_admin(user) else 'marketing', 'is_staff': user.is_staff}


# ---------- accounts ----------
@ensure_csrf_cookie
@api(auth=False)
def me(request):
    current = appsettings.get()
    contact = {k: current[f'company_{k}'] for k in ('address', 'phone', 'email', 'website')}
    return ok(user=user_info(request.user), company=current['company_name'], signup_open=current['signup_open'],
              contact=contact if request.user.is_authenticated else None)


@api(('POST',), auth=False)
def login_view(request):
    if request.data.get('accept_terms') is not True:
        return fail('Please accept the Terms and Conditions and Privacy Policy.')
    name = str(request.data.get('username', '')).strip()
    if '@' in name and not User.objects.filter(username=name).exists():  # signing in with the email ID
        matches = list(User.objects.filter(email__iexact=name)[:2])
        if len(matches) == 1:  # a shared address cannot say which account is meant
            name = matches[0].username
    user = authenticate(request, username=name, password=str(request.data.get('password', '')))
    if not user:
        if getattr(request, 'login_locked', False):
            return fail('Too many wrong attempts. Please wait 15 minutes and try again.', 429)
        return fail('Wrong email, username or password, or your account is not approved yet.')
    # Each portal has its own sign-in page. What a user may do is still checked on every request.
    portal = request.data.get('portal')
    if portal == 'office' and not is_admin(user):
        return fail('This sign-in is for administrators. Please use the team sign-in.', 403)
    if portal == 'team' and is_admin(user):
        return fail('Administrator accounts sign in at the Admin portal.', 403)
    request.accepted_terms = True
    login(request, user)
    if request.data.get('remember') is False:
        request.session.set_expiry(0)  # sign out when the browser is closed
    return ok(user=user_info(user))


@api(('POST',), auth=False)
def logout_view(request):
    logout(request)
    return ok(done=True)


@api(('POST',), auth=False)
def signup(request):
    if not appsettings.get()['signup_open']:
        return fail('New account requests are closed. Ask your administrator for an account.', 403)
    form = SignupForm(request.data)
    if not form.is_valid():
        return form_fail(form)
    d = form.cleaned_data
    user = User.objects.create_user(d['username'], d['email'], d['password'], first_name=d['full_name'], is_active=False)
    Profile.objects.create(user=user, role='marketing')
    record(request, 'signup', user.username, 'Waiting for approval')
    return ok(done=True)


@api(('POST',), auth=False)
def password_reset(request):
    form = PasswordResetForm(request.data)
    if not form.is_valid():
        return form_fail(form)
    if too_many_resets(request):
        return fail('Too many reset requests. Please wait 15 minutes and try again.', 429)
    record(request, 'change', form.cleaned_data['email'], RESET_REQUEST)
    form.save(request=request, use_https=request.is_secure(), email_template_name='crm/reset_email.txt',
              subject_template_name='crm/reset_subject.txt',
              extra_email_context={'COMPANY_NAME': appsettings.company_name()})
    return ok(done=True)  # same answer whether or not the email exists


@api(('POST',), auth=False)
def password_reset_confirm(request):
    try:
        user = User.objects.get(pk=urlsafe_base64_decode(str(request.data.get('uid', ''))).decode())
    except (ValueError, OverflowError, User.DoesNotExist):
        user = None
    if not user or not default_token_generator.check_token(user, str(request.data.get('token', ''))):
        return fail('This reset link is invalid or has expired.')
    form = SetPasswordForm(user, request.data)
    if not form.is_valid():
        return form_fail(form)
    form.save()
    record(request, 'change', user.username, 'Password reset by email link')
    return ok(done=True)


@api(('POST',))
def password_change(request):
    form = PasswordChangeForm(request.user, request.data)
    if not form.is_valid():
        return form_fail(form)
    form.save()
    update_session_auth_hash(request, form.user)
    record(request, 'change', form.user.username, 'Changed own password')
    return ok(done=True)


def signed_in():
    """Unexpired sessions grouped by user id."""
    found = {}
    for session in Session.objects.filter(expire_date__gt=timezone.now()):
        uid = session.get_decoded().get('_auth_user_id')
        if uid:
            found.setdefault(int(uid), []).append(session.session_key)
    return found


@api(('GET', 'POST'), admin=True)
def users(request):
    if request.method == 'POST':
        action = request.data.get('action')
        if action == 'create':
            return create_user(request)
        user = get_object_or_404(User, pk=request.data.get('user') or 0)
        if user == request.user or user.is_superuser:
            return fail('You cannot change this account here.')
        name = user.username
        if action in ('approve', 'disable'):
            newly_approved = action == 'approve' and not user.is_active and not user.last_login
            user.is_active = action == 'approve'
            user.save(update_fields=['is_active'])
            if action == 'disable':
                Session.objects.filter(session_key__in=signed_in().get(user.pk, [])).delete()
            what = 'Account approved or enabled' if action == 'approve' else 'Account disabled'
            if newly_approved and user.email:
                send_approval_email(request, user)
        elif action == 'reject' and not user.is_active and not user.last_login:
            user.delete()
            what = 'Account request cancelled'
        elif action in ('make_admin', 'make_marketing'):
            p, _ = Profile.objects.get_or_create(user=user)
            p.role = 'admin' if action == 'make_admin' else 'marketing'
            p.save()
            what = f'Role changed to {p.get_role_display()}'
        elif action == 'reset_password':
            form = SetPasswordForm(user, {'new_password1': request.data.get('password', ''),
                                          'new_password2': request.data.get('password', '')})
            if not form.is_valid():
                return fail(' '.join(e for errors in form.errors.values() for e in errors))
            form.save()
            Session.objects.filter(session_key__in=signed_in().get(user.pk, [])).delete()
            what = 'Password reset'
        elif action == 'sign_out':
            Session.objects.filter(session_key__in=signed_in().get(user.pk, [])).delete()
            what = 'Signed out of all devices'
        else:
            return fail('That action is not allowed. Use Disable for accounts that have been used.')
        record(request, 'change', name, f'{what} by {request.user.username}')
        return ok(done=True)
    sessions = signed_in()
    return ok(users=[{'id': u.pk, 'username': u.username, 'name': u.first_name, 'email': u.email,
                      'active': u.is_active, 'superuser': u.is_superuser, 'self': u == request.user,
                      'used': bool(u.last_login), 'last_login': when(u.last_login), 'joined': when(u.date_joined),
                      'sessions': len(sessions.get(u.pk, [])), 'role': 'admin' if is_admin(u) else 'marketing'}
                     for u in User.objects.select_related('profile').order_by('is_active', 'username')])


def send_approval_email(request, user):
    company = appsettings.company_name()
    try:
        send_mail(f'Your {company} account is approved',
                  f'Hello {user.first_name or user.username},\n\nYour account has been approved. Sign in here:\n'
                  f'{request.build_absolute_uri("/login")}\n', settings.DEFAULT_FROM_EMAIL, [user.email])
    except Exception:  # the approval stands even if the mail server is unreachable
        logger.exception('Could not send the approval email')


def create_user(request):
    d = request.data
    form = SignupForm({**d, 'confirm_password': d.get('password', '')})
    if not form.is_valid():
        return form_fail(form)
    c = form.cleaned_data
    role = 'admin' if d.get('role') == 'admin' else 'marketing'
    user = User.objects.create_user(c['username'], c['email'], c['password'], first_name=c['full_name'])
    Profile.objects.create(user=user, role=role)
    record(request, 'change', user.username, f'Account created ({role}) by {request.user.username}')
    return ok(done=True)


@api(admin=True)
def login_activity(request):
    events = LoginEvent.objects.all()
    today = events.filter(at__date=timezone.localdate())
    counts = {'logins_today': today.filter(kind='login').count(), 'failed_today': today.filter(kind='failed').count()}
    if request.GET.get('kind'):
        events = events.filter(kind=request.GET['kind'])
    q = request.GET.get('q', '').strip()
    if q:
        events = events.filter(Q(username__icontains=q) | Q(detail__icontains=q))
    return ok(**counts, count=events.count(),
              events=[{'id': e.pk, 'kind': e.kind, 'label': e.get_kind_display(), 'username': e.username,
                       'detail': e.detail, 'ip': e.ip, 'device': e.device, 'at': when(e.at)} for e in events[:200]])

# ---------- settings ----------
@api(('GET', 'POST'), admin=True)
def business_settings(request):
    if request.method == 'POST':
        try:
            appsettings.save(request.data)
        except ValueError as e:
            return fail(str(e))
        changed = ', '.join(sorted(request.data))
        record(request, 'change', request.user.username, f'Settings updated: {changed}')
    return ok(settings=appsettings.get())


@api(('GET', 'POST'))
def profile(request):
    user = request.user
    if request.method == 'POST':
        name = str(request.data.get('name', '')).strip()[:100]
        address = str(request.data.get('email', '')).strip().lower()
        try:
            validate_email(address)
        except ValidationError:
            return fail('Enter a valid email.')
        if User.objects.filter(email__iexact=address).exclude(pk=user.pk).exists():
            return fail('Another account already uses this email.')
        if address != user.email.lower():
            record(request, 'change', user.username, 'Changed own email')
        user.first_name, user.email = name, address
        user.save(update_fields=['first_name', 'email'])
    return ok(username=user.username, name=user.first_name, email=user.email,
              role='Admin (Closing)' if is_admin(user) else 'Marketing')


# ---------- sales requests ----------
def request_row(r):
    return {'id': r.pk, 'lead_id': r.lead_id, 'lead': r.lead.name, 'phone': r.lead.phone, 'unit': str(r.unit),
            'unit_status': r.unit.status, 'list_price': float(r.unit.total_price), 'price': float(r.price),
            'note': r.note, 'status': r.status, 'status_label': r.get_status_display(), 'reason': r.reason,
            'by': r.requested_by.username, 'decided_by': r.decided_by.username if r.decided_by else '',
            'created_at': when(r.created_at), 'booking_id': r.booking_id}


def parse_price(value):
    """A positive amount in whole rupees, or None."""
    try:
        price = Decimal(str(value))
    except InvalidOperation:
        return None
    if not price.is_finite() or price < 1 or price >= Decimal('1e11'):
        return None
    return price.quantize(Decimal('1'))


@api(('GET', 'POST'))
def lead_sales_request(request, pk):
    lead = get_object_or_404(visible_leads(request.user), pk=pk)
    if request.method == 'POST':
        unit = get_object_or_404(Unit, pk=request.data.get('unit') or 0, status='available')
        price = parse_price(request.data.get('price') or unit.total_price)
        if price is None:
            return fail('Enter a price above zero.')
        if lead.bookings.filter(status__in=['active', 'completed']).exists():
            return fail('This lead already has a booking.')
        if lead.sales_requests.filter(status='pending').exists():
            return fail('A request for this lead is already waiting.')
        SalesRequest.objects.create(lead=lead, unit=unit, price=price, requested_by=request.user,
                                    note=str(request.data.get('note', ''))[:300])
        Note.objects.create(lead=lead, by=request.user, text=f'Sales request sent for {unit}.')
        return ok(done=True)
    rows = lead.sales_requests.select_related('lead', 'unit__project', 'requested_by', 'decided_by')
    return ok(requests=[request_row(r) for r in rows],
              units=[unit_row(u) for u in Unit.objects.filter(status='available').select_related('project')])


@api(('GET', 'POST'), admin=True)
def sales_requests(request):
    rows = SalesRequest.objects.select_related('lead', 'unit__project', 'requested_by', 'decided_by')
    if request.method == 'POST':
        item = get_object_or_404(rows, pk=request.data.get('id') or 0)
        action = request.data.get('action')
        if action not in ('accept', 'reject'):
            return fail('Unknown action.')
        try:
            with transaction.atomic():
                # claim the request first so two admins cannot both decide it
                claimed = SalesRequest.objects.filter(pk=item.pk, status='pending').update(
                    status='accepted' if action == 'accept' else 'rejected', decided_by=request.user,
                    decided_at=timezone.now(), reason=str(request.data.get('reason', ''))[:200])
                if not claimed:
                    return fail('This request has already been decided.')
                if action == 'accept':
                    booking = make_booking(item.lead, item.unit, item.price, request.user)
                    SalesRequest.objects.filter(pk=item.pk).update(booking=booking)
                Note.objects.create(lead=item.lead, by=request.user, text=f'Sales request {action}ed for {item.unit}.')
        except ValueError as e:
            return fail(str(e))
        return ok(done=True)
    return ok(pending=rows.filter(status='pending').count(), requests=[request_row(r) for r in rows[:200]])


# ---------- dashboard ----------
@api()
def dashboard(request):
    leads = visible_leads(request.user)
    counts = {r['stage']: r['n'] for r in leads.values('stage').annotate(n=Count('id'))}
    total = sum(counts.values())
    today = timezone.localdate()
    days = [today - timedelta(days=i) for i in range(29, -1, -1)]
    rows = leads.filter(created_at__date__gte=days[0]).annotate(d=TruncDate('created_at')).values('d').annotate(n=Count('id'))
    got = {r['d']: r['n'] for r in rows}
    series = [got.get(d, 0) for d in days]
    last, prev = sum(series[-7:]), sum(series[-14:-7])
    data = {
        'total': total, 'today': series[-1], 'today_date': today, 'week_total': last,
        'week_change': round((last - prev) * 100 / prev) if prev else (100 if last else 0),
        'won': counts.get('closed', 0),
        'conversion': round(counts.get('closed', 0) * 100 / total, 1) if total else 0,
        'active': total - counts.get('closed', 0) - counts.get('lost', 0),
        'trend': [{'date': d, 'n': n} for d, n in zip(days, series)],
        'stages': [{'key': k, 'label': label, 'n': counts.get(k, 0)} for k, label in Lead.STAGES],
    }
    if is_admin(request.user):
        data.update(
            calls_today=CallSession.objects.filter(started_at__date=today).count(),
            human=[lead_row(l) for l in leads.filter(needs_human=True)[:10]],
            visits=[lead_row(l) for l in leads.filter(site_visit_at__gte=timezone.now()).order_by('site_visit_at')[:5]],
            activity=[{'id': n.pk, 'kind': n.kind, 'text': n.text, 'at': when(n.created_at), 'lead_id': n.lead_id,
                       'lead': n.lead.name} for n in Note.objects.select_related('lead')[:8]],
            unit_counts=[{'key': k, 'label': label, 'n': Unit.objects.filter(status=k).count()} for k, label in Unit.STATUSES],
            by_marketer=[{'username': r['added_by__username'], 'n': r['n']}
                         for r in leads.values('added_by__username').annotate(n=Count('id')).order_by('-n')])
    else:
        data['recent'] = [lead_row(l) for l in leads[:8]]
    return ok(data)


# ---------- leads ----------
@api()
def options(request):
    return ok(stages=Lead.STAGES, languages=Lead._meta.get_field('language').choices,
              projects=[[p.pk, p.name] for p in Project.objects.all()],
              unit_types=Unit.TYPES, unit_statuses=Unit.STATUSES)


@api(('GET', 'POST'))
def leads(request):
    if request.method == 'POST':
        form = LeadForm(request.data)
        if not form.is_valid():
            return form_fail(form)
        lead = form.save(commit=False)
        lead.added_by = request.user
        lead.save()
        return ok(id=lead.pk, name=lead.name)
    qs = visible_leads(request.user)
    g = request.GET
    if g.get('stage') == 'active':
        qs = qs.exclude(stage__in=['closed', 'lost'])
    elif g.get('stage'):
        qs = qs.filter(stage=g['stage'])
    if g.get('q', '').strip():
        q = g['q'].strip()
        qs = qs.filter(Q(name__icontains=q) | Q(phone__icontains=q))
    try:
        day = parse_date(g.get('date', ''))
    except ValueError:
        day = None
    if day:
        qs = qs.filter(created_at__date=day)
    if g.get('by') and is_admin(request.user):
        qs = qs.filter(added_by__username=g['by'])
    if g.get('called') == 'today' and is_admin(request.user):
        qs = qs.filter(calls__started_at__date=timezone.localdate()).distinct()
    return ok(count=qs.count(), leads=[lead_row(l) for l in qs[:300]])


@api(('POST',))
def lead_upload(request):
    f = request.FILES.get('file')
    if not f:
        return fail('Choose a CSV file.')
    if f.size > 2 * 1024 * 1024:
        return fail('The file is larger than 2 MB.')
    added = dupes = bad = 0
    for row in csv.reader(io.StringIO(f.read().decode('utf-8-sig', errors='ignore'))):
        if len(row) < 2:
            continue
        name, phone = row[0].strip(), clean_phone(row[1])
        if name.lower() in ('name', 'client name') and not phone:
            continue  # header row
        if not name or not phone:
            bad += 1
        elif Lead.objects.filter(phone=phone).exists():
            dupes += 1
        else:
            Lead.objects.create(name=name[:120], phone=phone, added_by=request.user,
                                source=(row[2].strip() if len(row) > 2 else 'CSV upload')[:80])
            added += 1
    return ok(added=added, dupes=dupes, bad=bad)


def _safe(value):
    """Stop spreadsheet programs from running a cell as a formula."""
    text = str(value or '')
    return "'" + text if text.startswith(('=', '+', '-', '@', '\t', '\r')) else text


@api(admin=True)
def export_leads(request):
    resp = HttpResponse(content_type='text/csv; charset=utf-8')
    resp['Content-Disposition'] = f'attachment; filename="leads-{timezone.localdate()}.csv"'
    resp.write('﻿')
    out = csv.writer(resp)
    out.writerow(['Name', 'Phone', 'Email', 'Source', 'Stage', 'Project', 'Unit', 'Added by', 'Added on'])
    for l in Lead.objects.select_related('project', 'unit', 'added_by'):
        out.writerow([_safe(v) for v in (l.name, l.phone, l.email, l.source, l.get_stage_display(),
                      l.project and l.project.name, l.unit and l.unit.unit_number, l.added_by.username,
                      timezone.localtime(l.created_at).strftime('%d-%m-%Y'))])
    return resp


@api()
def pipeline(request):
    qs = visible_leads(request.user)
    columns = []
    for key, label in Lead.STAGES:
        stage = qs.filter(stage=key).order_by('-created_at')
        columns.append({'key': key, 'label': label, 'n': stage.count(), 'leads': [lead_row(l) for l in stage[:12]]})
    return ok(columns=columns)


@api(('GET', 'POST'))
def lead_detail(request, pk):
    lead = get_object_or_404(visible_leads(request.user), pk=pk)
    admin = is_admin(request.user)
    available = Unit.objects.filter(status='available') | Unit.objects.filter(pk=lead.unit_id or 0)
    if request.method == 'POST':
        if not admin:
            return fail('Admin access only.', 403)
        data = {k: ('' if v is None else v) for k, v in request.data.items()}
        form = AdminLeadForm(data, instance=lead)
        form.fields['unit'].queryset = available
        if not form.is_valid():
            return form_fail(form)
        lead = form.save()
        if lead.unit and lead.stage == 'booking' and lead.unit.status == 'available':
            lead.unit.status = 'booked'
            lead.unit.save()
        if lead.unit and lead.stage == 'closed':
            lead.unit.status = 'sold'
            lead.unit.save()
        return ok(done=True)
    data = lead_row(lead)
    data.update(email=lead.email, source=lead.source, admin=admin)
    if admin:
        timeline = [{'key': f'n{n.pk}', 'kind': 'note', 'at': when(n.created_at), 'title': n.get_kind_display(),
                     'text': n.text, 'by': n.by.username if n.by else ''} for n in lead.notes.select_related('by')]
        timeline += [{'key': f'c{c.pk}', 'kind': 'call', 'at': when(c.started_at),
                      'title': f'AI call · {c.outcome or c.status}', 'text': c.summary, 'call_id': c.pk}
                     for c in lead.calls.all()]
        timeline += [{'key': f'e{e.pk}', 'kind': 'email', 'at': when(e.created_at), 'title': f'Email {e.status}',
                      'text': e.subject} for e in lead.emails.all()]
        timeline.sort(key=lambda x: x['at'], reverse=True)
        allowed, reason = can_call(lead, ignore_hours=True)
        data.update(
            timeline=timeline, can_call=allowed, cannot_reason=reason, call_attempts=lead.call_attempts,
            form={'stage': lead.stage, 'email': lead.email, 'language': lead.language, 'project': lead.project_id,
                  'unit': lead.unit_id, 'do_not_call': lead.do_not_call, 'ai_paused': lead.ai_paused,
                  'needs_human': lead.needs_human,
                  'next_followup': timezone.localtime(lead.next_followup).strftime('%Y-%m-%dT%H:%M') if lead.next_followup else ''},
            units=[unit_row(u) for u in available.select_related('project')],
            bookings=[{'id': b.pk, 'unit': str(b.unit), 'status_label': b.get_status_display()}
                      for b in lead.bookings.select_related('unit__project')])
    return ok(data)


@api(('POST',), admin=True)
def lead_note(request, pk):
    lead = get_object_or_404(Lead, pk=pk)
    form = NoteForm(request.data)
    if not form.is_valid():
        return form_fail(form)
    note = form.save(commit=False)
    note.lead, note.by = lead, request.user
    note.save()
    return ok(done=True)


@api(('POST',), admin=True)
def human_done(request, pk):
    lead = get_object_or_404(Lead, pk=pk)
    lead.needs_human, lead.human_reason = False, ''
    lead.save(update_fields=['needs_human', 'human_reason'])
    return ok(done=True)


# ---------- AI calling and email ----------
@api(('POST',), admin=True)
def call_start(request, pk):
    lead = get_object_or_404(Lead, pk=pk)
    live = lead.calls.filter(status='live').first()
    if live:  # reopen it: attempts are counted when a call ends
        return ok(id=live.pk)
    allowed, reason = can_call(lead, ignore_hours=True)  # simulated calls may run outside calling hours
    if not allowed:
        return fail(f'Cannot call: {reason}')
    language = request.data.get('language')
    call = ai.start_call(lead, simulated=True, language=language if language in ('hi', 'mr', 'en') else lead.language)
    return ok(id=call.pk)


@api(('GET', 'POST'), admin=True)
def call_room(request, pk):
    call = get_object_or_404(CallSession.objects.select_related('lead'), pk=pk)
    if request.method == 'POST' and call.status == 'live':
        if request.data.get('hangup'):
            ai.hang_up(call)
        elif str(request.data.get('text', '')).strip():
            ai.lead_says(call, str(request.data['text']).strip())
        call.refresh_from_db()
    return ok(id=call.pk, status=call.status, outcome=call.outcome, summary=call.summary, transcript=call.transcript,
              language=call.language, lead_id=call.lead_id, lead=call.lead.name, lead_email=call.lead.email,
              live_ai=bool(os.environ.get('ANTHROPIC_API_KEY')))


@api(('GET', 'POST'), admin=True)
def email(request, pk):
    lead = get_object_or_404(Lead, pk=pk)
    if request.method == 'POST':
        subject, body = str(request.data.get('subject', '')).strip(), str(request.data.get('body', '')).strip()
        if not subject or not body:
            return fail('Enter a subject and a message.')
        try:
            log = emailer.send_lead_email(lead, subject, body)
        except ValueError as e:
            return fail(str(e))
        Note.objects.create(lead=lead, kind='email', text=f'[Email {log.status}] {log.subject}', by=request.user)
        return ok(status=log.status)
    subject, body = emailer.draft_email(lead)
    return ok(lead=lead.name, email=lead.email, subject=subject, body=body)


# ---------- inventory ----------
@api()
def projects(request):
    return ok(projects=[project_row(p) for p in Project.objects.all()])


@api()
def project_detail(request, pk):
    project = get_object_or_404(Project, pk=pk)
    return ok(project=project_row(project), units=[unit_row(u) for u in project.units.select_related('project')])


@api()
def units(request):
    qs = Unit.objects.select_related('project')
    if request.GET.get('status'):
        qs = qs.filter(status=request.GET['status'])
    return ok(units=[unit_row(u) for u in qs])


@api()
def unit_detail(request, pk):
    unit = get_object_or_404(Unit.objects.select_related('project'), pk=pk)
    data = unit_row(unit)
    commercial = unit.unit_type in ('shop', 'office')
    current = appsettings.get()
    gst = current['gst_commercial' if commercial else 'gst_residential']
    data.update(rera=unit.project.rera_number, gst=0 if unit.project.status == 'ready' else gst,
                **{k: current[k] for k in ('stamp_duty', 'registration_fee', 'loan_rate', 'loan_down', 'loan_years')})
    buyer = unit.leads.filter(stage__in=['booking', 'closed']).first()
    if buyer and is_admin(request.user):
        data['buyer'] = {'id': buyer.pk, 'name': buyer.name}
    return ok(data)


# ---------- closing ----------
@api(admin=True)
def bookings(request):
    rows = list(Booking.objects.select_related('lead', 'unit__project').prefetch_related('payments'))
    live = [b for b in rows if b.status != 'cancelled']
    overdue = Payment.objects.filter(booking__status='active', paid_on=None, due_date__lt=timezone.localdate())
    return ok(bookings=[booking_row(b) for b in rows], count=len(live),
              value=float(sum(b.agreed_price for b in live)), collected=float(sum(b.paid for b in live)),
              overdue=float(overdue.aggregate(s=Sum('amount'))['s'] or 0))


@api(('GET', 'POST'), admin=True)
def book(request, pk):
    lead = get_object_or_404(Lead, pk=pk)
    if request.method == 'POST':
        unit = get_object_or_404(Unit, pk=request.data.get('unit') or 0)
        try:
            price = Decimal(str(request.data.get('price') or unit.total_price))
            if not price.is_finite() or price <= 0 or price >= Decimal('1e11'):
                return fail('Enter a price above zero.')
            booking = make_booking(lead, unit, price.quantize(Decimal('1')), request.user)
        except InvalidOperation:
            return fail('Enter the price as a number.')
        except ValueError as e:
            return fail(str(e))
        return ok(id=booking.pk)
    available = Unit.objects.filter(status='available') | Unit.objects.filter(pk=lead.unit_id or 0)
    return ok(lead=lead.name, unit=lead.unit_id, units=[unit_row(u) for u in available.select_related('project')])


@api(('GET', 'POST'), admin=True)
def booking_detail(request, pk):
    booking = get_object_or_404(Booking.objects.select_related('lead', 'unit__project'), pk=pk)
    if request.method == 'POST':
        action = request.data.get('action')
        if booking.status != 'active':
            return fail('This booking is closed and cannot be changed.')
        if action == 'pay':
            p = get_object_or_404(booking.payments, pk=request.data.get('payment') or 0, paid_on=None)
            try:
                paid_on = parse_date(str(request.data.get('paid_on', ''))) or timezone.localdate()
            except ValueError:
                return fail('Enter a valid date.')
            p.paid_on = paid_on
            p.mode = str(request.data.get('mode', ''))[:20]
            p.reference = str(request.data.get('reference', ''))[:60]
            p.save()
            Note.objects.create(lead=booking.lead, by=request.user, text=f'Payment received: {p.label}, Rs {p.amount}.')
        elif action == 'documents':
            got = request.data.get('documents') or []
            booking.documents = {d: d in got for d in DOCUMENTS}
            booking.save(update_fields=['documents'])
        elif action == 'complete':
            if booking.balance > 0 or booking.docs_missing:
                return fail('Collect all payments and documents before completing the sale.')
            finish_booking(booking, 'completed', 'sold', 'closed', request.user)
        elif action == 'cancel':
            finish_booking(booking, 'cancelled', 'available', 'negotiation', request.user)
        else:
            return fail('Unknown action.')
        booking = Booking.objects.select_related('lead', 'unit__project').get(pk=pk)
    data = booking_row(booking)
    data.update(
        payments=[{'id': p.pk, 'label': p.label, 'amount': float(p.amount), 'due_date': p.due_date,
                   'paid_on': p.paid_on, 'mode': p.mode, 'reference': p.reference,
                   'overdue': not p.paid_on and p.due_date < timezone.localdate() and booking.status == 'active'}
                  for p in booking.payments.all()],
        documents=[{'name': d, 'got': booking.documents.get(d, False)} for d in DOCUMENTS])
    return ok(data)


@api(admin=True)
def followups(request):
    now = timezone.now()
    end_today = timezone.localtime().replace(hour=23, minute=59, second=59)
    open_leads = visible_leads(request.user).exclude(stage__in=['closed', 'lost'])
    due = open_leads.exclude(next_followup=None).order_by('next_followup')
    overdue = Payment.objects.filter(booking__status='active', paid_on=None,
                                     due_date__lt=timezone.localdate()).select_related('booking__lead')
    return ok(
        human=[lead_row(l) for l in open_leads.filter(needs_human=True)],
        payments=[{'id': p.pk, 'booking_id': p.booking_id, 'lead': p.booking.lead.name, 'label': p.label,
                   'amount': float(p.amount), 'due_date': p.due_date} for p in overdue],
        overdue=[lead_row(l) for l in due.filter(next_followup__lt=now)],
        today=[lead_row(l) for l in due.filter(next_followup__gte=now, next_followup__lte=end_today)],
        upcoming=[lead_row(l) for l in due.filter(next_followup__gt=end_today)[:50]],
        visits=[lead_row(l) for l in open_leads.filter(site_visit_at__gte=now).order_by('site_visit_at')])
