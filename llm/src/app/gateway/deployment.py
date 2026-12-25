"""
Provider Deployment Representation.
One key on one model: credentials, base URL, and temporary cooldown / permanent disablement state.
"""

import time
from dataclasses import dataclass, field
from typing import Optional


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

    @property
    def is_available(self) -> bool:
        """Returns True if the deployment is not disabled and not currently in cooldown."""
        if self.is_permanently_disabled:
            return False
        return time.time() >= self.cooldown_until

    def mark_cooldown(self, seconds: float) -> None:
        """Put this deployment on temporary cooldown after a rate limit or transient failure."""
        self.cooldown_until = time.time() + seconds

    def mark_disabled(self) -> None:
        """Mark deployment as permanently disabled (e.g. invalid API key)."""
        self.is_permanently_disabled = True
