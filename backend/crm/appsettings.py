"""Business settings an admin can change from the Settings page. Defaults live here."""
import copy

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email

DEFAULT_PLAN = [
    {'label': 'Booking token', 'percent': 10, 'days': 0}, {'label': 'Agreement', 'percent': 20, 'days': 30},
    {'label': 'Plinth', 'percent': 15, 'days': 90}, {'label': 'Slab work', 'percent': 30, 'days': 210},
    {'label': 'Finishing', 'percent': 15, 'days': 330}, {'label': 'Possession', 'percent': 10, 'days': 450},
]

DEFAULTS = {
    'company_name': settings.COMPANY_NAME, 'company_address': '', 'company_phone': '', 'company_email': '', 'company_website': '',
    'call_start_hour': 9, 'call_end_hour': 20, 'max_attempts': 3,
    'payment_plan': DEFAULT_PLAN,
    'gst_residential': 5, 'gst_commercial': 12, 'stamp_duty': 6, 'registration_fee': 30000,
    'loan_rate': 8.5, 'loan_down': 20, 'loan_years': 20,
    'signup_open': True,
}

# key: (smallest, largest, whole number only, label)
NUMBERS = {
    'call_start_hour': (9, 21, True, 'Calling start hour'), 'call_end_hour': (9, 21, True, 'Calling end hour'),
    'max_attempts': (1, 5, True, 'Call attempts'),
    'gst_residential': (0, 30, False, 'GST on homes'), 'gst_commercial': (0, 30, False, 'GST on shops and offices'),
    'stamp_duty': (0, 30, False, 'Stamp duty'), 'registration_fee': (0, 10_000_000, True, 'Registration fee'),
    'loan_rate': (0, 30, False, 'Loan interest rate'), 'loan_down': (0, 100, False, 'Down payment'),
    'loan_years': (1, 40, True, 'Loan years'),
}
TEXT = {'company_name': 60, 'company_address': 200, 'company_phone': 30, 'company_email': 100, 'company_website': 100}


def get():
    """Current settings: saved values on top of the defaults."""
    from .models import AppSettings
    row = AppSettings.objects.filter(pk=1).first()
    return {**copy.deepcopy(DEFAULTS), **(row.data if row else {})}


def company_name():
    return get()['company_name']


def _number(value, low, high, whole, label):
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f'{label}: enter a number.')
    if not low <= number <= high:  # also rejects "nan" and "inf"
        raise ValueError(f'{label}: must be between {low:g} and {high:g}.')
    if number != int(number):
        if whole:
            raise ValueError(f'{label}: must be a whole number.')
        return number
    return int(number)


def _plan(rows):
    if not isinstance(rows, list) or not 1 <= len(rows) <= 10:
        raise ValueError('The payment plan needs 1 to 10 stages.')
    plan = []
    for i, row in enumerate(rows, 1):
        if not isinstance(row, dict) or not str(row.get('label', '')).strip():
            raise ValueError(f'Stage {i}: enter a name.')
        plan.append({'label': str(row['label']).strip()[:60],
                     'percent': _number(row.get('percent'), 0.01, 100, False, f'Stage {i} percent'),
                     'days': _number(row.get('days'), 0, 3650, True, f'Stage {i} days')})
    total = round(sum(r['percent'] for r in plan), 2)
    if total != 100:
        raise ValueError(f'Payment stages must add up to 100%. They add up to {total:g}%.')
    if [r['days'] for r in plan] != sorted(r['days'] for r in plan):
        raise ValueError('Each stage must be due on or after the one before it.')
    return plan


def save(changes):
    """Validate and store the given keys. Raises ValueError with a readable message."""
    from .models import AppSettings
    clean = {}
    for key, value in changes.items():
        if key in TEXT:
            clean[key] = str(value or '').strip()[:TEXT[key]]
        elif key in NUMBERS:
            clean[key] = _number(value, *NUMBERS[key])
        elif key == 'payment_plan':
            clean[key] = _plan(value)
        elif key == 'signup_open':
            if not isinstance(value, bool):
                raise ValueError('Sign-up setting must be on or off.')
            clean[key] = value
        else:
            raise ValueError(f'Unknown setting: {key}')
    merged = {**get(), **clean}
    if not merged['company_name']:
        raise ValueError('Company name is required.')
    if merged['company_email']:
        try:
            validate_email(merged['company_email'])
        except ValidationError:
            raise ValueError('Enter a valid company email.')
    if merged['call_start_hour'] >= merged['call_end_hour']:
        raise ValueError('Calling must start before it ends.')
    row, _ = AppSettings.objects.get_or_create(pk=1)
    row.data = {**row.data, **clean}
    row.save()
    return merged
