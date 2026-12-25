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
from typing import AsyncIterator, Dict, List, Optional

import openai

from .deployment import ProviderDeployment

# Claude counts its thinking against this limit, so it needs far more than the text itself.
ANTHROPIC_MAX_TOKENS = 16000
# Mistral reports usage without being asked, and its API refuses fields it doesn't know.
NO_STREAM_OPTIONS = {"mistral"}
# Newer OpenAI models refuse the older field name. Other providers know only the older one.
MAX_COMPLETION_TOKENS = {"openai"}


def load_anthropic():
    """
    The Anthropic SDK is thousands of small files and can take many seconds to import, so it is
    loaded off the main thread: at startup for the server, or by the first request that needs it.
    """
    return importlib.import_module("anthropic")


@dataclass
class Chunk:
    text: str = ""
    usage: Dict[str, int] = field(default_factory=dict)
    cut: bool = False  # The answer hit its length limit


class RefusalError(Exception):
    """The model declined the request; the gateway falls back to another model."""


def _usage(prompt: Optional[int], completion: Optional[int]) -> Dict[str, int]:
    prompt, completion = prompt or 0, completion or 0
    return {"prompt_tokens": prompt, "completion_tokens": completion, "total_tokens": prompt + completion}


async def stream_completion(
    deployment: ProviderDeployment,
    system: str,
    messages: List[Dict[str, str]],
    temperature: Optional[float],
    max_tokens: Optional[int],
    timeout: float,
) -> AsyncIterator[Chunk]:
    """Streams one completion. Closing the iterator early closes the connection, which stops the bill."""
    adapter = _stream_anthropic if deployment.kind == "anthropic" else _stream_openai_compatible
    thinking = _ThinkingFilter()
    async with aclosing(adapter(deployment, system, messages, temperature, max_tokens, timeout)) as chunks:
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
                    yield Chunk(usage=_usage(part.usage.prompt_tokens, part.usage.completion_tokens))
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
    deployment: ProviderDeployment, system: str, messages: List[Dict[str, str]],
    temperature: Optional[float], max_tokens: Optional[int], timeout: float,
) -> AsyncIterator[Chunk]:
    anthropic = await asyncio.to_thread(load_anthropic)
    # Current Claude models reject sampling parameters, so temperature isn't passed on.
    async with anthropic.AsyncAnthropic(
        api_key=deployment.api_key, base_url=deployment.base_url, timeout=timeout, max_retries=0
    ) as client:
        async with client.messages.stream(
            model=deployment.default_model,
            max_tokens=max(max_tokens or 0, ANTHROPIC_MAX_TOKENS),
            system=system,
            messages=messages,
        ) as stream:
            async for text in stream.text_stream:
                yield Chunk(text=text)
            message = await stream.get_final_message()
    if message.stop_reason is None:
        raise ConnectionError("The answer stopped before its end")
    if message.stop_reason == "refusal":
        raise RefusalError("refusal")
    yield Chunk(usage=_usage(message.usage.input_tokens, message.usage.output_tokens),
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
