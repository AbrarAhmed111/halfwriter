"""
Provider Deployment Representation.
One key on one model: credentials, base URL, and temporary cooldown / permanent disablement state.
"""

import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Optional

# What each failure makes of a key. Anything else that rests it is "temporarily_unavailable".
STATUSES = {
    "rate_limit_or_quota": "rate_limited",
    "daily_limit": "quota_exhausted",
    "out_of_balance": "quota_exhausted",
    "invalid_api_key": "invalid",
}


@dataclass
class ProviderDeployment:
    """Represents a specific LLM provider deployment instance."""
    name: str              # User-friendly name, e.g. "Gemini #1", "Groq #2 (Backup)"
    provider: str          # Provider family: "gemini", "groq", "openai", "anthropic", ...
    api_key: str = field(repr=False)  # Secret API key (never exposed in output or logs)
    base_url: Optional[str]  # Custom API base URL if OpenAI-compatible
    default_model: str     # Provider-specific model name
    kind: str = "openai_compatible"  # Client adapter: "openai_compatible" or "anthropic"
    key_id: str = ""       # What the key's owner calls it. Safe to send back, unlike the key.
    timeout: Optional[float] = None  # Overrides the gateway's timeout
    cooldown_until: float = 0.0
    is_permanently_disabled: bool = False
    failure: Optional[str] = None  # The reason code behind the cooldown or disablement

    @property
    def is_available(self) -> bool:
        """Returns True if the deployment is not disabled and not currently in cooldown."""
        if self.is_permanently_disabled:
            return False
        return time.time() >= self.cooldown_until

    @property
    def reason(self) -> Optional[str]:
        """Why the deployment is sitting out, or None when it isn't."""
        return None if self.is_available else self.failure

    @property
    def status(self) -> str:
        """"available", "rate_limited", "quota_exhausted", "invalid" or "temporarily_unavailable"."""
        return "available" if self.is_available else STATUSES.get(self.failure, "temporarily_unavailable")

    @property
    def available_again(self) -> Optional[str]:
        """When the cooldown ends, in UTC. None when there is none, or when only a new key would help."""
        if self.is_available or self.is_permanently_disabled:
            return None
        return datetime.fromtimestamp(self.cooldown_until, timezone.utc).isoformat(timespec="seconds")

    def mark_available(self) -> None:
        """It answered, so whatever it was resting for is over."""
        self.cooldown_until, self.failure = 0.0, None

    def mark_cooldown(self, seconds: float, reason: Optional[str] = None) -> None:
        """Put this deployment on temporary cooldown after a rate limit or transient failure."""
        self.cooldown_until, self.failure = time.time() + seconds, reason

    def mark_disabled(self, reason: Optional[str] = None) -> None:
        """Mark deployment as permanently disabled (e.g. invalid API key)."""
        self.is_permanently_disabled, self.failure = True, reason
