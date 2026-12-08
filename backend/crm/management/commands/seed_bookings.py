"""Demo bookings for leads already at the booking or closed stage. Safe to run again."""
from datetime import timedelta

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.utils import timezone

from crm.models import DOCUMENTS, Lead, Unit
from crm.sales import make_booking


class Command(BaseCommand):
    def handle(self, *args, **options):
        admin = User.objects.filter(username='admin').first()
        today = timezone.localdate()
        made = 0
        for i, lead in enumerate(Lead.objects.filter(stage__in=['booking', 'closed'], bookings=None)):
            closed = lead.stage == 'closed'
            unit = lead.unit or Unit.objects.filter(status='available').order_by('pk').first()
            if not unit:
                break
            try:
                b = make_booking(lead, unit, unit.total_price, admin, today - timedelta(days=45 + 20 * i))
            except ValueError as e:
                self.stdout.write(f'skipped {lead.name}: {e}')
                continue
            for j, p in enumerate(b.payments.all()):
                if closed or j < 1 + i % 2:
                    p.paid_on, p.mode = min(p.due_date, today), 'NEFT/RTGS'
                    p.save()
            b.documents = {d: closed or n < 3 for n, d in enumerate(DOCUMENTS)}
            if closed:
                b.status = 'completed'
                unit.status = 'sold'
                unit.save()
                lead.stage = 'closed'
                lead.save(update_fields=['stage'])
            b.save()
            made += 1
        self.stdout.write(f'{made} demo bookings created')
