"""
Pydantic Schemas for the co-writer: what a writer's browser sends with each request.
"""

from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, SecretStr, field_validator, model_validator

from src.app.gateway import MAX_KEYS_PER_PROVIDER, PROVIDERS

Task = Literal["chat", "lines", "rewrite", "read"]
Action = Literal["rewrite", "expand", "shorten", "describe", "tension", "emotion", "show", "dialogue"]
Provider = Literal[tuple(PROVIDERS)]
OnlineProvider = Literal[tuple(name for name, spec in PROVIDERS.items() if not spec.local)]


BAD_CHARACTER = "The key holds a character that can’t be used."


def _encodable(value: Optional[SecretStr]) -> Optional[SecretStr]:
    """Refuses a lone surrogate. Encoding one later raises an error that quotes the whole key."""
    if value is not None and any("\ud800" <= c <= "\udfff" for c in value.get_secret_value()):
        raise ValueError(BAD_CHARACTER)
    return value


class WriterKey(BaseModel):
    """One of the writer's API keys, plain or sealed. It is used for this request and never stored or logged."""
    id: str = Field(..., max_length=40, description="The browser's own name for this key")
    secret: Optional[SecretStr] = Field(None, min_length=1, max_length=500)
    sealed: Optional[SecretStr] = Field(None, min_length=1, max_length=3000, description="From /writer/seal")
    resting: Dict[str, float] = Field(
        default_factory=dict, max_length=20, description="Seconds left to rest, by model name or '*' for all")

    _check_characters = field_validator("secret", "sealed")(_encodable)

    @model_validator(mode="after")
    def _one_kind(self):
        if (self.secret is None) == (self.sealed is None):
            raise ValueError("Give either secret or sealed.")
        return self


class SealRequest(BaseModel):
    """A key to seal, so the browser can save it to the writer's account."""
    id: str = Field(..., max_length=40, description="The browser's own name for this key")
    provider: OnlineProvider
    secret: SecretStr = Field(..., max_length=500)

    _check_characters = field_validator("secret")(_encodable)

    @field_validator("secret")
    @classmethod
    def _stripped(cls, value: SecretStr) -> SecretStr:
        stripped = value.get_secret_value().strip()
        if not stripped:
            raise ValueError("The key is blank.")
        # It could never be sent to the AI, and once saved it would fail ahead of the writer's good keys.
        if any(c < " " or c == "\x7f" for c in stripped):
            raise ValueError(BAD_CHARACTER)
        return SecretStr(stripped)


class WriterAi(BaseModel):
    """One AI the writer has connected."""
    provider: Provider
    model: str = Field(..., min_length=1, max_length=200)
    backup: str = Field("", max_length=200, description="Tried when no key works on the main model")
    keys: List[WriterKey] = Field(default_factory=list, max_length=MAX_KEYS_PER_PROVIDER)
    address: str = Field("", max_length=200, description="Where a local AI listens, e.g. localhost:11434")


class Turn(BaseModel):
    """One earlier message in the chat."""
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=20_000)


class WriterRequest(BaseModel):
    """A piece of work for the co-writer."""
    task: Task
    ais: List[WriterAi] = Field(..., min_length=1, max_length=len(PROVIDERS), description="In the order to try them")
    context: str = Field("", max_length=400_000, description="The parts of the story the writer agreed to share")
    text: str = Field("", max_length=60_000, description="The question, or the passage to rewrite")
    action: Action = "rewrite"
    idea: str = Field("", max_length=500, description="Where the next lines should go")
    avoid: List[str] = Field(default_factory=list, max_length=10, description="Suggestions already turned down")
    history: List[Turn] = Field(default_factory=list, max_length=40)
