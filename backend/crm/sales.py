"""Booking rules: payment plan, double-booking protection, completion and cancellation."""
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from . import appsettings
from .models import DOCUMENTS, Booking, Note, Payment


def make_booking(lead, unit, price, user, booked_on=None):
    """Create a booking and its schedule. Raises ValueError if the unit or lead is already taken."""
    booked_on = booked_on or timezone.localdate()
    with transaction.atomic():
        if lead.bookings.filter(status__in=['active', 'completed']).exists():
            raise ValueError(f'{lead.name} already has a booking.')
        if Booking.objects.filter(unit=unit, status__in=['active', 'completed']).exists():
            raise ValueError(f'{unit.unit_number} is already booked.')
        # A blocked or booked unit is only usable if this same lead holds it.
        if unit.status != 'available' and lead.unit_id != unit.pk:
            raise ValueError(f'{unit.unit_number} is {unit.get_status_display().lower()}.')
        if unit.leads.exclude(pk=lead.pk).filter(stage__in=['booking', 'closed']).exists():
            raise ValueError(f'{unit.unit_number} is linked to another buyer.')
        booking = Booking.objects.create(lead=lead, unit=unit, agreed_price=price, booked_on=booked_on,
                                         documents={d: False for d in DOCUMENTS})
        left = price
        plan = appsettings.get()['payment_plan']
        for i, stage in enumerate(plan):
            amount = left if i == len(plan) - 1 else (price * Decimal(str(stage['percent'])) / 100).quantize(Decimal('1'))
            left -= amount
            Payment.objects.create(booking=booking, label=stage['label'], amount=amount,
                                   due_date=booked_on + timedelta(days=stage['days']))
        unit.status = 'booked'
        unit.save(update_fields=['status'])
        lead.unit, lead.project, lead.stage = unit, unit.project, 'booking'
        lead.save(update_fields=['unit', 'project', 'stage'])
        Note.objects.create(lead=lead, kind='note', by=user, text=f'Booking created for {unit}.')
    return booking


def finish_booking(booking, status, unit_status, stage, user):
    with transaction.atomic():
        booking.status = status
        booking.save(update_fields=['status'])
        booking.unit.status = unit_status
        booking.unit.save(update_fields=['status'])
        booking.lead.stage = stage
        if status == 'cancelled':
            booking.lead.unit = None
        booking.lead.save(update_fields=['stage', 'unit'])
        Note.objects.create(lead=booking.lead, by=user, text=f'Booking {status}: {booking.unit}.')
