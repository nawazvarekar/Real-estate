import random
from datetime import date, timedelta

from django.contrib.auth.models import User
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.utils import timezone

from crm.models import Lead, Note, Profile, Project, Unit

PROJECTS = [
    ('Wow Heights', 'Andheri West, Mumbai', 'construction', 'P52100011111', 'Gym, Garden, Clubhouse, Pool', ['A', 'B'], 8),
    ('Wow Greens', 'Powai, Mumbai', 'ready', 'P52100022222', 'Park, Jogging Track, Kids Play Area', ['A'], 6),
    ('Wow Plaza', 'Goregaon East, Mumbai', 'upcoming', 'P52100033333', 'Parking, Lift, Food Court', ['Main'], 4),
]
NAMES = ['Rahul Patil', 'Priya Sharma', 'Amit Deshmukh', 'Sneha Kulkarni', 'Vikram Jadhav', 'Pooja More',
         'Sanjay Pawar', 'Neha Joshi', 'Rohit Shinde', 'Anjali Gaikwad', 'Mahesh Chavan', 'Kavita Nair',
         'Suresh Bhosale', 'Deepak Kale', 'Swati Kamble', 'Nitin Salunkhe', 'Ritu Singh', 'Ajay Thakur',
         'Meena Iyer', 'Prakash Rane', 'Sunita Mane', 'Yogesh Gawade', 'Komal Bansal', 'Imran Shaikh',
         'Farhan Khan', 'Tejas Wagh', 'Shweta Phadke', 'Manoj Tiwari', 'Rekha Naik', 'Girish Apte']
SOURCES = ['Facebook Ads', 'Google Ads', 'Instagram', 'Website Form', 'Walk-in', 'Referral', 'Magicbricks', '99acres']
NOTES = {
    'contacted': ['Spoke briefly, asked to call back in the evening.', 'Picked up, wants details by email.'],
    'interested': ['Looking for 2BHK, budget 1.8-2 Cr. Needs home loan.', 'Interested in shop for investment.'],
    'site_visit': ['Site visit fixed for Saturday 11am.', 'Visited site, liked 3rd floor units.'],
    'negotiation': ['Asked for 3% discount, discussing with manager.', 'Wants free parking included.'],
    'booking': ['Token amount discussed, documents requested.'],
    'closed': ['Booking completed, agreement scheduled.'],
    'lost': ['Bought elsewhere.', 'Not reachable after 3 attempts.'],
}


class Command(BaseCommand):
    help = 'Create demo users, projects with units, and many sample leads (safe to re-run)'

    def handle(self, *a, **kw):
        random.seed(7)
        if not User.objects.filter(username='admin').exists():
            Profile.objects.create(user=User.objects.create_superuser('admin', 'admin@wowinfratech.example', 'admin123'), role='admin')
        marketers = []
        for name in ['marketing1', 'marketing2', 'marketing3']:
            u, new = User.objects.get_or_create(username=name, defaults={'email': f'{name}@wowinfratech.example'})
            if new:
                u.set_password('market123')
                u.save()
                Profile.objects.create(user=u, role='marketing')
            marketers.append(u)
        admin = User.objects.get(username='admin')

        projects = []
        for pname, loc, status, rera, amen, towers, floors in PROJECTS:
            p, _ = Project.objects.get_or_create(name=pname, defaults={
                'location': loc, 'status': status, 'rera_number': rera, 'amenities': amen,
                'possession_date': date.today() + timedelta(days=random.choice([200, 400, 700]))})
            projects.append(p)
            for tower in towers:
                for floor in range(1, floors + 1):
                    kinds = [('1bhk', 450, 6200), ('2bhk', 750, 6500), ('3bhk', 1050, 6800)]
                    if floor == 1:
                        kinds.append(('shop', 300, 12000))
                    for i, (t, area, rate) in enumerate(kinds, 1):
                        Unit.objects.get_or_create(project=p, unit_number=f'{tower}-{floor}0{i}', defaults={
                            'unit_type': t, 'tower': tower, 'floor': floor,
                            'facing': random.choice(['East', 'West', 'North', 'South']),
                            'carpet_area': area, 'builtup_area': round(area * 1.2),
                            'price_per_sqft': rate, 'total_price': area * 1.2 * rate,
                            'other_charges': 'Registration 6%, GST 5%, Parking 3L'})

        stages = [s for s, _ in Lead.STAGES]
        weights = [8, 6, 5, 4, 3, 2, 2, 3]
        created = 0
        for i in range(60):
            phone = f'9{random.randint(100000000, 999999999)}'
            if Lead.objects.filter(phone=phone).exists():
                continue
            name = random.choice(NAMES)
            stage = random.choices(stages, weights)[0]
            project = random.choice(projects)
            unit = None
            if stage in ('booking', 'closed'):
                unit = project.units.filter(status='available').order_by('?').first()
                if unit:
                    unit.status = 'booked' if stage == 'booking' else 'sold'
                    unit.save()
            lead = Lead.objects.create(
                name=name, phone=phone, source=random.choice(SOURCES), project=project, unit=unit, stage=stage,
                email=f"{name.split()[0].lower()}{random.randint(1, 99)}@example.com" if stage != 'new' and random.random() > .4 else '',
                added_by=random.choice(marketers),
                next_followup=timezone.now() + timedelta(days=random.randint(-3, 5)) if stage not in ('new', 'closed', 'lost') else None)
            Lead.objects.filter(pk=lead.pk).update(created_at=timezone.now() - timedelta(days=random.randint(0, 25)))
            for text in NOTES.get(stage, [])[:random.randint(1, 2)]:
                Note.objects.create(lead=lead, kind=random.choice(['call', 'email']), text=text, by=admin)
            created += 1
        call_command('mumbai_demo')
        # a few blocked units
        for u in Unit.objects.filter(status='available').order_by('?')[:6]:
            u.status = 'blocked'
            u.save()
        self.stdout.write(self.style.SUCCESS(
            f'Done. Leads: {Lead.objects.count()} (+{created}), Units: {Unit.objects.count()}, Projects: {Project.objects.count()}.\n'
            'Logins: admin/admin123, marketing1-3/market123'))
