"""
Error classification: the shapes real providers use when a key runs out, rests or is wrong.
"""

import openai
import httpx
import pytest

from src.app.gateway import ErrorClassifier, InvalidOutputError, RefusalError


class ProviderError(Exception):
    def __init__(self, status, message="", code=None):
        super().__init__(message)
        self.status_code = status
        self.code = code
        self.body = {"message": message, "code": code}


@pytest.mark.parametrize("error, reason", [
    # Out of balance, which every provider words its own way
    (ProviderError(402, "Payment required"), "out_of_balance"),
    (ProviderError(429, "You exceeded your current quota", "insufficient_quota"), "out_of_balance"),
    (ProviderError(429, "No credits left", "credit_balance_exhausted"), "out_of_balance"),
    (ProviderError(429, "Monthly cap reached", "project_spend_limit_exceeded"), "out_of_balance"),
    (ProviderError(400, "Your credit balance is too low to access the Anthropic API."), "out_of_balance"),
    (ProviderError(403, "Key limit exceeded (total limit)"), "out_of_balance"),
    # Gemini says "exceeded your current quota" for its minute and its day limits
    (ProviderError(429, "You exceeded your current quota. quotaId: GenerateRequestsPerMinutePerProjectPerModel"),
     "rate_limit_or_quota"),
    (ProviderError(429, "You exceeded your current quota. quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier"),
     "daily_limit"),
    (ProviderError(429, "Rate limit reached for model `x` on tokens per day (TPD): Limit 200000"), "daily_limit"),
    (ProviderError(429, "Rate limit exceeded: free-models-per-day"), "daily_limit"),
    (ProviderError(429, "Rate limit reached for model `x` on tokens per minute (TPM)"), "rate_limit_or_quota"),
    # Wrong keys
    (ProviderError(401, "Incorrect API key provided"), "invalid_api_key"),
    (ProviderError(400, "API key not valid. Please pass a valid API key."), "invalid_api_key"),
    (ProviderError(403, "Forbidden"), "invalid_api_key"),
    ("sk-“smart”".encode, "invalid_api_key"),
    # Models that are gone or misspelled
    (ProviderError(404, "The model `x` does not exist"), "model_or_endpoint_not_found"),
    (ProviderError(400, "The model `x` has been decommissioned", "model_decommissioned"),
     "model_or_endpoint_not_found"),
    (ProviderError(400, "x is not a valid model ID"), "model_or_endpoint_not_found"),
    # Everything else
    (ProviderError(403, "Your chosen model requires moderation and your input was flagged"), "refusal"),
    (RefusalError("content_filter"), "refusal"),
    (InvalidOutputError("no text"), "invalid_output"),
    (ProviderError(400, "messages: too long"), "bad_request"),
    (ProviderError(422, "extra field"), "bad_request"),
    (ProviderError(503, "Service unavailable"), "provider_server_error"),
    (ProviderError(200, "Overloaded"), "provider_server_error"),
    (openai.APITimeoutError(request=None), "network_or_timeout"),
    (openai.APIConnectionError(request=None), "network_or_timeout"),
    (httpx.ConnectError("refused"), "network_or_timeout"),
    (RuntimeError("???"), "unknown_error"),
])
def test_classify(error, reason):
    if callable(error):
        with pytest.raises(UnicodeEncodeError) as caught:
            error("ascii")
        error = caught.value
    assert ErrorClassifier.classify(error) == reason


@pytest.mark.parametrize("reason, state, rest, skip", [
    ("out_of_balance", "empty", 3600, "key"),
    ("daily_limit", "daily", 3600, "deployment"),
    ("rate_limit_or_quota", "resting", 60, "deployment"),
    ("invalid_api_key", "wrong", None, "key"),
    ("model_or_endpoint_not_found", "missing", 3600, "deployment"),
    ("network_or_timeout", "resting", 60, "provider"),
    ("refusal", None, 0, "model"),
    ("bad_request", None, 0, "model"),
])
def test_effect(reason, state, rest, skip):
    effect = ErrorClassifier.effect(reason)
    assert (effect.state, effect.rest, effect.skip) == (state, rest, skip)
