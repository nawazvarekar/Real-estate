"""AI call agent. Uses Claude when ANTHROPIC_API_KEY is set, otherwise a scripted fallback
so the whole flow can be tested without a key."""
import json
import os
from datetime import datetime

from django.conf import settings
from django.utils import timezone

from . import appsettings
from .compliance import DISCLOSURE
from datetime import timedelta

from .models import Project, Unit

MODEL = getattr(settings, 'AI_MODEL', 'claude-opus-5-5')
LANG_NAME = {'hi': 'Hindi', 'mr': 'Marathi', 'en': 'English'}
OUTCOMES = ['interested', 'site_visit_booked', 'callback', 'not_interested', 'wrong_number', 'do_not_call', 'needs_human']

TOOLS = [
    {'name': 'check_availability', 'strict': True,
     'description': 'List available units with prices. Use before quoting any price or availability.',
     'input_schema': {'type': 'object', 'additionalProperties': False,
                      'properties': {'project': {'type': 'string', 'description': 'Project name or "any"'},
                                     'unit_type': {'type': 'string', 'enum': ['1bhk', '2bhk', '3bhk', 'duplex', 'shop', 'office', 'any']}},
                      'required': ['project', 'unit_type']}},
    {'name': 'save_email', 'strict': True, 'description': 'Save the lead\'s email address when they give it.',
     'input_schema': {'type': 'object', 'additionalProperties': False,
                      'properties': {'email': {'type': 'string'}}, 'required': ['email']}},
    {'name': 'book_site_visit', 'strict': True, 'description': 'Record an agreed site visit time (IST).',
     'input_schema': {'type': 'object', 'additionalProperties': False,
                      'properties': {'datetime_iso': {'type': 'string', 'description': 'e.g. 2026-12-06T11:00'}},
                      'required': ['datetime_iso']}},
    {'name': 'request_human', 'strict': True,
     'description': 'Hand over to the human team: lead wants a person, wants to negotiate price/discount, is upset, or you are unsure.',
     'input_schema': {'type': 'object', 'additionalProperties': False,
                      'properties': {'reason': {'type': 'string'}}, 'required': ['reason']}},
    {'name': 'end_call', 'strict': True, 'description': 'End the call and record the result. Always call this when finished.',
     'input_schema': {'type': 'object', 'additionalProperties': False,
                      'properties': {'outcome': {'type': 'string', 'enum': OUTCOMES},
                                     'summary': {'type': 'string', 'description': 'Short summary: budget, type, location, timeline, concerns'},
                                     'callback_iso': {'type': 'string', 'description': 'Callback time, or empty string'}},
                      'required': ['outcome', 'summary', 'callback_iso']}},
]


def system_prompt(lead, language):
    projects = '\n'.join(
        f'- {p.name} ({p.location}), {p.get_status_display()}, amenities: {p.amenities or "n/a"}'
        for p in Project.objects.all()[:10])
    return f"""You are the AI voice assistant of {appsettings.company_name()}, a real estate developer, on a phone call with {lead.name}.
Speak in {LANG_NAME[language]} (switch if the lead prefers another of Hindi, Marathi, English). Spoken style: one or two short sentences per turn, no lists, no markdown, no emojis.

Goal: find out what they want (flat or shop, budget, location, timeline, self-use or investment), answer questions, get an email address, and fix a site visit.

Rules:
- You already said you are an automated assistant. If asked, confirm it honestly.
- Only state prices, areas and availability returned by check_availability. Never invent them.
- Never offer a discount or confirm a booking. For negotiation, discounts, payment or booking, call request_human.
- Politely end the call if they are not interested, and call end_call with do_not_call if they ask not to be called again.
- Always finish by calling end_call with a short summary.

Projects:
{projects}
Lead's project of interest: {lead.project or 'not known'}. Known email: {lead.email or 'none'}."""


def opening_line(lead, language):
    return DISCLOSURE[language].format(company=appsettings.company_name(), name=lead.name.split()[0])


# ---------- tool execution ----------
def run_tool(lead, call, name, args):
    if name == 'check_availability':
        qs = Unit.objects.filter(status='available').select_related('project')
        if args['project'].lower() != 'any':
            qs = qs.filter(project__name__icontains=args['project'])
        if args['unit_type'] != 'any':
            qs = qs.filter(unit_type=args['unit_type'])
        rows = [f"{u.project.name} {u.unit_number} {u.get_unit_type_display()} floor {u.floor}, "
                f"{u.carpet_area} sqft carpet, Rs {int(u.total_price):,}" for u in qs[:5]]
        return '\n'.join(rows) or 'No matching units available.'
    if name == 'save_email':
        lead.email = args['email'].strip()
        lead.save(update_fields=['email'])
        return 'Email saved.'
    if name == 'book_site_visit':
        try:
            when = timezone.make_aware(datetime.fromisoformat(args['datetime_iso']))
        except ValueError:
            return 'Invalid date. Ask the lead for a clear date and time.'
        lead.site_visit_at = when
        lead.save(update_fields=['site_visit_at'])
        return f'Site visit recorded for {when:%d %b %H:%M}.'
    if name == 'request_human':
        lead.needs_human, lead.human_reason = True, args['reason'][:200]
        lead.save(update_fields=['needs_human', 'human_reason'])
        return 'Human team notified. Tell the lead someone will call back shortly, then end the call.'
    if name == 'end_call':
        finish_call(call, args['outcome'], args['summary'], args.get('callback_iso', ''))
        return 'Call ended.'
    return 'Unknown tool.'


def finish_call(call, outcome, summary, callback_iso=''):
    lead = call.lead
    call.status, call.outcome, call.summary, call.ended_at = 'ended', outcome, summary, timezone.now()
    call.save()
    lead.call_attempts += 1
    if outcome == 'interested' and lead.stage in ('new', 'contacted'):
        lead.stage = 'interested'
    elif outcome == 'site_visit_booked':
        lead.stage = 'site_visit'
    elif outcome in ('not_interested', 'wrong_number'):
        lead.stage = 'lost'
    elif outcome == 'do_not_call':
        lead.stage, lead.do_not_call = 'lost', True
    elif outcome == 'callback':
        lead.stage = 'contacted' if lead.stage == 'new' else lead.stage
        try:
            lead.next_followup = timezone.make_aware(datetime.fromisoformat(callback_iso)) if callback_iso else None
        except ValueError:
            pass
    elif outcome == 'needs_human':
        lead.needs_human = True
    if lead.stage == 'new':
        lead.stage = 'contacted'
    lead.save()
    from .models import Note
    Note.objects.create(lead=lead, kind='call', text=f'[AI call - {outcome}] {summary}')


# ---------- conversation ----------
def start_call(lead, simulated=True, language=None):
    from .models import CallSession
    language = language or lead.language
    call = CallSession.objects.create(lead=lead, simulated=simulated, language=language)
    call.transcript = [{'who': 'ai', 'text': opening_line(lead, language)}]
    call.save()
    return call


def lead_says(call, text):
    """Add what the lead said, get the AI reply. Returns the AI's spoken text."""
    call.transcript.append({'who': 'lead', 'text': text})
    reply = _claude_turn(call) if os.environ.get('ANTHROPIC_API_KEY') else _scripted_turn(call, text)
    if reply:
        call.transcript.append({'who': 'ai', 'text': reply})
    call.save()
    return reply


def _claude_turn(call):
    import anthropic
    client = anthropic.Anthropic()
    lead = call.lead
    messages = [{'role': 'user' if t['who'] == 'lead' else 'assistant', 'content': t['text']} for t in call.transcript]
    # the first AI line (disclosure) must follow a user turn
    messages.insert(0, {'role': 'user', 'content': '(Call connected. The lead picks up.)'})
    spoken = ''
    for _ in range(6):  # tool loop
        resp = client.beta.messages.create(
            model=MODEL, max_tokens=1500, system=system_prompt(lead, call.language),
            tools=TOOLS, messages=messages, output_config={'effort': 'low'},
            betas=['server-side-fallback-2026-07-01'], fallbacks='default')
        if resp.stop_reason == 'refusal':
            return 'Let me have a colleague call you back.' if not call.lead.needs_human else ''
        text = ''.join(b.text for b in resp.content if b.type == 'text')
        spoken = (spoken + ' ' + text).strip() if text else spoken
        if resp.stop_reason != 'tool_use':
            break
        messages.append({'role': 'assistant', 'content': resp.content})
        results = []
        for b in resp.content:
            if b.type == 'tool_use':
                out = run_tool(lead, call, b.name, b.input)
                results.append({'type': 'tool_result', 'tool_use_id': b.id, 'content': out})
        messages.append({'role': 'user', 'content': results})
        if call.status == 'ended':
            break
    return spoken


def _scripted_turn(call, text):
    """No-API-key fallback: a simple fixed script so the flow is testable."""
    lead, t, lang = call.lead, text.lower(), call.language
    say = {
        'en': {'ask': 'Great. Are you looking for a flat or a shop, and what is your budget?',
               'email': 'Could you share your email so I can send the details?',
               'visit': 'Shall we fix a site visit this Saturday at 11 am?',
               'human': 'I will ask my colleague to call you back shortly. Thank you!',
               'bye': 'Thank you for your time. Goodbye!', 'ok': 'Noted. Thank you, we will send details by email.'},
        'hi': {'ask': 'बहुत बढ़िया। आप फ्लैट देख रहे हैं या दुकान, और आपका बजट कितना है?',
               'email': 'कृपया अपना ईमेल बताइए ताकि मैं जानकारी भेज सकूँ।',
               'visit': 'क्या हम इस शनिवार सुबह 11 बजे साइट विज़िट रख लें?',
               'human': 'मैं अपने सहकर्मी से आपको जल्द कॉल करवाता हूँ। धन्यवाद!',
               'bye': 'आपके समय के लिए धन्यवाद। नमस्ते!', 'ok': 'ठीक है, हम ईमेल पर जानकारी भेज देंगे। धन्यवाद।'},
        'mr': {'ask': 'छान. तुम्ही फ्लॅट पाहताय की दुकान, आणि तुमचं बजेट किती आहे?',
               'email': 'कृपया तुमचा ईमेल सांगा, मी माहिती पाठवतो.',
               'visit': 'या शनिवारी सकाळी ११ वाजता साइट व्हिजिट ठेवूया का?',
               'human': 'मी माझ्या सहकाऱ्याला लवकरच कॉल करायला सांगतो. धन्यवाद!',
               'bye': 'तुमच्या वेळेबद्दल धन्यवाद. नमस्कार!', 'ok': 'ठीक आहे, आम्ही ईमेलवर माहिती पाठवू. धन्यवाद.'}}[lang]
    turn = sum(1 for x in call.transcript if x['who'] == 'lead')
    if any(w in t for w in ['do not call', "don't call", 'mat karo', 'नको', 'नका', 'मत करो', 'stop']):
        finish_call(call, 'do_not_call', 'Lead asked not to be called again.')
        return say['bye']
    if any(w in t for w in ['not interested', 'नहीं चाहिए', 'नको आहे', 'wrong number']):
        finish_call(call, 'not_interested', 'Lead not interested.')
        return say['bye']
    if any(w in t for w in ['discount', 'negotiat', 'price kam', 'छूट', 'सूट', 'manager', 'person']):
        run_tool(lead, call, 'request_human', {'reason': 'Lead asked for discount / a person'})
        finish_call(call, 'needs_human', 'Lead wants to negotiate or speak to a person.')
        return say['human']
    if '@' in t:
        email = next((w for w in text.split() if '@' in w), '')
        run_tool(lead, call, 'save_email', {'email': email.strip('.,')})
        return say['visit']
    if any(w in t for w in ['yes', 'ok', 'saturday', 'हाँ', 'हां', 'ठीक', 'होय']) and turn >= 3:
        run_tool(lead, call, 'book_site_visit', {'datetime_iso': (timezone.localtime() + timedelta(days=(5 - timezone.localdate().weekday()) % 7 or 7)).replace(hour=11, minute=0, second=0, microsecond=0, tzinfo=None).isoformat()})
        finish_call(call, 'site_visit_booked', 'Site visit fixed for Saturday 11 am (scripted fallback).')
        return say['ok']
    return [say['ask'], say['email'], say['visit']][min(turn - 1, 2)]


def hang_up(call):
    if call.status == 'live':
        finish_call(call, 'callback', 'Call ended without a result (hung up).')
