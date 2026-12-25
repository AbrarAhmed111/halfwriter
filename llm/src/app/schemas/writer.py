"""
Pydantic Schemas for the co-writer: what a writer's browser sends with each request.
"""

from typing import Dict, List, Literal

from pydantic import BaseModel, Field, SecretStr

from src.app.gateway import MAX_KEYS_PER_PROVIDER, PROVIDERS

Task = Literal["chat", "lines", "rewrite"]
Action = Literal["rewrite", "expand", "shorten", "describe", "tension", "emotion", "show", "dialogue"]
Provider = Literal[tuple(PROVIDERS)]


class WriterKey(BaseModel):
    """One of the writer's API keys. It is used for this request and never stored or logged."""
    id: str = Field(..., max_length=40, description="The browser's own name for this key")
    secret: SecretStr = Field(..., min_length=1, max_length=500)
    resting: Dict[str, float] = Field(
        default_factory=dict, max_length=20, description="Seconds left to rest, by model name or '*' for all")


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
