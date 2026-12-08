"""Django's data admin (/admin/). Day-to-day work happens in the React app."""
from django.conf import settings
from django.contrib import admin
from django.contrib.auth.admin import GroupAdmin, UserAdmin
from django.contrib.auth.models import Group, User
from django.db import models
from django.db.models import Count, Min, Q, Sum
from django.forms import Textarea
from django.urls import reverse
from django.utils import timezone
from django.utils.html import format_html

from .models import (DOCUMENTS, Booking, CallSession, EmailLog, Lead, LoginEvent, Note, Payment, Profile,
                     Project, SalesRequest, Unit)

admin.site.site_header = 'Wow Infratech'
admin.site.site_title = 'Wow Infratech Admin'
admin.site.index_title = 'Back office'
admin.site.empty_value_display = '—'

_default_context = admin.site.each_context


def each_context(request):
    """Adds where the React app lives, for the CRM menu around admin pages."""
    context = _default_context(request)
    # Through the app (Vite proxy) the pages share an address; opened straight on Django they don't.
    base = ''
    if settings.DEBUG and request.get_port() == '8000':
        base = f"{request.scheme}://{request.get_host().rsplit(':', 1)[0]}:5173"
    return {**context, 'app_base': base, 'site_url': f'{base}/'}


admin.site.each_context = each_context

# Badge colour for each status or stage value
TONES = {
    'green': {'available', 'ready', 'closed', 'completed', 'accepted', 'sent', 'login'},
    'amber': {'blocked', 'construction', 'negotiation', 'site_visit', 'pending', 'draft', 'live'},
    'blue': {'booked', 'upcoming', 'new', 'contacted', 'interested', 'booking', 'active'},
    'red': {'lost', 'cancelled', 'rejected', 'failed'},
}


def badge(value, label):
    tone = next((t for t, values in TONES.items() if value in values), 'grey')
    return format_html('<span class="badge badge-{}">{}</span>', tone, label)


def rupees(amount):
    """Indian digit grouping: 12345678 -> ₹1,23,45,678"""
    if amount is None:
        return '—'
    n = round(amount)
    digits = str(abs(n))
    head, tail = digits[:-3], digits[-3:]
    groups = []
    while head:
        groups.insert(0, head[-2:])
        head = head[:-2]
    return f"{'-' if n < 0 else ''}₹{','.join(groups + [tail])}"


def home_stats():
    """Headline numbers for the admin home page."""
    leads = Lead.objects.aggregate(total=Count('pk'), open=Count('pk', filter=~Q(stage__in=['closed', 'lost'])))
    units = Unit.objects.aggregate(total=Count('pk'), free=Count('pk', filter=Q(status='available')))
    bookings = Booking.objects.aggregate(live=Count('pk', filter=~Q(status='cancelled')),
                                         active=Count('pk', filter=Q(status='active')))
    return [
        {'label': 'Leads', 'value': leads['total'], 'hint': f"{leads['open']} still open", 'url': reverse('admin:crm_lead_changelist')},
        {'label': 'Projects', 'value': Project.objects.count(), 'hint': f"{units['total']} units", 'url': reverse('admin:crm_project_changelist')},
        {'label': 'Available units', 'value': units['free'], 'hint': f"of {units['total']}", 'url': reverse('admin:crm_unit_changelist') + '?status__exact=available'},
        {'label': 'Bookings', 'value': bookings['live'], 'hint': f"{bookings['active']} in progress", 'url': reverse('admin:crm_booking_changelist')},
    ]


_default_index = admin.site.index


def index(request, extra_context=None):
    return _default_index(request, {'stats': home_stats(), **(extra_context or {})})


admin.site.index = index


class ViewOnly:
    """Records the app writes itself. Editing them here would skip the app's checks."""
    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


def two_lines(top, bottom):
    return format_html('<span class="cell"><b>{}</b><small>{}</small></span>', top, bottom)


class SummaryTiles:
    """Clickable counts above a list, one per value of `summary_field`. Counts cover all records."""
    change_list_template = 'admin/summary_change_list.html'
    summary_field = ''
    summary_choices = None  # (value, label) pairs, for fields without choices of their own
    summary_tones = TONES

    def changelist_view(self, request, extra_context=None):
        choices = self.summary_choices or self.model._meta.get_field(self.summary_field).choices
        counts = dict(self.model.objects.order_by().values_list(self.summary_field).annotate(n=Count('pk')))
        total = sum(counts.values())
        key = f'{self.summary_field}__exact'
        chosen = request.GET.get(key, '')
        tiles = [{'label': 'All', 'value': total, 'share': 100 if total else 0, 'tone': 'navy', 'url': '?', 'on': not chosen}]
        for value, label in choices:
            n = counts.get(value, 0)
            tiles.append({'label': label, 'value': n, 'share': round(n * 100 / total) if total else 0,
                          'tone': next((t for t, values in self.summary_tones.items() if value in values), 'grey'),
                          'url': f'?{key}={value}', 'on': chosen == str(value)})
        return super().changelist_view(request, {'tiles': tiles, **(extra_context or {})})


def person(title, subtitle):
    """Initial avatar with a name and a smaller line under it."""
    return format_html('<span class="person"><i>{}</i>{}</span>', title[:1].upper(), two_lines(title, subtitle))


def role_badge(user):
    """What this account can do in the CRM app."""
    profile = getattr(user, 'profile', None)
    if user.is_superuser:
        tone, label = 'amber', 'Superuser'
    elif not profile:
        tone, label = 'grey', 'No profile'
    elif profile.role == Profile.ADMIN:
        tone, label = 'blue', profile.get_role_display()
    else:
        tone, label = 'green', profile.get_role_display()
    return format_html('<span class="badge badge-{}">{}</span>', tone, label)


def account_cell(user):
    state = badge('ready', 'Active') if user.is_active else badge('cancelled', 'Not active')
    seen = f'Last sign-in {timezone.localtime(user.last_login):%d %b %Y}' if user.last_login else 'Never signed in'
    return format_html('<span class="cell">{}<small>{}</small></span>', state, seen)


@admin.register(Profile)
class ProfileAdmin(SummaryTiles, admin.ModelAdmin):
    summary_field = 'role'
    summary_tones = {'green': {Profile.MARKETING}, 'blue': {Profile.ADMIN}}
    list_display = ('member', 'email', 'role_label', 'account')  # role is filtered by the cards
    list_filter = ('user__is_active',)
    search_fields = ('user__username', 'user__first_name', 'user__email')
    list_select_related = ('user',)
    ordering = ('user__username',)

    @admin.display(description='Team member', ordering='user__username')
    def member(self, obj):
        return person(obj.user.username, obj.user.get_full_name() or 'No full name')

    @admin.display(description='Email', ordering='user__email')
    def email(self, obj):
        return obj.user.email or None

    @admin.display(description='Role', ordering='role')
    def role_label(self, obj):
        tone = 'blue' if obj.role == Profile.ADMIN else 'green'
        return format_html('<span class="badge badge-{}">{}</span>', tone, obj.get_role_display())

    @admin.display(description='Account', ordering='user__is_active')
    def account(self, obj):
        return account_cell(obj.user)


admin.site.unregister(User)
admin.site.unregister(Group)


@admin.register(User)
class TeamUserAdmin(SummaryTiles, UserAdmin):
    """Django's own user admin (add, edit, change password) with a richer list."""
    summary_field = 'is_active'
    summary_choices = [(1, 'Active'), (0, 'Not active')]
    summary_tones = {'green': {1}, 'red': {0}}
    list_display = ('member', 'email', 'access', 'account')
    list_filter = ('is_staff', 'is_superuser', 'groups')
    list_select_related = ('profile',)

    @admin.display(description='User', ordering='username')
    def member(self, obj):
        return person(obj.username, obj.get_full_name() or 'No full name')

    @admin.display(description='Access')
    def access(self, obj):
        return format_html('<span class="cell">{}<small>{}</small></span>', role_badge(obj),
                           'Can open this back office' if obj.is_staff else 'CRM app only')

    @admin.display(description='Account', ordering='is_active')
    def account(self, obj):
        return account_cell(obj)


@admin.register(Group)
class TeamGroupAdmin(GroupAdmin):
    list_display = ('group', 'members', 'allowed')

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(
            member_count=Count('user', distinct=True), permission_count=Count('permissions', distinct=True))

    @admin.display(description='Group', ordering='name')
    def group(self, obj):
        return person(obj.name, 'Permission group')

    @admin.display(ordering='member_count')
    def members(self, obj):
        return f'{obj.member_count} user{"" if obj.member_count == 1 else "s"}'

    @admin.display(description='Permissions', ordering='permission_count')
    def allowed(self, obj):
        return f'{obj.permission_count} permission{"" if obj.permission_count == 1 else "s"}'


@admin.register(Project)
class ProjectAdmin(SummaryTiles, admin.ModelAdmin):
    summary_field = 'status'
    list_display = ('project', 'status_badge', 'inventory', 'starting_price')
    list_filter = ('status',)
    search_fields = ('name', 'location', 'rera_number')
    ordering = ('name',)

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(
            unit_count=Count('units'),
            free_count=Count('units', filter=Q(units__status='available')),
            taken_count=Count('units', filter=Q(units__status__in=['booked', 'sold'])),
            lowest=Min('units__total_price', filter=Q(units__total_price__gt=0)))

    @admin.display(description='Project', ordering='name')
    def project(self, obj):
        words = obj.name.split()
        rera = f'RERA {obj.rera_number}' if obj.rera_number else 'No RERA number'
        return format_html('<span class="person"><i>{}</i><span class="cell"><b>{}</b><small>{}</small><small>{}</small></span></span>',
                           words[-1][:1].upper() if words else '', obj.name, obj.location or 'Location not set', rera)

    @admin.display(description='Inventory', ordering='free_count')
    def inventory(self, obj):
        if not obj.unit_count:
            return None
        taken = round(obj.taken_count * 100 / obj.unit_count)
        return format_html('<span class="cell pay"><b>{} of {} available</b><i><u style="width: {}%"></u></i>'
                           '<small>{}% booked or sold</small></span>', obj.free_count, obj.unit_count, taken, taken)

    @admin.display(description='Starts at', ordering='lowest')
    def starting_price(self, obj):
        return rupees(obj.lowest) if obj.lowest else None

    @admin.display(description='Status', ordering='status')
    def status_badge(self, obj):
        when = f'Possession {obj.possession_date:%b %Y}' if obj.possession_date else ''
        return format_html('<span class="cell">{}<small>{}</small></span>', badge(obj.status, obj.get_status_display()), when)

@admin.register(Unit)
class UnitAdmin(SummaryTiles, admin.ModelAdmin):
    summary_field = 'status'
    list_display = ('unit', 'layout', 'price', 'status_badge')
    list_filter = ('status', 'unit_type', 'project')
    search_fields = ('unit_number', 'tower', 'project__name')
    list_select_related = ('project',)
    list_per_page = 50

    @admin.display(description='Unit', ordering='unit_number')
    def unit(self, obj):
        return two_lines(obj.unit_number, obj.project.name)

    @admin.display(description='Layout', ordering='carpet_area')
    def layout(self, obj):
        where = f'Tower {obj.tower} · Floor {obj.floor}' if obj.tower else f'Floor {obj.floor}'
        return two_lines(f'{obj.get_unit_type_display()} · {obj.carpet_area:,.0f} sq ft', where)

    @admin.display(description='Price', ordering='total_price')
    def price(self, obj):
        rate = f'{rupees(obj.price_per_sqft)} / sq ft' if obj.price_per_sqft else ''
        return two_lines(rupees(obj.total_price), rate)

    @admin.display(description='Status', ordering='status')
    def status_badge(self, obj):
        return badge(obj.status, obj.get_status_display())


class NoteInline(admin.TabularInline):
    model = Note
    extra = 0
    fields = ('kind', 'text', 'by', 'created_at')
    readonly_fields = ('created_at',)
    formfield_overrides = {models.TextField: {'widget': Textarea(attrs={'rows': 2, 'cols': 30})}}


@admin.register(Lead)
class LeadAdmin(SummaryTiles, admin.ModelAdmin):
    summary_field = 'stage'
    list_display = ('lead', 'interest', 'stage_badge', 'next_step', 'added')
    list_filter = ('stage', 'project', 'source', 'needs_human', 'do_not_call', 'language')
    search_fields = ('name', 'phone', 'email')
    list_select_related = ('project', 'added_by')
    date_hierarchy = 'created_at'
    autocomplete_fields = ('project', 'unit')
    readonly_fields = ('created_at',)
    inlines = (NoteInline,)
    list_per_page = 50
    fieldsets = (
        ('Contact', {'fields': (('name', 'phone'), ('email', 'language'))}),
        ('Interest', {'fields': ('source', ('project', 'unit'))}),
        ('Pipeline', {'fields': ('stage', ('next_followup', 'site_visit_at'), ('added_by', 'created_at'))}),
        ('Calling', {'fields': (('do_not_call', 'ai_paused', 'needs_human'), ('human_reason', 'call_attempts'))}),
    )

    # The summary above the form is in templates/admin/crm/lead/change_form.html
    def change_view(self, request, object_id, form_url='', extra_context=None):
        # Read separately from the form's object, so a rejected save still shows what is stored.
        obj = self.get_object(request, object_id)
        if obj:
            order = [value for value, _ in Lead.STAGES if value != 'lost']
            reached = order.index(obj.stage) if obj.stage in order else -1
            now = timezone.now()

            def when(label, value):
                late = bool(value and value < now and obj.stage not in ('closed', 'lost'))
                text = f'{timezone.localtime(value):%d %b %Y, %I:%M %p}' if value else 'Not set'
                return {'label': label + (' (past)' if late else ''), 'value': text, 'late': late}

            warnings = []
            if obj.do_not_call:
                warnings.append('Do not call this lead.')
            if obj.needs_human:
                warnings.append(f'Needs a person to follow up. {obj.human_reason}'.strip())
            if obj.ai_paused:
                warnings.append('AI calling is paused for this lead.')
            extra_context = {
                'summary': {
                    'name': obj.name, 'phone': obj.phone, 'email': obj.email,
                    'badge': badge(obj.stage, obj.get_stage_display()),
                    'lost': obj.stage == 'lost',
                    'steps': [{'label': label, 'state': 'on' if i == reached else 'done' if i < reached else ''}
                              for i, (value, label) in enumerate((v, l) for v, l in Lead.STAGES if v != 'lost')],
                    'warnings': warnings,
                    'facts': [
                        {'label': 'Project', 'value': obj.project.name if obj.project else 'Not decided'},
                        {'label': 'Unit', 'value': obj.unit.unit_number if obj.unit else 'Not chosen'},
                        when('Next follow-up', obj.next_followup),
                        when('Site visit', obj.site_visit_at),
                    ],
                    'activity': [('Notes', obj.notes.count()), ('AI calls', obj.calls.count()),
                                 ('Emails', obj.emails.count()), ('Sales requests', obj.sales_requests.count())],
                    'bookings': [(reverse('admin:crm_booking_change', args=[b.pk]), f'{b.unit.unit_number} · {b.get_status_display()}')
                                 for b in obj.bookings.select_related('unit')],
                },
                **(extra_context or {}),
            }
        return super().change_view(request, object_id, form_url, extra_context)

    @admin.display(description='Lead', ordering='name')
    def lead(self, obj):
        return format_html('<span class="person"><i>{}</i>{}</span>', obj.name[:1].upper(), two_lines(obj.name, obj.phone))

    @admin.display(description='Interest', ordering='project__name')
    def interest(self, obj):
        return two_lines(obj.project.name if obj.project else 'Not decided', obj.source or 'No source')

    @admin.display(description='Stage', ordering='stage')
    def stage_badge(self, obj):
        human = format_html(' <span class="badge badge-red">Needs human</span>') if obj.needs_human else ''
        return format_html('{}{}', badge(obj.stage, obj.get_stage_display()), human)

    @admin.display(description='Next step', ordering='next_followup')
    def next_step(self, obj):
        when = obj.site_visit_at or obj.next_followup
        if not when or obj.stage in ('closed', 'lost'):
            return None
        past = when < timezone.now()
        kind = 'Site visit' if obj.site_visit_at else 'Follow-up'
        return format_html('<span class="cell{}"><b>{}</b><small>{}{}</small></span>', ' late' if past else '',
                           f'{timezone.localtime(when):%d %b}', kind, ' (past)' if past else '')

    @admin.display(description='Added', ordering='created_at')
    def added(self, obj):
        return two_lines(f'{timezone.localtime(obj.created_at):%d %b %Y}', f'by {obj.added_by.username}')


@admin.register(Note)
class NoteAdmin(SummaryTiles, admin.ModelAdmin):
    summary_field = 'kind'
    summary_tones = {'blue': {'call'}, 'green': {'email'}, 'amber': {'note'}}
    list_display = ('customer', 'short_text', 'type', 'added')  # type is filtered by the cards
    search_fields = ('text', 'lead__name', 'lead__phone')
    list_select_related = ('lead', 'by')
    autocomplete_fields = ('lead',)
    list_per_page = 50

    @admin.display(description='Customer', ordering='lead__name')
    def customer(self, obj):
        name = obj.lead.name
        return format_html('<span class="person"><i>{}</i>{}</span>', name[:1].upper(), two_lines(name, obj.lead.phone))

    @admin.display(description='Note')
    def short_text(self, obj):
        return format_html('<span class="cell mail">{}</span>', obj.text if len(obj.text) <= 140 else obj.text[:140] + '…')

    @admin.display(description='Type', ordering='kind')
    def type(self, obj):
        tone = next((t for t, values in self.summary_tones.items() if obj.kind in values), 'grey')
        return format_html('<span class="badge badge-{}">{}</span>', tone, obj.get_kind_display())

    @admin.display(description='Added', ordering='created_at')
    def added(self, obj):
        who = f' by {obj.by.username}' if obj.by else ''
        at = timezone.localtime(obj.created_at)
        return two_lines(f'{at:%d %b %Y}', f'{at:%I:%M %p}{who}')


class PaymentInline(ViewOnly, admin.TabularInline):
    model = Payment
    fields = ('label', 'amount', 'due_date', 'paid_on', 'mode', 'reference')


@admin.register(Booking)
class BookingAdmin(ViewOnly, SummaryTiles, admin.ModelAdmin):
    summary_field = 'status'
    list_display = ('customer', 'home', 'payment_progress', 'next_due', 'status_badge')
    list_filter = ('status', 'unit__project')
    search_fields = ('lead__name', 'lead__phone', 'unit__unit_number')
    list_select_related = ('lead', 'unit__project')
    date_hierarchy = 'booked_on'
    inlines = (PaymentInline,)

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related('payments')

    # The detail page is templates/admin/crm/booking/change_form.html
    def change_view(self, request, object_id, form_url='', extra_context=None):
        obj = self.get_object(request, object_id)
        if obj:
            today = timezone.localdate()
            cancelled = obj.status == 'cancelled'
            payments, overdue = [], 0
            for p in obj.payments.all():
                if p.paid_on:
                    tone, state = 'green', 'Paid'
                elif cancelled:
                    tone, state = 'grey', 'Cancelled'
                elif p.due_date < today:
                    tone, state = 'red', 'Overdue'
                    overdue += p.amount
                else:
                    tone, state = 'amber', 'Due'
                payments.append({'label': p.label, 'amount': rupees(p.amount), 'due': p.due_date, 'paid_on': p.paid_on,
                                 'how': ' · '.join(filter(None, [p.mode, p.reference])), 'tone': tone, 'state': state})
            figures = [
                {'label': 'Agreed price', 'value': rupees(obj.agreed_price), 'hint': f'Booked {obj.booked_on:%d %b %Y}'},
                {'label': 'Received', 'value': rupees(obj.paid), 'hint': f'{obj.paid_pct}% of agreed price'},
            ]
            if not cancelled:
                figures += [
                    {'label': 'Balance', 'value': rupees(obj.balance), 'hint': 'still to collect'},
                    {'label': 'Overdue', 'value': rupees(overdue), 'hint': 'unpaid past due date', 'late': bool(overdue)},
                ]
            unit = obj.unit
            extra_context = {
                'figures': figures,
                'paid_pct': min(obj.paid_pct, 100),
                'payments': payments,
                'status_html': badge(obj.status, obj.get_status_display()),
                'facts': [
                    ('Unit', f'{unit.unit_number} · {unit.project.name}'),
                    ('Layout', f'{unit.get_unit_type_display()} · {unit.carpet_area:,.0f} sq ft'),
                    ('Position', f'Tower {unit.tower} · Floor {unit.floor}' if unit.tower else f'Floor {unit.floor}'),
                    ('List price', rupees(unit.total_price)),
                ],
                'documents': [(name, bool(obj.documents.get(name))) for name in DOCUMENTS],
                'docs_have': len(DOCUMENTS) - obj.docs_missing,
                'lead_url': reverse('admin:crm_lead_change', args=[obj.lead_id]),
                'unit_url': reverse('admin:crm_unit_change', args=[obj.unit_id]),
                **(extra_context or {}),
            }
        return super().change_view(request, object_id, form_url, extra_context)

    def changelist_view(self, request, extra_context=None):
        live = Booking.objects.exclude(status='cancelled')
        value = live.aggregate(total=Sum('agreed_price'))['total'] or 0
        payments = Payment.objects.filter(booking__in=live).aggregate(
            received=Sum('amount', filter=Q(paid_on__isnull=False)),
            overdue=Sum('amount', filter=Q(paid_on__isnull=True, due_date__lt=timezone.localdate())))
        received = payments['received'] or 0
        money = [
            {'label': 'Booked value', 'value': rupees(value), 'hint': 'excluding cancelled'},
            {'label': 'Received', 'value': rupees(received),
             'hint': f'{round(received * 100 / value) if value else 0}% of booked value'},
            {'label': 'Balance', 'value': rupees(value - received), 'hint': 'still to collect'},
            {'label': 'Overdue', 'value': rupees(payments['overdue'] or 0), 'hint': 'unpaid past due date',
             'late': bool(payments['overdue'])},
        ]
        return super().changelist_view(request, {'money': money, **(extra_context or {})})

    @admin.display(description='Customer', ordering='lead__name')
    def customer(self, obj):
        name = obj.lead.name
        return format_html('<span class="person"><i>{}</i>{}</span>', name[:1].upper(), two_lines(name, obj.lead.phone))

    @admin.display(description='Unit', ordering='booked_on')
    def home(self, obj):
        return format_html('<span class="cell"><b>{}</b><small>{}</small><small>Booked {}</small></span>',
                           obj.unit.unit_number, obj.unit.project.name, f'{obj.booked_on:%d %b %Y}')

    @admin.display(description='Payments', ordering='agreed_price')
    def payment_progress(self, obj):
        rest = '' if obj.status == 'cancelled' else f'{rupees(obj.balance)} left'
        return format_html('<span class="cell pay"><b>{}</b><i><u style="width: {}%"></u></i><small>{} paid</small><small>{}</small></span>',
                           rupees(obj.agreed_price), min(obj.paid_pct, 100), rupees(obj.paid), rest)

    @admin.display(description='Next due')
    def next_due(self, obj):
        # payments are prefetched and already ordered by due date
        due = next((p for p in obj.payments.all() if not p.paid_on), None)
        if not due or obj.status == 'cancelled':
            return None
        late = due.due_date < timezone.localdate()
        return format_html('<span class="cell{}"><b>{}</b><small>{}{}</small><small>{}</small></span>',
                           ' late' if late else '', rupees(due.amount), due.label,
                           ' · overdue' if late else '', f'{due.due_date:%d %b %Y}')

    @admin.display(description='Status', ordering='status')
    def status_badge(self, obj):
        missing = obj.docs_missing
        note = f'{missing} doc{"s" if missing != 1 else ""} missing' if missing and obj.status != 'cancelled' else ''
        return format_html('<span class="cell">{}<small>{}</small></span>', badge(obj.status, obj.get_status_display()), note)


@admin.register(SalesRequest)
class SalesRequestAdmin(ViewOnly, SummaryTiles, admin.ModelAdmin):
    summary_field = 'status'
    list_display = ('customer', 'home', 'offer', 'requested', 'status_badge')
    list_filter = ('status',)
    search_fields = ('lead__name', 'lead__phone')
    list_select_related = ('lead', 'unit__project', 'requested_by', 'decided_by')

    @admin.display(description='Customer', ordering='lead__name')
    def customer(self, obj):
        name = obj.lead.name
        return format_html('<span class="person"><i>{}</i>{}</span>', name[:1].upper(), two_lines(name, obj.lead.phone))

    @admin.display(description='Unit', ordering='unit__unit_number')
    def home(self, obj):
        return two_lines(obj.unit.unit_number, obj.unit.project.name)

    @admin.display(description='Offer', ordering='price')
    def offer(self, obj):
        listed = obj.unit.total_price
        if not listed:
            return two_lines(rupees(obj.price), '')
        gap = obj.price - listed
        compare = 'At list price' if not gap else f'{rupees(abs(gap))} {"below" if gap < 0 else "above"} list'
        return two_lines(rupees(obj.price), compare)

    @admin.display(description='Requested', ordering='created_at')
    def requested(self, obj):
        note = obj.note if len(obj.note) <= 60 else obj.note[:60] + '…'
        return format_html('<span class="cell wrap"><b>{}</b><small>by {}</small><small>{}</small></span>',
                           f'{timezone.localtime(obj.created_at):%d %b %Y}', obj.requested_by.username, note)

    @admin.display(description='Status', ordering='status')
    def status_badge(self, obj):
        who = f'by {obj.decided_by.username}' if obj.decided_by and obj.status != 'pending' else ''
        return format_html('<span class="cell wrap">{}<small>{}</small><small>{}</small></span>',
                           badge(obj.status, obj.get_status_display()), who,
                           obj.reason if obj.status == 'rejected' else '')


@admin.register(CallSession)
class CallSessionAdmin(ViewOnly, SummaryTiles, admin.ModelAdmin):
    summary_field = 'outcome'
    summary_choices = [('interested', 'Interested'), ('site_visit_booked', 'Visit booked'), ('callback', 'Call back'),
                       ('not_interested', 'Not interested'), ('wrong_number', 'Wrong number'),
                       ('do_not_call', 'Do not call'), ('needs_human', 'Needs human')]
    summary_tones = {'green': {'interested', 'site_visit_booked'}, 'amber': {'callback'},
                     'red': {'not_interested', 'do_not_call', 'needs_human'}}
    list_display = ('customer', 'call', 'result', 'conversation')
    list_filter = ('status', 'simulated')  # outcome is filtered by the cards above the list
    search_fields = ('lead__name', 'lead__phone', 'summary')
    list_select_related = ('lead',)

    # The detail page is templates/admin/crm/callsession/change_form.html
    def change_view(self, request, object_id, form_url='', extra_context=None):
        obj = self.get_object(request, object_id)
        if obj:
            length = None
            if obj.ended_at:
                minutes, seconds = divmod(int((obj.ended_at - obj.started_at).total_seconds()), 60)
                length = f'{minutes}m {seconds:02d}s'
            extra_context = {
                'result_badge': self.result(obj),
                'facts': [
                    ('Started', f'{timezone.localtime(obj.started_at):%d %b %Y, %I:%M %p}'),
                    ('Length', length or ('In progress' if obj.status == 'live' else 'Not recorded')),
                    ('Language', dict(Lead._meta.get_field('language').choices).get(obj.language, obj.language)),
                    ('Call type', 'Simulated' if obj.simulated else 'Real call'),
                ],
                'lead_url': reverse('admin:crm_lead_change', args=[obj.lead_id]),
                **(extra_context or {}),
            }
        return super().change_view(request, object_id, form_url, extra_context)

    @admin.display(description='Customer', ordering='lead__name')
    def customer(self, obj):
        name = obj.lead.name
        return format_html('<span class="person"><i>{}</i>{}</span>', name[:1].upper(), two_lines(name, obj.lead.phone))

    @admin.display(description='Call', ordering='started_at')
    def call(self, obj):
        length = ''
        if obj.ended_at:
            minutes, seconds = divmod(int((obj.ended_at - obj.started_at).total_seconds()), 60)
            length = f'{minutes}m {seconds:02d}s · '
        language = dict(Lead._meta.get_field('language').choices).get(obj.language, obj.language)
        return format_html('<span class="cell"><b>{}</b><small>{}{}</small><small>{}</small></span>',
                           f'{timezone.localtime(obj.started_at):%d %b, %I:%M %p}', length, language,
                           'Simulated' if obj.simulated else 'Real call')

    @admin.display(description='Result', ordering='outcome')
    def result(self, obj):
        if obj.status == 'live':
            return badge('live', 'Live now')
        tone = next((t for t, values in self.summary_tones.items() if obj.outcome in values), 'grey')
        label = dict(self.summary_choices).get(obj.outcome, obj.outcome or 'No outcome')
        return format_html('<span class="badge badge-{}">{}</span>', tone, label)

    @admin.display(description='Conversation')
    def conversation(self, obj):
        text = obj.summary if len(obj.summary) <= 90 else obj.summary[:90] + '…'
        lines = len(obj.transcript)
        return format_html('<span class="cell talk"><b>{}</b><small>{} line{} in transcript</small></span>',
                           text or 'No summary yet', lines, '' if lines == 1 else 's')


@admin.register(EmailLog)
class EmailLogAdmin(ViewOnly, SummaryTiles, admin.ModelAdmin):
    summary_field = 'status'
    summary_choices = [('sent', 'Sent'), ('draft', 'Draft'), ('failed', 'Failed')]
    list_display = ('customer', 'message', 'status_badge', 'date')  # status is filtered by the cards
    search_fields = ('subject', 'lead__name', 'lead__email')
    list_select_related = ('lead',)

    @admin.display(description='Customer', ordering='lead__name')
    def customer(self, obj):
        name = obj.lead.name
        return format_html('<span class="person"><i>{}</i>{}</span>', name[:1].upper(),
                           two_lines(name, obj.lead.email or 'No email on lead'))

    @admin.display(description='Email', ordering='subject')
    def message(self, obj):
        text = ' '.join(obj.body.split())
        return format_html('<span class="cell mail"><b>{}</b><small>{}</small></span>',
                           obj.subject, text if len(text) <= 80 else text[:80] + '…')

    @admin.display(description='Status', ordering='status')
    def status_badge(self, obj):
        return badge(obj.status, obj.status.title())

    @admin.display(description='Date', ordering='created_at')
    def date(self, obj):
        when = timezone.localtime(obj.created_at)
        return two_lines(f'{when:%d %b %Y}', f'{when:%I:%M %p}')


@admin.register(LoginEvent)
class LoginEventAdmin(ViewOnly, SummaryTiles, admin.ModelAdmin):
    summary_field = 'kind'
    summary_tones = {'green': {'login'}, 'red': {'failed'}, 'amber': {'signup'}, 'blue': {'change'}}
    list_display = ('user', 'event', 'details', 'source', 'when')  # event type is filtered by the cards
    search_fields = ('username', 'detail', 'ip')

    def changelist_view(self, request, extra_context=None):
        today = LoginEvent.objects.filter(at__date=timezone.localdate())
        failed = today.filter(kind='failed').count()
        last = LoginEvent.objects.filter(kind='login').order_by('-at').first()
        money = [
            {'label': 'Sign-ins today', 'value': today.filter(kind='login').count(),
             'hint': f"{today.filter(kind='login').values('username').distinct().count()} different users"},
            {'label': 'Failed sign-ins today', 'value': failed, 'hint': 'see Details for the reason','late': bool(failed)},
            {'label': 'Last sign-in', 'value': last.username if last else '—',
             'hint': f'{timezone.localtime(last.at):%d %b, %I:%M %p}' if last else 'none recorded'},
        ]
        return super().changelist_view(request, {'money': money, **(extra_context or {})})

    @admin.display(description='User', ordering='username')
    def user(self, obj):
        return format_html('<span class="person"><i>{}</i><span class="cell"><b>{}</b></span></span>',
                           obj.username[:1].upper(), obj.username)

    @admin.display(description='Event', ordering='kind')
    def event(self, obj):
        tone = next((t for t, values in self.summary_tones.items() if obj.kind in values), 'grey')
        return format_html('<span class="badge badge-{}">{}</span>', tone, obj.get_kind_display())

    @admin.display(description='Details')
    def details(self, obj):
        return format_html('<span class="cell mail">{}</span>', obj.detail) if obj.detail else None

    @admin.display(description='From', ordering='ip')
    def source(self, obj):
        return two_lines(obj.device or 'Unknown device', obj.ip or 'No IP address')

    @admin.display(description='When', ordering='at')
    def when(self, obj):
        at = timezone.localtime(obj.at)
        return two_lines(f'{at:%d %b %Y}', f'{at:%I:%M %p}')
