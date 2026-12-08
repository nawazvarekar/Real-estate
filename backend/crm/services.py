"""Forms and shared rules used by the API."""
import re

from django import forms
from django.contrib.auth import password_validation
from django.contrib.auth.models import User

from .models import Lead, Note


def is_admin(user):
    if user.is_superuser:
        return True
    p = getattr(user, 'profile', None)
    return bool(p and p.role == 'admin')


def clean_phone(raw):
    digits = re.sub(r'\D', '', raw or '')
    return digits[-10:] if len(digits) >= 10 else ''


def visible_leads(user):
    """Marketing sees only the leads they added; admin sees all."""
    qs = Lead.objects.select_related('project', 'added_by', 'unit__project')
    return qs if is_admin(user) else qs.filter(added_by=user)


class LeadForm(forms.ModelForm):
    class Meta:
        model = Lead
        fields = ['name', 'phone', 'email', 'source', 'project']

    def clean_phone(self):
        phone = clean_phone(self.cleaned_data['phone'])
        if not phone:
            raise forms.ValidationError('Enter a valid 10-digit mobile number.')
        existing = Lead.objects.filter(phone=phone).select_related('added_by').first()
        if existing:
            raise forms.ValidationError(
                f'Already added by {existing.added_by.get_username()} on {existing.created_at:%d %b %Y}.')
        return phone


class AdminLeadForm(forms.ModelForm):
    class Meta:
        model = Lead
        fields = ['stage', 'email', 'language', 'project', 'unit', 'next_followup', 'do_not_call', 'ai_paused', 'needs_human']

    def clean(self):
        data = super().clean()
        unit = data.get('unit')
        live = self.instance.bookings.filter(status__in=['active', 'completed']).first()
        if live and (unit != live.unit or data.get('stage') != ('booking' if live.status == 'active' else 'closed')):
            raise forms.ValidationError('This lead has a booking. Change the stage or unit from the booking page.')
        if unit and unit.bookings.exclude(lead=self.instance).filter(status__in=['active', 'completed']).exists():
            self.add_error('unit', 'This unit is already booked.')
        elif unit and data.get('stage') in ('booking', 'closed'):
            clash = unit.leads.exclude(pk=self.instance.pk).filter(stage__in=['booking', 'closed']).first()
            if clash:
                self.add_error('unit', f'Unit already linked to {clash.name}.')
        return data


class NoteForm(forms.ModelForm):
    class Meta:
        model = Note
        fields = ['kind', 'text']


class SignupForm(forms.Form):
    full_name = forms.CharField(max_length=100)
    username = forms.CharField(max_length=30)
    email = forms.EmailField()
    password = forms.CharField()
    confirm_password = forms.CharField()

    def clean_username(self):
        u = self.cleaned_data['username'].strip()
        if User.objects.filter(username__iexact=u).exists():
            raise forms.ValidationError('This username is taken.')
        return u

    def clean_email(self):
        e = self.cleaned_data['email'].strip().lower()
        if User.objects.filter(email__iexact=e).exists():
            raise forms.ValidationError('An account with this email already exists.')
        return e

    def clean(self):
        d = super().clean()
        if d.get('password') and d.get('password') != d.get('confirm_password'):
            self.add_error('confirm_password', 'Passwords do not match.')
        elif d.get('password'):
            try:
                password_validation.validate_password(d['password'])
            except forms.ValidationError as e:
                self.add_error('password', e)
        return d
