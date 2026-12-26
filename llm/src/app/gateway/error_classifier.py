"""
Error Classifier for LLM Gateway Fallback.
Maps provider exceptions to a reason, and each reason to what happens to the key that failed.
"""

import re
from dataclasses import dataclass
from typing import Optional

import httpx

from .adapters import RefusalError

HOUR = 3600
MINUTE = 60


class InvalidOutputError(Exception):
    """The provider answered, but with nothing in it."""


@dataclass(frozen=True)
class Effect:
    """What a failure means for its key, and how much of the queue it rules out."""
    state: Optional[str]    # Shown to the key's owner: "empty", "daily", "resting", "missing", "wrong" or None
    rest: Optional[float]   # Seconds before it is worth trying again. None: not until it is replaced.
    skip: str               # Also skip everything sharing this deployment's "key", "model" or "provider"


EFFECTS = {
    "out_of_balance": Effect("empty", HOUR, "key"),
    "invalid_api_key": Effect("wrong", None, "key"),
    # Limits are counted per model, so the same key may still work on the backup model.
    "daily_limit": Effect("daily", HOUR, "deployment"),
    "rate_limit_or_quota": Effect("resting", MINUTE, "deployment"),
    "provider_server_error": Effect("resting", MINUTE, "deployment"),
    "unknown_error": Effect("resting", MINUTE, "deployment"),
    "model_or_endpoint_not_found": Effect("missing", HOUR, "deployment"),
    # The key is fine. Another key would wait out the same timeout, or get the same refusal.
    "network_or_timeout": Effect("resting", MINUTE, "provider"),
    "refusal": Effect(None, 0, "model"),
    "bad_request": Effect(None, 0, "model"),
    "invalid_output": Effect(None, 0, "deployment"),
}

# Providers disagree on the status for an empty account (400, 402, 403 and 429 are all in use),
# so the wording and error codes decide. "Exceeded your current quota" is not on this list:
# Gemini also says that when a key only has to wait a minute.
_BALANCE = re.compile(
    r"insufficient_quota|insufficient (credit|balance|fund)|credit_balance|credit balance|spend_limit_exceeded"
    r"|usage_limit_exceeded|billing_hard_limit|billing_error|credits? (are|is) depleted|requires more credits"
    r"|key limit exceeded|payment required")
_DAILY = re.compile(r"per[ _-]?day|\btpd\b|\brpd\b|daily")
_WRONG_KEY = re.compile(r"api[ _]key[ _](not valid|invalid)|(incorrect|invalid) (x-)?api[ -]key|unauthorized"
                        r"|authentication")
# A key can be allowed to write but not to make vectors. OpenAI answers 401 to that, as if the key were wrong.
_MODEL = re.compile(r"model_not_found|decommissioned|invalid model|not a valid model|model.*(does not exist|not found)"
                    r"|not have access to (the )?model|missing scopes")
_FLAGGED = re.compile(r"moderation|flagged")
_SERVER = re.compile(r"overloaded|internal server error|service unavailable")

_NETWORK = (httpx.TransportError, ConnectionError, TimeoutError)


class ErrorClassifier:
    """Classifies provider exceptions into reason codes and their effects."""

    @staticmethod
    def classify(error: Exception) -> str:
        """Returns a reason code for the error."""
        if isinstance(error, InvalidOutputError):
            return "invalid_output"
        if isinstance(error, RefusalError):
            return "refusal"
        if isinstance(error, UnicodeEncodeError):  # A key that can't even be put in a header
            return "invalid_api_key"
        # Both SDKs use this name for timeouts and failed connections.
        if isinstance(error, _NETWORK) or any(c.__name__ == "APIConnectionError" for c in type(error).__mro__):
            return "network_or_timeout"

        # Both SDKs expose the HTTP status. Errors sent inside a stream arrive without a useful one.
        status = getattr(error, "status_code", None)
        said = f"{error} {getattr(error, 'code', '')} {getattr(error, 'body', '')}".lower()
        if status == 402 or _BALANCE.search(said):
            return "out_of_balance"
        if status == 429 or "rate_limit" in said or "rate limit" in said or "resource_exhausted" in said:
            return "daily_limit" if _DAILY.search(said) else "rate_limit_or_quota"
        if status == 404 or _MODEL.search(said):
            return "model_or_endpoint_not_found"
        if status == 403 and _FLAGGED.search(said):
            return "refusal"
        if status in (401, 403) or _WRONG_KEY.search(said):
            return "invalid_api_key"
        if isinstance(status, int) and (status in (408, 409) or status >= 500) or _SERVER.search(said):
            return "provider_server_error"
        if isinstance(status, int) and 400 <= status < 500:
            return "bad_request"
        return "unknown_error"

    @staticmethod
    def effect(reason: str) -> Effect:
        return EFFECTS[reason]
