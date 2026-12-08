"""Set the demo projects up as Mumbai properties with 1/2/3 BHK, duplex, shop and office units.

Sample figures only. Safe to run again. Do not run once real inventory has been loaded.
"""
from datetime import date, timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from crm.models import Booking, Note, Project, Unit

# carpet area in sqft per unit type
AREAS = {'1bhk': 420, '2bhk': 650, '3bhk': 950, 'duplex': 1600, 'shop': 280, 'office': 520}

PROJECTS = {
    'Wow Heights': {
        'location': 'Andheri West, Mumbai', 'status': 'construction', 'rera': 'SAMPLE-RERA-001', 'possession': 700,
        'rates': {'1bhk': 31000, '2bhk': 32000, '3bhk': 33000, 'duplex': 36000, 'shop': 48000},
        'amenities': 'Rooftop swimming pool, Gymnasium, Clubhouse, Landscaped garden, Children play area, '
                     'Stack car parking, 24x7 security, Power backup',
        'highlights': ['Two towers of 1, 2 and 3 BHK homes with duplex residences on top',
                       'Close to metro, Western Express Highway and Andheri station',
                       'Schools, hospitals and shopping within a short drive'],
        'duplex': 2,
    },
    'Wow Greens': {
        'location': 'Powai, Mumbai', 'status': 'ready', 'rera': 'SAMPLE-RERA-002', 'possession': 0,
        'rates': {'1bhk': 28000, '2bhk': 29000, '3bhk': 30000, 'duplex': 33000, 'shop': 40000},
        'amenities': 'Central park, Jogging track, Kids play area, Gymnasium, Indoor games, Senior citizen corner, 24x7 security',
        'highlights': ['Ready to move homes with green open spaces',
                       'Near Powai Lake and the Hiranandani business district',
                       'Connected by JVLR to both Eastern and Western suburbs'],
        'duplex': 2,
    },
    'Wow Plaza': {
        'location': 'Goregaon East, Mumbai', 'status': 'upcoming', 'rera': 'SAMPLE-RERA-003', 'possession': 1100,
        'rates': {'1bhk': 25000, '2bhk': 26000, '3bhk': 27000, 'duplex': 30000, 'shop': 42000, 'office': 28000},
        'amenities': 'High speed lifts, Visitor parking, Food court, Business lounge, CCTV security, Power backup',
        'highlights': ['Mixed use address with shops, offices and homes',
                       'Close to the Western Express Highway and metro',
                       'Near Goregaon business parks and malls'],
        'duplex': 2, 'offices': 4,
    },
}
# Extra sample projects. towers: how many towers, floors: flat floors per tower, kinds: flat types on each floor
EXTRA = {
    'Wow Sea View': {
        'location': 'Worli, Mumbai', 'status': 'construction', 'rera': 'SAMPLE-RERA-004', 'possession': 900,
        'towers': ['A', 'B'], 'floors': 6, 'kinds': ['2bhk', '3bhk'], 'duplex': 2, 'shops': 2,
        'rates': {'2bhk': 58000, '3bhk': 62000, 'duplex': 72000, 'shop': 85000},
        'amenities': 'Infinity swimming pool, Sky lounge, Gymnasium, Spa and sauna, Mini theatre, Clubhouse, '
                     'Valet parking, 24x7 security',
        'highlights': ['Premium sea facing residences and duplexes', 'Close to the Bandra Worli Sea Link',
                       'Minutes from Lower Parel business district'],
    },
    'Wow Enclave': {
        'location': 'Borivali West, Mumbai', 'status': 'ready', 'rera': 'SAMPLE-RERA-005', 'possession': 0,
        'towers': ['A', 'B'], 'floors': 6, 'kinds': ['1bhk', '2bhk', '3bhk'], 'duplex': 2, 'shops': 2,
        'rates': {'1bhk': 22000, '2bhk': 23000, '3bhk': 24000, 'duplex': 27000, 'shop': 35000},
        'amenities': 'Swimming pool, Landscaped garden, Children play area, Jogging track, Temple, Gymnasium, '
                     'Car parking, 24x7 security',
        'highlights': ['Ready to move family homes', 'Near Borivali station and metro', 'Close to Sanjay Gandhi National Park'],
    },
    'Wow Residency': {
        'location': 'Chembur, Mumbai', 'status': 'construction', 'rera': 'SAMPLE-RERA-006', 'possession': 600,
        'towers': ['A'], 'floors': 7, 'kinds': ['1bhk', '2bhk', '3bhk'], 'duplex': 2, 'shops': 3,
        'rates': {'1bhk': 25000, '2bhk': 26500, '3bhk': 28000, 'duplex': 31000, 'shop': 40000},
        'amenities': 'Gymnasium, Yoga deck, Children play area, Library, Indoor games, Rooftop garden, '
                     'Car parking, Power backup',
        'highlights': ['Well connected to Eastern Express Highway', 'Short drive to BKC', 'Established schools and markets nearby'],
    },
    'Wow Meadows': {
        'location': 'Mulund West, Mumbai', 'status': 'upcoming', 'rera': 'SAMPLE-RERA-007', 'possession': 1300,
        'towers': ['A', 'B', 'C'], 'floors': 5, 'kinds': ['1bhk', '2bhk', '3bhk'], 'duplex': 1, 'shops': 1,
        'rates': {'1bhk': 21000, '2bhk': 22000, '3bhk': 23500, 'duplex': 26000, 'shop': 32000},
        'amenities': 'Central park, Cycling track, Amphitheatre, Swimming pool, Multipurpose sports court, '
                     'Senior citizen corner, EV charging, 24x7 security',
        'highlights': ['Low rise living with large green spaces', 'Near the Yeoor hills side of the city',
                       'Easy access to Mulund station and LBS Road'],
    },
    'Wow Business Park': {
        'location': 'Bandra Kurla Complex, Mumbai', 'status': 'construction', 'rera': 'SAMPLE-RERA-008', 'possession': 500,
        'towers': ['A'], 'floors': 6, 'kinds': ['office', 'office', 'office'], 'duplex': 0, 'shops': 4,
        'rates': {'office': 45000, 'shop': 60000},
        'amenities': 'Business lounge, Conference rooms, Food court, High speed lifts, EV charging, '
                     'Visitor parking, CCTV security, Power backup',
        'highlights': ['Grade A offices and street facing shops', 'In the BKC business district', 'Close to metro and highways'],
    },
}
NOTE_CHANGES = {'Looking for 2BHK, budget 70-80L. Needs home loan.': 'Looking for 2BHK, budget 1.8-2 Cr. Needs home loan.'}


class Command(BaseCommand):
    help = 'Turn the demo inventory into Mumbai sample data'

    @transaction.atomic
    def handle(self, *args, **options):
        for name, info in {**PROJECTS, **EXTRA}.items():
            project = Project.objects.filter(name=name).first()
            if not project:
                if name not in EXTRA:
                    continue
                project = Project.objects.create(name=name)
            project.location, project.status, project.rera_number = info['location'], info['status'], info['rera']
            project.amenities = info['amenities']
            project.highlights = '\n'.join(info['highlights'])
            project.possession_date = date.today() + timedelta(days=info['possession']) if info['possession'] else None
            project.save()
            if name in EXTRA and not project.units.exists():
                self._build(project, info)
            elif name not in EXTRA:
                self._add_units(project, info)
            for unit in project.units.all():
                self._price(unit, info, project.status)

        for booking in Booking.objects.select_related('unit').exclude(status='cancelled'):
            self._reprice_booking(booking)
        for old, new in NOTE_CHANGES.items():
            Note.objects.filter(text=old).update(text=new)
        self.stdout.write(f'Mumbai sample data ready: {Project.objects.count()} projects, {Unit.objects.count()} units.')

    def _add_units(self, project, info):
        """Duplex homes on a new top floor of each tower, and offices where the project has them."""
        towers = sorted(set(project.units.values_list('tower', flat=True)))
        for tower in towers:
            flats = project.units.filter(tower=tower).exclude(unit_type__in=['duplex', 'office'])
            top = max(flats.values_list('floor', flat=True), default=0) + 1
            if not project.units.filter(tower=tower, unit_type='duplex').exists():
                for i in range(1, info['duplex'] + 1):
                    Unit.objects.create(project=project, tower=tower, floor=top, unit_number=f'{tower}-{top}0{i}',
                                        unit_type='duplex', facing='West' if i % 2 else 'East')
        if info.get('offices') and not project.units.filter(unit_type='office').exists():
            tower = towers[0]
            floor = max(project.units.values_list('floor', flat=True)) + 1
            for i in range(1, info['offices'] + 1):
                Unit.objects.create(project=project, tower=tower, floor=floor, unit_number=f'{tower}-{floor}0{i}',
                                    unit_type='office', facing='North')

    def _build(self, project, info):
        """Create the towers of a new sample project, with a few units already sold or on hold."""
        made = []
        for tower in info['towers']:
            plan = [(floor, info['kinds']) for floor in range(1, info['floors'] + 1)]
            if info['duplex']:
                plan.append((info['floors'] + 1, ['duplex'] * info['duplex']))
            for floor, kinds in plan:
                if floor == 1:
                    kinds = kinds + ['shop'] * info['shops']
                for i, kind in enumerate(kinds, 1):
                    made.append(Unit(project=project, tower=tower, floor=floor, unit_number=f'{tower}-{floor}{i:02d}',
                                     unit_type=kind, facing=['East', 'West', 'North', 'South'][i % 4]))
        share = {'ready': 3, 'construction': 5, 'upcoming': 11}[info['status']]  # every nth unit sold
        for n, unit in enumerate(made):
            unit.status = 'sold' if n % share == share - 1 else 'blocked' if n % 13 == 6 else 'available'
        Unit.objects.bulk_create(made)

    def _price(self, unit, info, status):
        area = AREAS[unit.unit_type]
        rate = info['rates'][unit.unit_type]
        unit.carpet_area = area
        unit.builtup_area = round(area * 1.2)
        unit.price_per_sqft = rate
        unit.total_price = area * rate  # priced on carpet area
        gst = '' if status == 'ready' else 'GST extra. '
        unit.other_charges = f'{gst}Stamp duty and registration extra. Parking as applicable.'
        unit.save()

    def _reprice_booking(self, booking):
        """Scale a booking and its instalments to the unit's new price, keeping each stage's share."""
        price, old = Decimal(booking.unit.total_price), Decimal(booking.agreed_price)
        if not old or price == old:
            return
        booking.agreed_price = price
        booking.save(update_fields=['agreed_price'])
        left = price
        payments = list(booking.payments.all())
        for i, p in enumerate(payments):
            p.amount = left if i == len(payments) - 1 else (p.amount * price / old).quantize(Decimal('1'))
            left -= p.amount
            p.save(update_fields=['amount'])
