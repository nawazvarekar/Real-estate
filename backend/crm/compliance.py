"""Rules every AI call must pass before dialing. Hours and attempts are set on the Settings page."""
from django.utils import timezone

from . import appsettings

DISCLOSURE = {
    'en': "Hello, this is an automated AI assistant calling from {company}. May I speak with {name}?",
    'hi': "नमस्ते, मैं {company} की ओर से AI असिस्टेंट बोल रहा हूँ। क्या मैं {name} जी से बात कर सकता हूँ?",
    'mr': "नमस्कार, मी {company} कडून AI असिस्टंट बोलतोय. मी {name} यांच्याशी बोलू शकतो का?",
}


def can_call(lead, now=None, ignore_hours=False):
    """Return (ok, reason)."""
    now = timezone.localtime(now or timezone.now())
    rules = appsettings.get()
    start, end, attempts = rules['call_start_hour'], rules['call_end_hour'], rules['max_attempts']
    if lead.do_not_call:
        return False, 'Lead is on do-not-call.'
    if lead.ai_paused:
        return False, 'AI is paused for this lead.'
    if lead.needs_human:
        return False, 'Waiting for a human.'
    if lead.stage in ('closed', 'lost'):
        return False, f'Lead is {lead.get_stage_display()}.'
    if lead.call_attempts >= attempts:
        return False, f'Maximum {attempts} attempts reached.'
    if not ignore_hours and not (start <= now.hour < end):
        return False, f'Calls allowed only {start}:00-{end}:00 IST.'
    return True, ''
