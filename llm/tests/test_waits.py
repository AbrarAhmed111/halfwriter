"""
How long a key should rest, from what the provider says or when its day ends.
"""

from datetime import datetime, timezone

import httpx
import pytest

from src.app.gateway.waits import stated_wait


class ProviderError(Exception):
    def __init__(self, headers=None, body=None):
        super().__init__("limit")
        self.response = httpx.Response(429, headers=headers or {})
        self.body = body


def at(text):
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc).timestamp()


NOON = at("2026-12-25T12:00:00")


@pytest.mark.parametrize("headers, wait", [
    ({"retry-after": "17"}, 17),
    ({"retry-after": "2.4"}, 3),
    ({"retry-after": "Fri, 25 Dec 2026 12:05:00 GMT"}, 300),
    ({"retry-after-ms": "1500", "retry-after": "60"}, 2),
    ({"retry-after-ms": "soon", "retry-after": "60"}, 60),
    # Nonsense, or a time that has passed, says nothing
    ({"retry-after": "0"}, None),
    ({"retry-after": "-5"}, None),
    ({"retry-after": "nan"}, None),
    ({"retry-after": "inf"}, None),
    ({"retry-after": "later"}, None),
    ({"retry-after": "Fri, 25 Dec 2026 11:00:00 GMT"}, None),
    # One bad header can't lock a key away for good
    ({"retry-after": "99999999"}, 86400),
    ({}, None),
])
def test_the_wait_in_the_headers(headers, wait):
    assert stated_wait(ProviderError(headers), "rate_limit_or_quota", "groq", NOON) == wait


def test_gemini_says_it_in_the_body():
    body = [{"error": {"code": 429, "details": [{"@type": "x/google.rpc.RetryInfo", "retryDelay": "34.07s"}]}}]
    assert stated_wait(ProviderError(body=body), "rate_limit_or_quota", "gemini", NOON) == 35


@pytest.mark.parametrize("provider, now, back", [
    ("gemini", "2026-12-25T12:00:00", "2026-12-26T08:00:00"),  # Midnight Pacific, winter
    ("gemini", "2026-07-01T12:00:00", "2026-07-02T07:00:00"),  # and summer
    ("gemini", "2026-03-08T09:30:00", "2026-03-09T07:00:00"),  # The day the clocks change
    ("openrouter", "2026-12-25T12:00:00", "2026-12-26T00:00:00"),
])
def test_a_daily_limit_lasts_until_the_providers_midnight(provider, now, back):
    # Gemini also sends a short retryDelay with its daily limit, which would only waste a try.
    error = ProviderError({"retry-after": "30"}, {"retryDelay": "30s"})
    wait = stated_wait(error, "daily_limit", provider, at(now))
    assert 0 <= at(now) + wait - at(back) <= 300


def test_a_limit_that_outlives_midnight_a_little_does_not_cost_a_whole_day():
    assert stated_wait(ProviderError(), "daily_limit", "gemini", at("2026-12-25T08:10:00")) is None


def test_other_daily_limits_use_what_the_provider_says():
    assert stated_wait(ProviderError({"retry-after": "5000"}), "daily_limit", "groq", NOON) == 5000
    assert stated_wait(ProviderError(), "daily_limit", "groq", NOON) is None


@pytest.mark.parametrize("reason", ["out_of_balance", "invalid_api_key", "network_or_timeout", "refusal"])
def test_other_failures_keep_their_usual_wait(reason):
    assert stated_wait(ProviderError({"retry-after": "5"}), reason, "groq", NOON) is None


def test_an_error_without_a_response():
    assert stated_wait(RuntimeError("?"), "rate_limit_or_quota", "groq", NOON) is None
