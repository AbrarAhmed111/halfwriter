"""
Pydantic Schemas for the co-writer: what a writer's browser sends with each request.
"""

from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, SecretStr, field_validator, model_validator

from src.app.gateway import EMBEDDERS, MAX_KEYS_PER_PROVIDER, PROVIDERS

Task = Literal["chat", "lines", "draft", "rewrite", "read", "plan", "check", "summary", "bible", "match", "veil", "sift", "compare", "told", "conflicts",
               "edit", "verify", "notice", "meet", "leak", "review", "scene"]
Mode = Literal["proofread", "copy", "line", "deep", "develop"]
Action = Literal["polish", "rewrite", "expand", "shorten", "describe", "tension", "emotion", "show", "dialogue"]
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


class Piece(BaseModel):
    """One thing the story remembers, and how much it matters to this piece of work."""
    id: str = Field(..., max_length=200)
    name: str = Field(..., max_length=400)
    text: str = Field(..., min_length=1, max_length=120_000)
    brief: str = Field("", max_length=4_000, description="Sent instead when the whole text doesn't fit")
    tier: Literal["story", "scene", "found"] = Field(
        "found", description="How long it stays the same: across the story, across the scene, or only this once")
    score: float = Field(0, ge=0, le=1, description="How relevant it is")
    must: bool = Field(False, description="The work can't be done well without it")


class EmbedRequest(BaseModel):
    """Texts to turn into vectors, by the one AI the writer chose for it."""
    ai: "WriterAi"
    texts: List[str] = Field(..., min_length=1, max_length=32)
    purpose: Literal["query", "passage"] = "passage"

    @field_validator("ai")
    @classmethod
    def _can_embed(cls, value: "WriterAi") -> "WriterAi":
        if value.provider not in EMBEDDERS:
            raise ValueError("This AI can’t do that.")
        return value

    @field_validator("texts")
    @classmethod
    def _fit(cls, value: List[str]) -> List[str]:
        if any(not t.strip() or len(t) > 20_000 for t in value):
            raise ValueError("A text is empty or too long.")
        return value


class WriterRequest(BaseModel):
    """A piece of work for the co-writer."""
    task: Task
    ais: List[WriterAi] = Field(..., min_length=1, max_length=len(PROVIDERS), description="In the order to try them")
    context: str = Field("", max_length=400_000, description="The text to work on, for `read`, `bible`, `match`, `veil`, `sift`, `compare`, `told`, `conflicts`, `verify`, `notice`, `review` and `scene`; for `edit`, the text right before the passage; for `draft`, what it has written so far; for `meet`, who the character is and how it stands with them")
    pieces: List[Piece] = Field(
        default_factory=list, max_length=300, description="What the writer agreed to share of what the story remembers")
    whole: int = Field(0, ge=0, description="Letters in the whole story and its notes, to say how much was left out")
    text: str = Field("", max_length=60_000, description="The question, or the passage to rewrite")
    action: Action = "rewrite"
    mode: Mode = Field("proofread", description="How far an `edit` may go")
    idea: str = Field("", max_length=2_000, description="Where the next lines should go, or what the author asks of an edit or a draft")
    asked: bool = Field(False, description="The author wants an `edit` to change the story itself, the way `idea` says")
    pages: bool = Field(False, description="The browser can show changes to the pages that a `chat` asks for")
    tells: bool = Field(False, description="The browser can ask the author whether to save what they told in a `chat` or `plan`")
    writes: bool = Field(False, description="The browser can have new text written that a `chat` or `plan` asks for")
    avoid: List[str] = Field(default_factory=list, max_length=10, description="Suggestions already turned down")
    history: List[Turn] = Field(default_factory=list, max_length=60)
