"""
Provider Adapters.
Each adapter streams one chat completion from one deployment as text pieces plus usage.

- OpenAI-compatible providers (Gemini, Groq, OpenAI, Mistral, Cerebras, Cohere, OpenRouter,
  Ollama, LM Studio) go through the official `openai` SDK with a custom base URL.
- Anthropic goes through the official `anthropic` SDK.

A client lives for one call. Reusing them would keep writers' keys in the server's memory.
SDK retries are off: a failed key should hand over to the next one, not be tried again.
"""

import asyncio
import importlib
from contextlib import aclosing
from dataclasses import dataclass, field
from typing import Any, AsyncIterator, Dict, List, Optional, Union

import openai

from .deployment import ProviderDeployment

# Claude counts its thinking against this limit, so it needs far more than the text itself.
ANTHROPIC_MAX_TOKENS = 16000
# Mistral reports usage without being asked, and its API refuses fields it doesn't know.
NO_STREAM_OPTIONS = {"mistral"}
# How hard Claude thinks is billed as output. Older models refuse the setting.
EFFORT_MODELS = ("claude-opus-5", "claude-sonnet-5", "claude-haiku-5", "claude-fable-5")
# Newer OpenAI models refuse the older field name. Other providers know only the older one.
MAX_COMPLETION_TOKENS = {"openai"}


def load_anthropic():
    """
    The Anthropic SDK is thousands of small files and can take many seconds to import, so it is
    loaded off the main thread: at startup for the server, or by the first request that needs it.
    """
    return importlib.import_module("anthropic")


# Instructions, or sections of them. Sections go from what changes least to what changes most, so that a provider
# can reuse the start of one request in the next.
System = Union[str, List[str]]
# Tells Claude to keep everything up to here ready for a few minutes. It takes at most four of these.
AGAIN: Dict[str, Any] = {"cache_control": {"type": "ephemeral"}}


@dataclass
class Chunk:
    text: str = ""
    usage: Dict[str, int] = field(default_factory=dict)
    cut: bool = False  # The answer hit its length limit


class RefusalError(Exception):
    """The model declined the request; the gateway falls back to another model."""


def _usage(prompt: Optional[int], completion: Optional[int], cached: Optional[int] = 0,
           written: Optional[int] = 0) -> Dict[str, int]:
    """`prompt` is everything that was sent. The cached and newly cached parts are counted in it."""
    prompt, completion = prompt or 0, completion or 0
    return {"prompt_tokens": prompt, "completion_tokens": completion, "total_tokens": prompt + completion,
            "cached_tokens": cached or 0, "cache_write_tokens": written or 0}


def _text_of(system: System) -> str:
    return system if isinstance(system, str) else "\n\n".join(filter(None, system))


def _claude_system(system: System) -> Union[str, List[Dict[str, Any]]]:
    """
    Marks the end of every section but the last, which is new each time. An empty last one says that all the others
    will be sent again. Short ones simply aren't cached.
    """
    if isinstance(system, str):
        return system
    return [{"type": "text", "text": s, **(AGAIN if i < len(system) - 1 else {})} for i, s in enumerate(system) if s]


def _claude_messages(messages: List[Dict[str, str]]) -> List[Dict[str, Any]]:
    """Marks the end of what was said before. The next question comes after the same words, so they are read once."""
    if len(messages) < 2:
        return messages
    *earlier, last, now = messages
    return [*earlier, {**last, "content": [{"type": "text", "text": last["content"], **AGAIN}]}, now]


async def stream_completion(
    deployment: ProviderDeployment,
    system: System,
    messages: List[Dict[str, str]],
    temperature: Optional[float],
    max_tokens: Optional[int],
    timeout: float,
    effort: Optional[str] = None,
) -> AsyncIterator[Chunk]:
    """Streams one completion. Closing the iterator early closes the connection, which stops the bill."""
    if deployment.kind == "anthropic":
        stream = _stream_anthropic(deployment, system, messages, max_tokens, timeout, effort)
    else:
        stream = _stream_openai_compatible(deployment, _text_of(system), messages, temperature, max_tokens, timeout)
    thinking = _ThinkingFilter()
    async with aclosing(stream) as chunks:
        async for chunk in chunks:
            chunk.text = thinking.feed(chunk.text)
            yield chunk
    yield Chunk(text=thinking.rest())


async def _stream_openai_compatible(
    deployment: ProviderDeployment, system: str, messages: List[Dict[str, str]],
    temperature: Optional[float], max_tokens: Optional[int], timeout: float,
) -> AsyncIterator[Chunk]:
    extra: Dict[str, object] = {}
    if temperature is not None:
        extra["temperature"] = temperature
    if max_tokens is not None:
        extra["max_completion_tokens" if deployment.provider in MAX_COMPLETION_TOKENS else "max_tokens"] = max_tokens
    if deployment.provider not in NO_STREAM_OPTIONS:
        extra["stream_options"] = {"include_usage": True}

    async with openai.AsyncOpenAI(
        api_key=deployment.api_key, base_url=deployment.base_url, timeout=timeout, max_retries=0
    ) as client:
        stream = await client.chat.completions.create(
            model=deployment.default_model,
            messages=[{"role": "system", "content": system}, *messages],
            stream=True,
            **extra,
        )
        finished = False
        async with stream:
            async for part in stream:
                if part.usage:
                    details = getattr(part.usage, "prompt_tokens_details", None)
                    yield Chunk(usage=_usage(part.usage.prompt_tokens, part.usage.completion_tokens,
                                             getattr(details, "cached_tokens", 0)))
                if not part.choices:
                    continue
                choice = part.choices[0]
                if choice.finish_reason == "content_filter":
                    raise RefusalError("content_filter")
                finished = finished or bool(choice.finish_reason)
                yield Chunk(text=choice.delta.content or "", cut=choice.finish_reason == "length")
        if not finished:
            raise ConnectionError("The answer stopped before its end")


async def _stream_anthropic(
    deployment: ProviderDeployment, system: System, messages: List[Dict[str, str]],
    max_tokens: Optional[int], timeout: float, effort: Optional[str],
) -> AsyncIterator[Chunk]:
    anthropic = await asyncio.to_thread(load_anthropic)
    # Current Claude models reject sampling parameters, so there is no temperature here.
    extra: Dict[str, Any] = {}
    if effort and deployment.default_model.startswith(EFFORT_MODELS):
        extra["output_config"] = {"effort": effort}
    async with anthropic.AsyncAnthropic(
        api_key=deployment.api_key, base_url=deployment.base_url, timeout=timeout, max_retries=0
    ) as client:
        async with client.messages.stream(
            model=deployment.default_model,
            max_tokens=max(max_tokens or 0, ANTHROPIC_MAX_TOKENS),
            system=_claude_system(system),
            messages=_claude_messages(messages),
            **extra,
        ) as stream:
            async for text in stream.text_stream:
                yield Chunk(text=text)
            message = await stream.get_final_message()
    if message.stop_reason is None:
        raise ConnectionError("The answer stopped before its end")
    if message.stop_reason == "refusal":
        raise RefusalError("refusal")
    used = message.usage
    cached, written = used.cache_read_input_tokens or 0, used.cache_creation_input_tokens or 0
    # Claude counts only what it had to read afresh as input.
    yield Chunk(usage=_usage(used.input_tokens + cached + written, used.output_tokens, cached, written),
                cut=message.stop_reason == "max_tokens")


class _ThinkingFilter:
    """Drops a leading <think>...</think> block. Some open models send their reasoning as part of the answer."""

    OPEN, CLOSE = "<think>", "</think>"

    def __init__(self):
        self.held = ""
        self.state = "start"  # start -> thinking -> open, or start -> open

    def feed(self, text: str) -> str:
        if self.state == "open":
            return text
        self.held += text
        if self.state == "start":
            seen = self.held.lstrip()
            if not seen or (len(seen) < len(self.OPEN) and self.OPEN.startswith(seen)):
                return ""
            self.state = "thinking" if seen.startswith(self.OPEN) else "open"
        if self.state == "thinking":
            _, found, after = self.held.partition(self.CLOSE)
            if not found:
                return ""
            self.state, self.held = "open", after
        out, self.held = self.held, ""
        return out

    def rest(self) -> str:
        """What was held back in case a tag was coming, once it is clear that none is."""
        return self.held if self.state == "start" else ""
