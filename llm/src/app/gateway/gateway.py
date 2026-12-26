"""
LLM Gateway Layer.
Streams an answer from the first deployment that can give one, moving across keys, models and
providers as they fail.

- The server's own gateway is built from settings and remembers cooldowns between requests.
- A writer's gateway is built from the keys in their request and forgotten after it. What
  happened to each key goes back to their browser, which remembers it instead.
"""

import logging
import time
from contextlib import aclosing
from dataclasses import dataclass, field
from typing import AsyncIterator, Callable, Dict, List, Optional, Union

from .adapters import System, stream_completion
from .deployment import ProviderDeployment
from .error_classifier import ErrorClassifier, InvalidOutputError
from .status import ProviderStatusEvent
from .waits import stated_wait

logger = logging.getLogger("LLMGateway")


class GatewayUnavailableError(RuntimeError):
    """No deployment could produce an answer."""


@dataclass
class Failed:
    """A deployment failed and the gateway is moving on."""
    deployment: ProviderDeployment
    reason: str
    state: Optional[str]
    rest: Optional[float]
    outage: bool = False  # The whole provider is unreachable, not only this key


@dataclass
class Using:
    """This deployment has started answering."""
    deployment: ProviderDeployment


@dataclass
class TextDelta:
    text: str


@dataclass
class Restart:
    """The answer broke off. Drop its text: the next one starts from the beginning."""


@dataclass
class Finished:
    deployment: ProviderDeployment
    usage: Dict[str, int]
    cut: bool


@dataclass
class Ask:
    """One request, written for the model that will read it."""
    system: System
    messages: List[Dict[str, str]]
    max_tokens: Optional[int] = None
    effort: Optional[str] = None


Event = Union[Failed, Using, TextDelta, Restart, Finished]


@dataclass
class GatewayResult:
    text: str
    provider: str
    model: str
    usage: Dict[str, int]
    status_events: List[ProviderStatusEvent] = field(default_factory=list)


class LLMGateway:
    """
    Manages provider deployments, ordered fallback, and status events.
    Decouples the application layer from specific LLM providers.
    """

    def __init__(self, deployments: List[ProviderDeployment], max_attempts: Optional[int] = None,
                 timeout: float = 30.0):
        self.deployments = deployments
        self.max_attempts = max_attempts or None  # None or 0: until nothing is left to try
        self.timeout = timeout

    def get_available_deployments(self) -> List[ProviderDeployment]:
        """Returns deployments that are configured and not in cooldown."""
        return [d for d in self.deployments if d.is_available]

    def _queue(self) -> List[ProviderDeployment]:
        """Whatever is ready, in order, then whatever is resting, soonest first, as a last resort."""
        resting = [d for d in self.deployments if not d.is_available and not d.is_permanently_disabled]
        return self.get_available_deployments() + sorted(resting, key=lambda d: d.cooldown_until)

    async def stream(
        self,
        system: System = "",
        messages: Optional[List[Dict[str, str]]] = None,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
        ask_for: Optional[Callable[[ProviderDeployment], Ask]] = None,
    ) -> AsyncIterator[Event]:
        """
        Streams one answer with automatic fallback. Raises GatewayUnavailableError when every
        deployment has failed. `ask_for` writes the request anew for each deployment, because a
        backup model may read far less than the one it stands in for.
        """
        same = Ask(system, messages or [], max_tokens)
        queue = self._queue()
        attempts = 0
        while queue and (self.max_attempts is None or attempts < self.max_attempts):
            deployment = queue.pop(0)
            attempts += 1
            started = False
            usage: Dict[str, int] = {}
            cut = False
            began = time.monotonic()
            ask = ask_for(deployment) if ask_for else same
            try:
                async with aclosing(stream_completion(
                    deployment, ask.system, ask.messages, temperature, ask.max_tokens,
                    deployment.timeout or self.timeout, ask.effort
                )) as chunks:
                    async for chunk in chunks:
                        usage = chunk.usage or usage
                        cut = cut or chunk.cut
                        text = chunk.text if started else chunk.text.lstrip()
                        if not text:
                            continue
                        if not started:
                            started = True
                            yield Using(deployment)
                        yield TextDelta(text)
                if not started:
                    raise InvalidOutputError("The answer had no text")
            except Exception as error:
                reason = ErrorClassifier.classify(error)
                effect = ErrorClassifier.effect(reason)
                # An answer that broke off proves the provider is reachable, so its other keys stay in.
                skip = "deployment" if started and effect.skip == "provider" else effect.skip
                rest = stated_wait(error, reason, deployment.provider) or effect.rest
                if effect.state is not None:
                    self._sideline(deployment, reason, rest, skip)
                queue = [d for d in queue if not _shares(d, deployment, skip)]
                # The provider's own message can repeat the key or the prompt, so it stays out of the log.
                logger.warning(
                    f"⚠️ {deployment.name} ({deployment.default_model}) failed: {reason} "
                    f"[{type(error).__name__}, status {getattr(error, 'status_code', None)}]"
                )
                if started:
                    yield Restart()
                yield Failed(deployment, reason, effect.state, rest, outage=skip == "provider")
                continue

            deployment.mark_available()
            logger.info(
                f"✅ {deployment.name} ({deployment.default_model}) answered in "
                f"{int((time.monotonic() - began) * 1000)}ms | {usage.get('total_tokens', 0)} tokens"
            )
            yield Finished(deployment, usage, cut)
            return

        logger.error(f"❌ No provider could answer after {attempts} attempts.")
        raise GatewayUnavailableError("No LLM provider could answer. They are out of quota, unreachable or not set up.")

    def _sideline(self, failed: ProviderDeployment, reason: str, rest: Optional[float], skip: str) -> None:
        """
        Keeps a failed deployment out of later requests, with everything that shares its empty or wrong key,
        or its unreachable provider.
        """
        for deployment in self.deployments:
            if deployment is not failed and not _shares(deployment, failed, skip):
                continue
            if deployment.is_permanently_disabled:
                continue
            if rest is None:
                deployment.mark_disabled(reason)
            # What rests along may already be resting longer, for a reason of its own.
            elif deployment is failed or deployment.cooldown_until < time.time() + rest:
                deployment.mark_cooldown(rest, reason)

    async def generate(
        self,
        system: str,
        messages: List[Dict[str, str]],
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> GatewayResult:
        """The same as `stream`, for callers that want the whole answer at once."""
        text = ""
        events: List[ProviderStatusEvent] = []
        async with aclosing(self.stream(system, messages, temperature, max_tokens)) as stream:
            async for event in stream:
                if isinstance(event, TextDelta):
                    text += event.text
                elif isinstance(event, Restart):
                    text = ""
                elif isinstance(event, Failed):
                    events.append(_status("fallback", event.deployment,
                                          f"failed ({event.reason}). Switching to another provider..."))
                elif isinstance(event, Finished):
                    if events:
                        events.append(_status("switched", event.deployment, "answered instead."))
                    return GatewayResult(text, event.deployment.name, event.deployment.default_model, event.usage,
                                         events)
        raise GatewayUnavailableError("The answer never finished")


def _status(status: str, deployment: ProviderDeployment, what: str) -> ProviderStatusEvent:
    return ProviderStatusEvent(type="provider_status", status=status, message=f"{deployment.name} {what}",
                               provider=deployment.name)


def _shares(a: ProviderDeployment, b: ProviderDeployment, what: str) -> bool:
    if a.provider != b.provider:
        return False
    return {
        "provider": True,
        "key": a.api_key == b.api_key,
        "model": a.default_model == b.default_model,
        "deployment": False,
    }[what]
