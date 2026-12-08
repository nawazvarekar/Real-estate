"""Run with: python manage.py test crm"""
from datetime import datetime
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone

from . import appsettings
from .compliance import can_call
from .models import DOCUMENTS, Booking, Lead, LoginEvent, Profile, Project, SalesRequest, Unit
from .sales import make_booking
from .services import clean_phone

PASSWORD = 'Test-pass-4821'


class Base(TestCase):
    """One admin, two marketing users, one project with two free units."""

    @classmethod
    def setUpTestData(cls):
        cls.admin = cls.make_user('boss', 'admin')
        cls.marketer = cls.make_user('asha', 'marketing')
        cls.other = cls.make_user('ravi', 'marketing')
        cls.project = Project.objects.create(name='Test Heights')
        cls.unit = Unit.objects.create(project=cls.project, unit_number='A-101', unit_type='2bhk', total_price=5_000_000)
        cls.unit2 = Unit.objects.create(project=cls.project, unit_number='A-102', unit_type='2bhk', total_price=6_000_000)

    @staticmethod
    def make_user(name, role):
        user = User.objects.create_user(name, f'{name}@example.com', PASSWORD)
        Profile.objects.create(user=user, role=role)
        return user

    def lead(self, phone='9876543210', owner=None, **extra):
        return Lead.objects.create(name='Client', phone=phone, added_by=owner or self.marketer, **extra)

    def post(self, url, data=None):
        return self.client.post(url, data or {}, content_type='application/json')


class LoginTests(Base):
    def login(self, **changes):
        return self.post('/api/login', {'username': 'asha', 'password': PASSWORD, 'accept_terms': True, **changes})

    def test_good_login(self):
        response = self.login()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['user']['role'], 'marketing')

    def test_wrong_password_is_rejected_and_recorded(self):
        self.assertEqual(self.login(password='nope').status_code, 400)
        self.assertTrue(LoginEvent.objects.filter(kind='failed', username='asha').exists())

    def test_terms_must_be_accepted(self):
        self.assertEqual(self.login(accept_terms=False).status_code, 400)

    def test_signup_waits_for_approval(self):
        response = self.post('/api/signup', {'full_name': 'New Person', 'username': 'newbie', 'email': 'n@example.com',
                                             'password': PASSWORD, 'confirm_password': PASSWORD})
        self.assertEqual(response.status_code, 200)
        self.assertFalse(User.objects.get(username='newbie').is_active)


class AccessTests(Base):
    def test_anonymous_gets_401(self):
        for url in ('/api/dashboard', '/api/leads', '/api/bookings', '/api/users'):
            self.assertEqual(self.client.get(url).status_code, 401, url)

    def test_marketing_cannot_open_admin_pages(self):
        self.client.force_login(self.marketer)
        for url in ('/api/users', '/api/bookings', '/api/settings', '/api/leads/export'):
            self.assertEqual(self.client.get(url).status_code, 403, url)

    def test_marketing_sees_only_own_leads(self):
        mine = self.lead()
        theirs = self.lead(phone='9876500000', owner=self.other)
        self.client.force_login(self.marketer)
        self.assertEqual([row['id'] for row in self.client.get('/api/leads').json()['leads']], [mine.pk])
        self.assertEqual(self.client.get(f'/api/leads/{theirs.pk}').status_code, 404)


class LeadTests(Base):
    def test_clean_phone(self):
        self.assertEqual(clean_phone('+91 98765-43210'), '9876543210')
        self.assertEqual(clean_phone('12345'), '')

    def test_same_phone_cannot_be_added_twice(self):
        self.client.force_login(self.marketer)
        self.assertEqual(self.post('/api/leads', {'name': 'One', 'phone': '9876543210'}).status_code, 200)
        self.assertEqual(self.post('/api/leads', {'name': 'Two', 'phone': '+91 9876543210'}).status_code, 400)
        self.assertEqual(Lead.objects.count(), 1)

    def test_export_neutralises_spreadsheet_formulas(self):
        self.lead(source='=1+1')
        self.client.force_login(self.admin)
        self.assertIn("'=1+1", self.client.get('/api/leads/export').content.decode())


class BookingTests(Base):
    def test_payment_plan_adds_up_to_price(self):
        booking = make_booking(self.lead(), self.unit, Decimal('4999999'), self.admin)
        self.assertEqual(sum(p.amount for p in booking.payments.all()), Decimal('4999999'))
        self.unit.refresh_from_db()
        self.assertEqual(self.unit.status, 'booked')

    def test_unit_cannot_be_booked_twice(self):
        make_booking(self.lead(), self.unit, Decimal('5000000'), self.admin)
        with self.assertRaises(ValueError):
            make_booking(self.lead(phone='9876500000'), self.unit, Decimal('5000000'), self.admin)
        self.assertEqual(Booking.objects.count(), 1)

    def test_cannot_complete_while_money_or_documents_are_missing(self):
        booking = make_booking(self.lead(), self.unit, Decimal('5000000'), self.admin)
        self.client.force_login(self.admin)
        self.assertEqual(self.post(f'/api/bookings/{booking.pk}', {'action': 'complete'}).status_code, 400)

    def test_full_sale(self):
        booking = make_booking(self.lead(), self.unit, Decimal('5000000'), self.admin)
        self.client.force_login(self.admin)
        url = f'/api/bookings/{booking.pk}'
        for payment in booking.payments.all():
            self.post(url, {'action': 'pay', 'payment': payment.pk})
        self.post(url, {'action': 'documents', 'documents': DOCUMENTS})
        self.assertEqual(self.post(url, {'action': 'complete'}).json()['status'], 'completed')
        self.unit.refresh_from_db()
        self.assertEqual(self.unit.status, 'sold')

    def test_cancel_frees_the_unit(self):
        booking = make_booking(self.lead(), self.unit, Decimal('5000000'), self.admin)
        self.client.force_login(self.admin)
        self.post(f'/api/bookings/{booking.pk}', {'action': 'cancel'})
        self.unit.refresh_from_db()
        self.assertEqual(self.unit.status, 'available')


class SalesRequestTests(Base):
    def test_marketing_asks_and_admin_accepts_once(self):
        lead = self.lead()
        self.client.force_login(self.marketer)
        self.assertEqual(self.post(f'/api/leads/{lead.pk}/sales-request', {'unit': self.unit.pk}).status_code, 200)
        item = SalesRequest.objects.get()
        self.client.force_login(self.admin)
        decision = {'id': item.pk, 'action': 'accept'}
        self.assertEqual(self.post('/api/sales-requests', decision).status_code, 200)
        self.assertEqual(self.post('/api/sales-requests', decision).status_code, 400)
        self.assertEqual(Booking.objects.count(), 1)


class SettingsTests(Base):
    def test_payment_plan_must_total_100(self):
        with self.assertRaises(ValueError):
            appsettings.save({'payment_plan': [{'label': 'Only', 'percent': 90, 'days': 0}]})

    def test_unknown_setting_is_rejected(self):
        with self.assertRaises(ValueError):
            appsettings.save({'hack': 1})


class CallRuleTests(Base):
    def at(self, hour):
        return timezone.make_aware(datetime(2026, 1, 15, hour, 0))

    def test_calls_only_inside_calling_hours(self):
        lead = self.lead()
        self.assertTrue(can_call(lead, now=self.at(11))[0])
        self.assertFalse(can_call(lead, now=self.at(22))[0])

    def test_do_not_call_is_respected(self):
        self.assertFalse(can_call(self.lead(do_not_call=True), now=self.at(11))[0])
