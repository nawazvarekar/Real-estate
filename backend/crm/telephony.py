"""Real phone calls go here once a provider is chosen (Exotel, Twilio, Vapi, Bolna ...).

The provider streams the caller's speech as text to `ai.lead_says(call, text)` and plays
back the returned text with text-to-speech. Until then, calls are simulated in the app.
"""
from . import ai
from .compliance import can_call


class TelephonyNotConfigured(Exception):
    pass


def place_call(lead):
    ok, reason = can_call(lead)
    if not ok:
        raise PermissionError(reason)
    raise TelephonyNotConfigured('No telephony provider connected yet. Use the simulated call.')
