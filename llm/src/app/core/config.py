"""
Application Configuration.
Loads validated environment variables with sensible defaults using Pydantic Settings.

Provider API keys are not declared here: the gateway discovers any number of numbered keys
(e.g. GROQ_API_KEY1..N) through `Settings.lookup`.
"""

import os
from functools import lru_cache
from typing import List, Optional
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Global configuration settings."""

    # Application
    APP_NAME: str = "LLM RAG Starter"
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    # CORS Whitelist (comma-separated strings)
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    # The header that says who a request is really from. Only name one that your host always writes itself, or anyone
    # could make up addresses to get around the limits. On Vercel: x-vercel-forwarded-for. Empty: the connection's own.
    CLIENT_ADDRESS_HEADER: str = ""

    # Assistant Identity
    ASSISTANT_NAME: str = "AI Knowledge Assistant"

    # RAG Knowledge Base Configuration
    KNOWLEDGE_BASE_PATH: str = "knowledge/documents"
    RAG_TOP_K: int = 3
    RAG_CHUNK_SIZE: int = 600
    RAG_CHUNK_OVERLAP: int = 100

    # Gateway
    # Most keys and models to try for one answer. 0: until nothing is left to try.
    GATEWAY_MAX_ATTEMPTS: int = 0
    GATEWAY_TIMEOUT_SECONDS: float = 30.0
    # Comma-separated provider names, tried in this order.
    GATEWAY_PROVIDER_ORDER: str = "gemini,groq,openai,anthropic,mistral,cerebras,cohere,openrouter"
    GATEWAY_DISABLED_PROVIDERS: str = ""

    # Lets writers use Ollama and LM Studio, which this server reaches at its own localhost. Unset: only while
    # ENVIRONMENT=development. Leave it off on a shared server, where localhost isn't the writer's computer.
    ALLOW_LOCAL_AI: Optional[bool] = None

    # Tokens a model on the writer's own computer is trusted to read. Ollama's own default is about this much, and
    # it silently drops what is over. Raise it together with OLLAMA_CONTEXT_LENGTH.
    LOCAL_CONTEXT_TOKENS: int = 4096
    # Prices for models that gateway/models.py doesn't list, as JSON. See there.
    MODEL_PRICING_JSON: str = ""

    # Saving writers' keys to their accounts. SEAL_KEYS encrypts them: see core/sealing.py.
    SUPABASE_URL: str = ""
    SEAL_KEYS: SecretStr = SecretStr("")

    # Deleting accounts. This key can read and change everything in the project, so it belongs nowhere but here.
    SUPABASE_SECRET_KEY: SecretStr = SecretStr("")

    # Provider models (keys are discovered dynamically, see gateway/providers.py)
    GEMINI_MODEL: str = "gemini-2.5-flash-lite"
    GEMINI_FALLBACK_MODEL: str = "gemini-3.5-flash-lite"
    GROQ_MODEL: str = "openai/gpt-oss-20b"
    GROQ_FALLBACK_MODEL: str = "openai/gpt-oss-120b"
    OPENAI_MODEL: str = "gpt-4o-mini"
    OPENAI_FALLBACK_MODEL: str = "gpt-6-luna"
    ANTHROPIC_MODEL: str = "claude-opus-5-6"
    ANTHROPIC_FALLBACK_MODEL: str = "claude-sonnet-5-6"
    MISTRAL_MODEL: str = "mistral-small-latest"
    MISTRAL_FALLBACK_MODEL: str = ""
    CEREBRAS_MODEL: str = "qwen-3.8-27b"
    CEREBRAS_FALLBACK_MODEL: str = ""
    COHERE_MODEL: str = "command-a-03-2025"
    COHERE_FALLBACK_MODEL: str = ""
    OPENROUTER_MODEL: str = "openrouter/auto"
    OPENROUTER_FALLBACK_MODEL: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="allow",
    )

    def __repr_args__(self):
        """Never let keys or secrets reach logs or tracebacks: show declared fields only."""
        for name in type(self).model_fields:
            yield name, getattr(self, name)

    def lookup(self, name: str) -> Optional[str]:
        """
        Reads a setting that may not be declared on the model, such as a numbered provider key.
        Checks declared fields, process env, then extra .env entries.
        """
        value = getattr(self, name, None) if name in type(self).model_fields else None
        if value in (None, ""):
            value = os.environ.get(name)
        if value in (None, "") and self.model_extra:
            value = self.model_extra.get(name) or self.model_extra.get(name.lower())
        if value is None:
            return None
        return str(value).strip() or None

    @property
    def provider_order(self) -> List[str]:
        disabled = {p.strip().lower() for p in self.GATEWAY_DISABLED_PROVIDERS.split(",") if p.strip()}
        order = [p.strip().lower() for p in self.GATEWAY_PROVIDER_ORDER.split(",") if p.strip()]
        return [p for p in order if p not in disabled]

    @property
    def local_ai_allowed(self) -> bool:
        if self.ALLOW_LOCAL_AI is None:
            return self.ENVIRONMENT == "development"
        return self.ALLOW_LOCAL_AI

    @property
    def resolved_knowledge_path(self) -> str:
        """Resolves knowledge base path whether executed from project root or parent."""
        from pathlib import Path
        p = Path(self.KNOWLEDGE_BASE_PATH)
        if p.is_absolute() and p.exists():
            return str(p)

        # Resolve relative to starter project root (app/../knowledge/documents)
        project_root = Path(__file__).resolve().parent.parent.parent
        candidate = project_root / p
        if candidate.exists():
            return str(candidate)
        return str(p)

    @property
    def allowed_origins_list(self) -> List[str]:
        """Convert comma-separated origins string into a trimmed list."""
        if not self.ALLOWED_ORIGINS:
            return ["*"]
        return [origin.strip() for origin in self.ALLOWED_ORIGINS.split(",") if origin.strip()]


@lru_cache()
def get_settings() -> Settings:
    """Singleton getter for cached configuration settings."""
    return Settings()
