"""
What the gateway knows about each model: how much it can read, how it counts tokens, and what it costs.

- Windows differ by a factor of 250 between the models writers connect, so nothing may assume one.
- Counting asks no tokenizer: that would cost a request or a large download. Each family has its own
  characters-per-token to start from, and every answer corrects it with what the provider really counted.
- Prices are only listed where the provider's own page was checked. An unlisted model has no cost, not a guess.
  MODEL_PRICING_JSON adds more: {"gpt-4o-mini": {"input": 0.15, "output": 0.6, "cached": 0.075}}
"""

import json
import logging
import threading
from dataclasses import dataclass
from functools import lru_cache
from typing import Dict, Optional, Tuple

from src.app.core.config import get_settings

logger = logging.getLogger("Models")


@dataclass(frozen=True)
class ModelFacts:
    window: int
    chars_per_token: float = 4.0


# By how a model's name starts, longest match first. "openai/gpt-oss-20b" also matches "gpt-oss".
_FACTS: Dict[str, ModelFacts] = {
    # Claude's newer tokenizer makes more tokens of the same text: 1M tokens is about 2.5M characters.
    "claude": ModelFacts(200_000, 2.5),
    "claude-opus-5": ModelFacts(1_000_000, 2.5),
    "claude-sonnet-5": ModelFacts(1_000_000, 2.5),
    "claude-haiku-5": ModelFacts(1_000_000, 2.5),
    "claude-fable-5": ModelFacts(1_000_000, 2.5),
    "gpt": ModelFacts(128_000, 4.2),
    "gpt-oss": ModelFacts(131_072, 4.2),
    "gemini": ModelFacts(1_000_000, 4.0),
    "mistral": ModelFacts(128_000, 3.8),
    "command-a": ModelFacts(256_000, 4.0),
}
# A model nobody described. Small enough to be safe, large enough to be useful.
_UNKNOWN = ModelFacts(32_000, 3.6)
LOCAL_PROVIDERS = {"ollama", "lmstudio"}


def _named(model: str, table: Dict[str, object]) -> Optional[object]:
    name = model.lower().rsplit("/", 1)[-1]
    match = max((known for known in table if name.startswith(known)), key=len, default=None)
    return table[match] if match else None


def facts_of(provider: str, model: str) -> ModelFacts:
    if provider in LOCAL_PROVIDERS:
        # Ollama quietly drops the start of whatever doesn't fit, which is where the rules are.
        return ModelFacts(get_settings().LOCAL_CONTEXT_TOKENS, 3.6)
    return _named(model, _FACTS) or _UNKNOWN


class TokenCounter:
    """Estimates tokens, and learns from each answer how far off it was. Holds one number per model, no text."""

    # How much one answer moves the estimate, and how far it may ever move.
    WEIGHT, LOW, HIGH = 0.3, 0.6, 1.7
    # A few words say little about a whole page.
    ENOUGH = 200

    def __init__(self):
        self._factors: Dict[str, float] = {}
        self._lock = threading.Lock()

    def count(self, provider: str, model: str, text: str) -> int:
        if not text:
            return 0
        # Letters outside Latin take more tokens each, most of all where a letter is a word.
        wide = sum(1 for c in text if c > "\u2e7f")
        other = sum(1 for c in text if "\u0250" <= c < "\u2000")
        plain = len(text) - wide - other
        raw = plain / facts_of(provider, model).chars_per_token + other / 2 + wide * 1.1
        return max(1, round(raw * self._factors.get(model, 1.0)))

    def learn(self, provider: str, model: str, estimated: int, reported: int) -> None:
        if estimated < self.ENOUGH or reported < self.ENOUGH:
            return
        with self._lock:
            now = self._factors.get(model, 1.0)
            aim = now * reported / estimated
            self._factors[model] = min(self.HIGH, max(self.LOW, now + (aim - now) * self.WEIGHT))


counter = TokenCounter()


@dataclass(frozen=True)
class Price:
    """US dollars for a million tokens. `written` is input that goes into the provider's cache."""
    input: float
    output: float = 0.0
    cached: Optional[float] = None
    written: Optional[float] = None


# From Anthropic's and Google's price pages, December 2026.
_PRICES: Dict[str, Price] = {
    # For prompts of up to 100,000 tokens. See LONG.
    "claude-haiku-5-5": Price(0.10, 0.50, 0.01, 0.125),
    "gemini-3.5-flash-lite": Price(0.30, 2.50, 0.03),
    "gemini-2.5-flash-lite": Price(0.10, 0.40, 0.01),
    "claude-opus-5-6": Price(4, 20, 0.20, 5),
    "claude-sonnet-5-6": Price(2, 10, 0.10, 2.50),
}


# Models that cost more for a long prompt: from how many tokens, and how many times as much.
LONG: Dict[str, Tuple[int, float]] = {"claude-haiku-5-5": (100_000, 5)}


@lru_cache()
def _prices() -> Dict[str, Price]:
    table = dict(_PRICES)
    raw = get_settings().MODEL_PRICING_JSON.strip()
    if raw:
        try:
            table.update({name.lower(): Price(**price) for name, price in json.loads(raw).items()})
        except (ValueError, TypeError, AttributeError) as error:
            logger.warning(f"MODEL_PRICING_JSON was ignored: {type(error).__name__}")
    return table


def cost_of(model: str, usage: Dict[str, int]) -> Optional[float]:
    """What a call cost in dollars, or None when the model's price isn't known."""
    price = _named(model, _prices())
    if price is None:
        return None
    cached, written = usage.get("cached_tokens", 0), usage.get("cache_write_tokens", 0)
    plain = max(0, usage.get("prompt_tokens", 0) - cached - written)
    total = (plain * price.input + usage.get("completion_tokens", 0) * price.output
             + cached * (price.input if price.cached is None else price.cached)
             + written * (price.input if price.written is None else price.written))
    limit, times = _named(model, LONG) or (0, 1)
    if usage.get("prompt_tokens", 0) > limit:
        total *= times
    return round(total / 1_000_000, 6)
