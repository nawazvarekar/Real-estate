from django.conf import settings
from django.db import models


class Profile(models.Model):
    MARKETING = 'marketing'
    ADMIN = 'admin'
    ROLES = [(MARKETING, 'Marketing'), (ADMIN, 'Admin (Closing)')]
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='profile')
    role = models.CharField(max_length=20, choices=ROLES, default=MARKETING)

    def __str__(self):
        return f'{self.user.username} ({self.role})'


class Project(models.Model):
    STATUSES = [('upcoming', 'Upcoming'), ('construction', 'Under construction'), ('ready', 'Ready to move')]
    name = models.CharField(max_length=150)
    location = models.CharField(max_length=200, blank=True)
    map_link = models.URLField(blank=True)
    rera_number = models.CharField(max_length=60, blank=True)
    possession_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUSES, default='construction')
    amenities = models.TextField(blank=True)
    highlights = models.TextField(blank=True, help_text='One point per line, shown in the brochure.')
    brochure_link = models.URLField(blank=True)

    def __str__(self):
        return self.name

    @property
    def total_units(self):
        return self.units.count()

    @property
    def sold_pct(self):
        t = self.total_units
        return round(self.units.filter(status__in=['booked', 'sold']).count() * 100 / t) if t else 0

    @property
    def price_from(self):
        u = self.units.filter(total_price__gt=0).order_by('total_price').first()
        return u.total_price if u else None

    @property
    def price_from_label(self):
        p = self.price_from
        if p is None:
            return '-'
        p = float(p)
        return f'₹{p / 1e7:.2f} Cr' if p >= 1e7 else f'₹{p / 1e5:.1f} L'

    @property
    def summary(self):
        return [(label, k, self.units.filter(status=k).count()) for k, label in Unit.STATUSES]


class Unit(models.Model):
    TYPES = [('1bhk', '1 BHK'), ('2bhk', '2 BHK'), ('3bhk', '3 BHK'), ('duplex', 'Duplex'), ('shop', 'Shop'), ('office', 'Office')]
    STATUSES = [('available', 'Available'), ('blocked', 'Blocked'), ('booked', 'Booked'), ('sold', 'Sold')]
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='units')
    unit_number = models.CharField(max_length=30)
    unit_type = models.CharField(max_length=10, choices=TYPES)
    tower = models.CharField(max_length=30, blank=True)
    floor = models.IntegerField(default=0)
    facing = models.CharField(max_length=30, blank=True)
    carpet_area = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    builtup_area = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    price_per_sqft = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    total_price = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    other_charges = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=10, choices=STATUSES, default='available')

    class Meta:
        unique_together = ('project', 'unit_number')
        ordering = ['project', 'tower', 'floor', 'unit_number']

    def __str__(self):
        return f'{self.project.name} - {self.unit_number}'


class Lead(models.Model):
    STAGES = [('new', 'New'), ('contacted', 'Contacted'), ('interested', 'Interested'),
              ('site_visit', 'Site Visit'), ('negotiation', 'Negotiation'), ('booking', 'Booking'),
              ('closed', 'Closed (Won)'), ('lost', 'Lost')]
    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=20, unique=True)
    email = models.EmailField(blank=True)
    source = models.CharField(max_length=80, blank=True)
    project = models.ForeignKey(Project, null=True, blank=True, on_delete=models.SET_NULL, related_name='leads')
    unit = models.ForeignKey(Unit, null=True, blank=True, on_delete=models.SET_NULL, related_name='leads')
    stage = models.CharField(max_length=20, choices=STAGES, default='new')
    do_not_call = models.BooleanField(default=False)
    language = models.CharField(max_length=2, choices=[('hi', 'Hindi'), ('mr', 'Marathi'), ('en', 'English')], default='hi')
    call_attempts = models.PositiveSmallIntegerField(default=0)
    ai_paused = models.BooleanField(default=False)
    needs_human = models.BooleanField(default=False)
    human_reason = models.CharField(max_length=200, blank=True)
    site_visit_at = models.DateTimeField(null=True, blank=True)
    next_followup = models.DateTimeField(null=True, blank=True)
    added_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='leads_added')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.name} ({self.phone})'


DOCUMENTS = ['PAN card', 'Aadhaar card', 'Photograph', 'Address proof', 'Booking form', 'Signed agreement']


class Booking(models.Model):
    STATUSES = [('active', 'Active'), ('completed', 'Sale completed'), ('cancelled', 'Cancelled')]
    lead = models.ForeignKey(Lead, on_delete=models.PROTECT, related_name='bookings')
    unit = models.ForeignKey(Unit, on_delete=models.PROTECT, related_name='bookings')
    agreed_price = models.DecimalField(max_digits=14, decimal_places=2)
    booked_on = models.DateField()
    status = models.CharField(max_length=10, choices=STATUSES, default='active')
    documents = models.JSONField(default=dict)

    class Meta:
        ordering = ['-booked_on', '-pk']
        constraints = [models.UniqueConstraint(fields=['unit'], condition=~models.Q(status='cancelled'),
                                               name='one_live_booking_per_unit')]

    def __str__(self):
        return f'{self.unit} for {self.lead.name}'

    @property
    def paid(self):
        return sum(p.amount for p in self.payments.all() if p.paid_on)

    @property
    def balance(self):
        return self.agreed_price - self.paid

    @property
    def paid_pct(self):
        return round(self.paid * 100 / self.agreed_price) if self.agreed_price else 0

    @property
    def docs_missing(self):
        return sum(1 for d in DOCUMENTS if not self.documents.get(d))


class Payment(models.Model):
    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name='payments')
    label = models.CharField(max_length=60)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    due_date = models.DateField()
    paid_on = models.DateField(null=True, blank=True)
    mode = models.CharField(max_length=20, blank=True)
    reference = models.CharField(max_length=60, blank=True)

    class Meta:
        ordering = ['due_date', 'pk']


class Note(models.Model):
    KINDS = [('call', 'Call'), ('email', 'Email'), ('note', 'Note')]
    lead = models.ForeignKey(Lead, on_delete=models.CASCADE, related_name='notes')
    kind = models.CharField(max_length=10, choices=KINDS, default='note')
    text = models.TextField()
    by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']


class CallSession(models.Model):
    """One AI call (real or simulated) with a lead."""
    lead = models.ForeignKey(Lead, on_delete=models.CASCADE, related_name='calls')
    simulated = models.BooleanField(default=True)
    language = models.CharField(max_length=2, default='hi')
    status = models.CharField(max_length=10, default='live')  # live / ended
    outcome = models.CharField(max_length=30, blank=True)
    summary = models.TextField(blank=True)
    transcript = models.JSONField(default=list)  # [{"who": "ai"|"lead", "text": "..."}]
    started_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-started_at']

    def __str__(self):
        return f'Call with {self.lead.name}'


class EmailLog(models.Model):
    lead = models.ForeignKey(Lead, on_delete=models.CASCADE, related_name='emails')
    subject = models.CharField(max_length=200)
    body = models.TextField()
    status = models.CharField(max_length=10, default='sent')  # sent / failed / draft
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']


class LoginEvent(models.Model):
    """Sign-in history and account changes, shown in the Admin Panel. Passwords are never stored here."""
    KINDS = [('login', 'Signed in'), ('logout', 'Signed out'), ('failed', 'Failed sign-in'),
             ('signup', 'Requested account'), ('change', 'Account change')]
    kind = models.CharField(max_length=10, choices=KINDS)
    username = models.CharField(max_length=150)
    detail = models.CharField(max_length=200, blank=True)
    ip = models.CharField(max_length=45, blank=True)
    device = models.CharField(max_length=80, blank=True)
    at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-at', '-pk']

    def __str__(self):
        return f'{self.get_kind_display()}: {self.username}'


class SalesRequest(models.Model):
    """Marketing asks to book a unit for a lead; an admin accepts or rejects it."""
    STATUSES = [('pending', 'Waiting'), ('accepted', 'Accepted'), ('rejected', 'Rejected')]
    lead = models.ForeignKey(Lead, on_delete=models.CASCADE, related_name='sales_requests')
    unit = models.ForeignKey(Unit, on_delete=models.CASCADE, related_name='sales_requests')
    price = models.DecimalField(max_digits=14, decimal_places=2)
    note = models.CharField(max_length=300, blank=True)
    status = models.CharField(max_length=10, choices=STATUSES, default='pending')
    reason = models.CharField(max_length=200, blank=True)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='sales_requests')
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    booking = models.ForeignKey(Booking, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-pk']
        constraints = [models.UniqueConstraint(fields=['lead'], condition=models.Q(status='pending'),
                                               name='one_pending_sales_request_per_lead')]

class AppSettings(models.Model):
    """One row holding what an admin changed on the Settings page. See appsettings.py."""
    data = models.JSONField(default=dict)
