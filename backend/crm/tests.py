"""Run with: python manage.py test crm"""
import os
from datetime import datetime
from decimal import Decimal
from unittest import mock

from django.contrib.auth.models import User
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase
from django.utils import timezone

from . import ai, appsettings
from .compliance import can_call
from .models import DOCUMENTS, Booking, CallSession, EmailLog, Lead, LoginEvent, Profile, Project, SalesRequest, Unit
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


@mock.patch.dict(os.environ, {'ANTHROPIC_API_KEY': ''})  # use the built-in script; never call the paid API
class AICallTests(Base):
    def call(self, text):
        lead = self.lead(language='en')
        call = ai.start_call(lead)
        ai.lead_says(call, text)
        lead.refresh_from_db()
        return lead, call

    def test_opening_line_says_it_is_an_ai(self):
        call = ai.start_call(self.lead(language='en'))
        self.assertIn('automated AI assistant', call.transcript[0]['text'])

    def test_do_not_call_request_is_honoured(self):
        lead, call = self.call("please don't call me")
        self.assertTrue(lead.do_not_call)
        self.assertEqual((lead.stage, call.status), ('lost', 'ended'))

    def test_discount_request_goes_to_a_human(self):
        lead, call = self.call('can I get a discount')
        self.assertTrue(lead.needs_human)
        self.assertEqual(call.outcome, 'needs_human')

    def test_email_given_on_call_is_saved(self):
        lead, _ = self.call('it is buyer@example.com')
        self.assertEqual(lead.email, 'buyer@example.com')

    def test_admin_cannot_start_a_call_to_do_not_call_lead(self):
        lead = self.lead(do_not_call=True)
        self.client.force_login(self.admin)
        self.assertEqual(self.post(f'/api/leads/{lead.pk}/call').status_code, 400)
        self.assertFalse(CallSession.objects.exists())


class EmailTests(Base):
    def test_admin_sends_an_email_and_it_is_logged(self):
        lead = self.lead(email='buyer@example.com')
        self.client.force_login(self.admin)
        response = self.post(f'/api/leads/{lead.pk}/email', {'subject': 'Hello', 'body': 'Details'})
        self.assertEqual(response.json()['status'], 'sent')
        self.assertEqual(mail.outbox[0].to, ['buyer@example.com'])
        self.assertEqual(EmailLog.objects.count(), 1)

    def test_lead_without_email_is_refused(self):
        self.client.force_login(self.admin)
        response = self.post(f'/api/leads/{self.lead().pk}/email', {'subject': 'Hello', 'body': 'Details'})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(len(mail.outbox), 0)


class UploadTests(Base):
    def test_csv_counts_added_duplicate_and_bad_rows(self):
        self.client.force_login(self.marketer)
        rows = b'Name,Phone\nOne,9876543210\nAgain,+91 98765 43210\nBroken,123\n'
        response = self.client.post('/api/leads/upload', {'file': SimpleUploadedFile('leads.csv', rows)})
        self.assertEqual(response.json(), {'added': 1, 'dupes': 1, 'bad': 1})


class SecurityTests(Base):
    def test_post_without_csrf_token_is_blocked(self):
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.marketer)
        response = client.post('/api/leads', {'name': 'X', 'phone': '9876543210'}, content_type='application/json')
        self.assertEqual(response.status_code, 403)

    def test_disabled_user_is_signed_out_at_once(self):
        victim = Client()
        victim.force_login(self.marketer)
        self.client.force_login(self.admin)
        self.assertEqual(self.post('/api/users', {'action': 'disable', 'user': self.marketer.pk}).status_code, 200)
        self.assertEqual(victim.get('/api/dashboard').status_code, 401)

    def test_admin_cannot_disable_own_account(self):
        self.client.force_login(self.admin)
        self.assertEqual(self.post('/api/users', {'action': 'disable', 'user': self.admin.pk}).status_code, 400)

    def test_password_change_needs_the_old_password(self):
        self.client.force_login(self.marketer)
        new = 'Another-pass-9317'
        response = self.post('/api/password-change',
                             {'old_password': 'wrong', 'new_password1': new, 'new_password2': new})
        self.assertEqual(response.status_code, 400)
        self.marketer.refresh_from_db()
        self.assertTrue(self.marketer.check_password(PASSWORD))

    def test_password_reset_does_not_reveal_which_emails_exist(self):
        known = self.post('/api/password-reset', {'email': 'asha@example.com'})
        unknown = self.post('/api/password-reset', {'email': 'nobody@example.com'})
        self.assertEqual(known.json(), unknown.json())
        self.assertEqual(len(mail.outbox), 1)
