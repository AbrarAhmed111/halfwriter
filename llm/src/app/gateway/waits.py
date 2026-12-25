"""
How long to rest a key: what the provider says, or the end of its day for daily limits.
"""

import math
import re
import time
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Optional
from zoneinfo import ZoneInfo

HOUR = 3600
DAY = 24 * HOUR
MARGIN = 60  # Clocks differ, and a key that comes back a little early only fails again.

TIMED = {"rate_limit_or_quota", "daily_limit", "provider_server_error"}

# Providers that document when their daily limits start over: midnight in this time zone.
DAY_ENDS_IN = {"gemini": "America/Los_Angeles", "openrouter": "UTC"}

# Gemini puts its wait in the body, not in a header.
_BODY_WAIT = re.compile(r"(?:retrydelay\W+|retry in )(\d+(?:\.\d+)?)s\b")


def stated_wait(error: Exception, reason: str, provider: str, now: Optional[float] = None) -> Optional[float]:
    """Whole seconds until the provider will take requests again, or None when it doesn't say."""
    if reason not in TIMED:
        return None
    now = time.time() if now is None else now
    if reason == "daily_limit" and provider in DAY_ENDS_IN:
        return _until_midnight(now, ZoneInfo(DAY_ENDS_IN[provider]))
    wait = _from_headers(error, now) or _from_body(error)
    return min(math.ceil(wait), DAY) if wait else None


def _until_midnight(now: float, zone: ZoneInfo) -> Optional[float]:
    today = datetime.fromtimestamp(now, zone).replace(hour=0, minute=0, second=0, microsecond=0)
    # A limit still in force just after midnight is a late reset. Resting until the next one would cost a day.
    if now - today.timestamp() < HOUR:
        return None
    return math.ceil((today + timedelta(days=1)).timestamp() - now) + MARGIN


def _from_headers(error: Exception, now: float) -> Optional[float]:
    headers = getattr(getattr(error, "response", None), "headers", None) or {}
    after = headers.get("retry-after", "")
    return _positive(headers.get("retry-after-ms", ""), 1000) or _positive(after) or _from_date(after, now)


def _from_date(text: str, now: float) -> Optional[float]:
    try:
        return max(parsedate_to_datetime(text).timestamp() - now, 0) or None
    except (ValueError, OverflowError):
        return None


def _from_body(error: Exception) -> Optional[float]:
    found = _BODY_WAIT.search(f"{error} {getattr(error, 'body', '')}".lower())
    return _positive(found[1]) if found else None


def _positive(text: str, per_second: int = 1) -> Optional[float]:
    try:
        value = float(text) / per_second
    except ValueError:
        return None
    return value if math.isfinite(value) and value > 0 else None
