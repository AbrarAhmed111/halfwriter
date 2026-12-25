"""
Provider Registry.
Declares every supported provider and builds deployments, either from the server's own
settings or from the keys a writer sent with their request.

Server keys are discovered as <KEY_PREFIX> and <KEY_PREFIX>1..N, so adding a key is just
adding another numbered line to .env. Each key becomes one deployment on the provider's main
model, followed by one per key on its backup model.
"""

from dataclasses import dataclass, field
from typing import Dict, List, Optional
from urllib.parse import urlsplit

from src.app.core.config import Settings

from .deployment import ProviderDeployment

MAX_KEYS_PER_PROVIDER = 20
EVERY_MODEL = "*"
# A model on the writer's own computer may have to load before it says anything.
LOCAL_TIMEOUT_SECONDS = 120.0


@dataclass(frozen=True)
class ProviderSpec:
    name: str
    label: str
    key_prefix: str = ""
    model_setting: str = ""
    fallback_model_setting: str = ""
    base_url: Optional[str] = None
    kind: str = "openai_compatible"
    local: bool = False  # Runs on the writer's own computer and needs no key


PROVIDERS = {
    spec.name: spec
    for spec in [
        ProviderSpec("gemini", "Gemini", "GOOGLE_API_KEY", "GEMINI_MODEL", "GEMINI_FALLBACK_MODEL",
                     "https://generativelanguage.googleapis.com/v1beta/openai/"),
        ProviderSpec("groq", "Groq", "GROQ_API_KEY", "GROQ_MODEL", "GROQ_FALLBACK_MODEL",
                     "https://api.groq.com/openai/v1"),
        ProviderSpec("openai", "OpenAI", "OPENAI_API_KEY", "OPENAI_MODEL", "OPENAI_FALLBACK_MODEL",
                     "https://api.openai.com/v1"),
        ProviderSpec("anthropic", "Anthropic", "ANTHROPIC_API_KEY", "ANTHROPIC_MODEL", "ANTHROPIC_FALLBACK_MODEL",
                     "https://api.anthropic.com", kind="anthropic"),
        ProviderSpec("mistral", "Mistral", "MISTRAL_API_KEY", "MISTRAL_MODEL", "MISTRAL_FALLBACK_MODEL",
                     "https://api.mistral.ai/v1"),
        ProviderSpec("cerebras", "Cerebras", "CEREBRAS_API_KEY", "CEREBRAS_MODEL", "CEREBRAS_FALLBACK_MODEL",
                     "https://api.cerebras.ai/v1"),
        ProviderSpec("cohere", "Cohere", "COHERE_API_KEY", "COHERE_MODEL", "COHERE_FALLBACK_MODEL",
                     "https://api.cohere.ai/compatibility/v1"),
        ProviderSpec("openrouter", "OpenRouter", "OPENROUTER_API_KEY", "OPENROUTER_MODEL",
                     "OPENROUTER_FALLBACK_MODEL", "https://openrouter.ai/api/v1"),
        ProviderSpec("ollama", "Ollama", local=True),
        ProviderSpec("lmstudio", "LM Studio", local=True),
    ]
}


@dataclass
class KeyAccess:
    """One key, and how long it still has to rest: model name (or EVERY_MODEL) to seconds."""
    id: str
    secret: str = field(repr=False)
    resting: Dict[str, float] = field(default_factory=dict)


def deployments_of(
    spec: ProviderSpec, keys: List[KeyAccess], model: str, backup: Optional[str], base_url: Optional[str] = None
) -> List[ProviderDeployment]:
    """Every key on the main model, then every key on the backup model."""
    models = [model] + ([backup] if backup and backup != model else [])
    deployments: List[ProviderDeployment] = []
    for name in models:
        for i, key in enumerate(keys, start=1):
            deployment = ProviderDeployment(
                name=spec.label + (f" #{i}" if len(keys) > 1 else "") + (" (Backup)" if name != model else ""),
                provider=spec.name,
                api_key=key.secret,
                base_url=base_url or spec.base_url,
                default_model=name,
                kind=spec.kind,
                key_id=key.id,
                timeout=LOCAL_TIMEOUT_SECONDS if spec.local else None,
            )
            rest = max(key.resting.get(EVERY_MODEL, 0), key.resting.get(name, 0))
            if rest > 0:
                deployment.mark_cooldown(rest)
            deployments.append(deployment)
    return deployments


def discover_keys(settings: Settings, prefix: str) -> List[str]:
    """Returns unique keys from PREFIX and PREFIX1..N, in that order."""
    keys: List[str] = []
    for name in [prefix] + [f"{prefix}{i}" for i in range(1, MAX_KEYS_PER_PROVIDER + 1)]:
        value = settings.lookup(name)
        if value and value not in keys:
            keys.append(value)
    return keys


def build_deployments(settings: Settings) -> List[ProviderDeployment]:
    """The server's own deployments in GATEWAY_PROVIDER_ORDER, skipping unknown or keyless providers."""
    deployments: List[ProviderDeployment] = []
    for provider in settings.provider_order:
        spec = PROVIDERS.get(provider)
        if spec is None or spec.local:
            continue
        keys = [KeyAccess(id=str(i), secret=key)
                for i, key in enumerate(discover_keys(settings, spec.key_prefix), start=1)]
        model = settings.lookup(spec.model_setting)
        if keys and model:
            deployments += deployments_of(spec, keys, model, settings.lookup(spec.fallback_model_setting))
    return deployments


def local_base_url(address: str) -> Optional[str]:
    """The API root behind an address like "localhost:11434", or None unless it is on this computer."""
    address = address.strip()
    try:
        url = urlsplit(address if "://" in address else f"http://{address}")
        port = url.port
    except ValueError:
        return None
    if url.scheme not in ("http", "https") or url.hostname not in ("localhost", "127.0.0.1", "::1") or "@" in url.netloc:
        return None
    host = f"[{url.hostname}]" if ":" in url.hostname else url.hostname
    return f"{url.scheme}://{host}{f':{port}' if port else ''}/v1"
