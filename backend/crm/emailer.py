"""AI follow-up emails. Uses Claude for the draft when a key is set, else a template."""
import os

from django.conf import settings
from django.core.mail import send_mail

from . import appsettings
from .ai import LANG_NAME
from .models import EmailLog, Unit


def draft_email(lead):
    """Return (subject, body) summarising the last call and the matching units."""
    last = lead.calls.filter(status='ended').first()
    units = Unit.objects.filter(status='available')
    if lead.project:
        units = units.filter(project=lead.project)
    lines = [f'- {u.project.name} {u.unit_number}: {u.get_unit_type_display()}, floor {u.floor}, '
             f'{u.carpet_area} sqft, Rs {int(u.total_price):,}' for u in units.select_related('project')[:5]]
    facts = (f"Lead: {lead.name}. Call summary: {last.summary if last else 'none'}.\n"
             f"Available units:\n" + ('\n'.join(lines) or 'none'))
    if os.environ.get('ANTHROPIC_API_KEY'):
        import anthropic
        resp = anthropic.Anthropic().messages.create(
            model=getattr(settings, 'AI_MODEL', 'claude-opus-5-5'), max_tokens=1200,
            system=(f"You write short, polite follow-up emails for {appsettings.company_name()}, a real estate developer. "
                    f"Write in {LANG_NAME[lead.language]}. Use only the facts given - never invent prices or discounts. "
                    "Invite the reader to confirm a site visit by replying. First line: Subject: ..., then a blank line, then the body."),
            messages=[{'role': 'user', 'content': facts}])
        text = ''.join(b.text for b in resp.content if b.type == 'text').strip()
        subject, _, body = text.partition('\n')
        return subject.replace('Subject:', '').strip() or f'Details from {appsettings.company_name()}', body.strip()
    body = (f"Dear {lead.name},\n\nThank you for speaking with us. "
            f"{('Summary: ' + last.summary + chr(10) + chr(10)) if last else ''}"
            f"Here are some units that may suit you:\n{chr(10).join(lines) or '(we will share options soon)'}\n\n"
            f"Please reply to confirm a convenient time for a site visit.\n\nRegards,\n{appsettings.company_name()}")
    return f'Property details from {appsettings.company_name()}', body


def send_lead_email(lead, subject, body):
    if not lead.email:
        raise ValueError('Lead has no email address.')
    try:
        send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [lead.email])
        status = 'sent'
    except Exception:
        status = 'failed'
    return EmailLog.objects.create(lead=lead, subject=subject, body=body, status=status)
