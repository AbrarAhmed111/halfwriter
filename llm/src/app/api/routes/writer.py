"""
Co-writer endpoints. `/stream` streams an answer from the writer's own AIs, using the keys in the request.
`/embed` turns pieces of a story into vectors, with the AI the writer chose for that.
`/seal` encrypts a key for a signed-in writer to save; `/stream` then takes it in that sealed form.

The reply of `/stream` is one JSON object per line:
  {"type": "failed", "provider", "key", "model", "reason", "state", "rest"}   a key failed, moving on
                                                    (and "outage": true when its whole AI can't be reached)
  {"type": "using", "provider", "key", "model"}                               this one is answering
  {"type": "text", "text"}                                                    the next piece of the answer
  {"type": "restart"}                                                         drop the text so far
  {"type": "read", "sent", "left", "tokens", "budget", "window"}              what this model was given of the story:
                                                    ids and token counts, and why the rest was left out
  {"type": "done", "cut", "usage"}                                            finished; cut = hit its length limit
  {"type": "error"}                                                           nothing could answer
"""

import json
import logging
from contextlib import aclosing
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

from fastapi import APIRouter, Header, HTTPException, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse

from src.app.core.accounts import AccountsUnavailable, NotSignedIn, writer_of
from src.app.core.config import get_settings
from src.app.core.sealing import CannotOpen, Sealer, SealingOff, get_sealer
from src.app.gateway import (
    PROVIDERS, Ask, EMBEDDERS, ErrorClassifier, Failed, Finished, GatewayUnavailableError, KeyAccess, LLMGateway, ProviderDeployment, Restart,
    TextDelta, Using, cost_of, counter, deployments_of, embed, facts_of, local_base_url,
)
from src.app.schemas.writer import EmbedRequest, SealRequest, WriterAi, WriterRequest
from src.app.services.writer_prompts import Prompt, fits, prompt_for

logger = logging.getLogger("CoWriter")
router = APIRouter(prefix="/writer", tags=["Co-writer"])


UNAVAILABLE = "Saved keys aren’t available right now."


async def signed_in_writer(authorization: Optional[str]) -> str:
    """The writer's id from the Authorization header, or a 401 or 503 that says nothing about why."""
    scheme, _, token = (authorization or "").partition(" ")
    try:
        if scheme.lower() != "bearer" or not token.strip():
            raise NotSignedIn
        # Off the event loop: fetching Supabase's public keys blocks.
        return await run_in_threadpool(writer_of, token.strip())
    except NotSignedIn:
        raise HTTPException(401, "Sign in again.", {"WWW-Authenticate": "Bearer"}) from None
    except AccountsUnavailable:
        raise HTTPException(503, UNAVAILABLE) from None


def sealer() -> Sealer:
    try:
        return get_sealer()
    except SealingOff:
        raise HTTPException(503, UNAVAILABLE) from None


def _failed(ai: WriterAi, key: str, reason: str, state: Optional[str], rest: Optional[int]) -> Dict[str, Any]:
    """A "failed" event for something that was never tried."""
    return {"type": "failed", "provider": ai.provider, "key": key, "model": ai.model, "reason": reason,
            "state": state, "rest": rest}


def deployments_for(ais: List[WriterAi], writer: Optional[str]) -> Tuple[List[ProviderDeployment],
                                                                        List[Dict[str, Any]]]:
    """
    Deployments for the writer's AIs, and a "failed" event for each AI or key this server can't use.
    `writer` is who is signed in; it is only needed for sealed keys.
    """
    deployments: List[ProviderDeployment] = []
    unusable: List[Dict[str, Any]] = []
    for ai in ais:
        spec = PROVIDERS[ai.provider]
        if not spec.local:
            keys = []
            for k in ai.keys:
                if k.sealed is None:
                    secret = k.secret.get_secret_value().strip()
                else:
                    try:
                        secret = get_sealer().open(writer, ai.provider, k.id, k.sealed.get_secret_value())
                    except CannotOpen:
                        unusable.append(_failed(ai, k.id, "unreadable_key", "wrong", None))
                        continue
                keys.append(KeyAccess(k.id, secret, k.resting))
            deployments += deployments_of(spec, keys, ai.model, ai.backup)
            continue
        # The address comes from the browser, so it may only ever point at this computer, and only
        # when this computer is the writer's own. Anything else would let it reach private services.
        base_url = local_base_url(ai.address)
        if base_url and get_settings().local_ai_allowed:
            deployments += deployments_of(spec, [KeyAccess("", "local")], ai.model, ai.backup, base_url)
        else:
            unusable.append(_failed(
                ai, "", "bad_address" if get_settings().local_ai_allowed else "local_off", None, 0))
    return deployments, unusable


def _who(deployment: ProviderDeployment) -> Dict[str, str]:
    return {"provider": deployment.provider, "key": deployment.key_id, "model": deployment.default_model}


def _size(prompt: Prompt, count) -> int:
    return sum(count(s) for s in prompt.system) + sum(count(m["content"]) for m in prompt.messages)


def usage_of(request: WriterRequest, event: Finished, prompt: Prompt, count) -> Dict[str, Any]:
    """What the answer took. Also teaches the counter, which would drift from the provider's own count otherwise."""
    model, used = event.deployment, event.usage
    estimated = _size(prompt, count)
    if used.get("prompt_tokens"):
        counter.learn(model.provider, model.default_model, estimated, used["prompt_tokens"])
    story = prompt.fitted.tokens if prompt.fitted else 0
    # Against sending the whole story each time, or as much of it as this model could have read.
    window = facts_of(model.provider, model.default_model).window
    whole = min(count("x" * min(request.whole, 4_000_000)), window)
    return {
        "input": used.get("prompt_tokens") or estimated,
        "output": used.get("completion_tokens", 0),
        "cached": used.get("cached_tokens", 0),
        "written": used.get("cache_write_tokens", 0),
        "context": story,
        "saved": max(0, whole - story) if prompt.fitted else 0,
        "cost": cost_of(model.default_model, used) if used else None,
    }


# Seconds without a word before an AI that reads closely is given up on.
SLOW = 120.0


async def events(request: WriterRequest, writer: Optional[str]) -> AsyncIterator[Dict[str, Any]]:
    deployments, unusable = deployments_for(request.ais, writer)
    for event in unusable:
        yield event
    # A model that can't hold the whole text would have to be sent half of it, so it isn't asked.
    small = [d for d in deployments if not fits(
        request, lambda text, d=d: counter.count(d.provider, d.default_model, text),
        facts_of(d.provider, d.default_model).window)]
    for deployment in small:
        yield {"type": "failed", **_who(deployment), "reason": "bad_request", "state": None, "rest": 0}
    deployments = [d for d in deployments if d not in small]
    asked: Dict[str, Any] = {}

    def ask_for(deployment: ProviderDeployment) -> Ask:
        """Written for this one model: how much it can read, and how it counts."""
        provider, model = deployment.provider, deployment.default_model

        def count(text: str) -> int:
            return counter.count(provider, model, text)

        prompt = prompt_for(request, count, facts_of(provider, model).window)
        asked.update(prompt=prompt, count=count)
        return Ask(prompt.system, prompt.messages, prompt.max_tokens, prompt.effort)

    # An editor who thinks before the first word would be taken for one that is gone, and rested for nothing.
    patience = SLOW if request.task in ("edit", "draft", "verify", "conflicts", "notice", "review", "scene") else 0
    gateway = LLMGateway(deployments, timeout=max(patience, get_settings().GATEWAY_TIMEOUT_SECONDS))
    try:
        async with aclosing(gateway.stream(ask_for=ask_for)) as stream:
            async for event in stream:
                if isinstance(event, TextDelta):
                    yield {"type": "text", "text": event.text}
                elif isinstance(event, Using):
                    # An answer that breaks off or is stopped is billed too, and no provider says how much it took.
                    yield {"type": "using", **_who(event.deployment), "input": _size(asked["prompt"], asked["count"])}
                    fitted = asked["prompt"].fitted
                    if fitted and (fitted.sent or fitted.left):
                        model = event.deployment
                        yield {"type": "read", "sent": fitted.sent, "left": fitted.left, "tokens": fitted.tokens,
                               "budget": fitted.budget, "window": facts_of(model.provider, model.default_model).window}
                elif isinstance(event, Failed):
                    yield {"type": "failed", **_who(event.deployment), "reason": event.reason, "state": event.state,
                           "rest": event.rest, **({"outage": True} if event.outage else {})}
                elif isinstance(event, Restart):
                    yield {"type": "restart"}
                elif isinstance(event, Finished):
                    yield {"type": "done", "cut": event.cut,
                           "usage": usage_of(request, event, asked["prompt"], asked["count"])}
    except GatewayUnavailableError:
        yield {"type": "error"}


@router.post("/seal", summary="Encrypt a key so it can be saved to the writer's account")
async def seal_endpoint(request: SealRequest, response: Response,
                        authorization: Optional[str] = Header(None)) -> Dict[str, str]:
    writer = await signed_in_writer(authorization)
    seals = sealer()
    secret = request.secret.get_secret_value()
    response.headers["Cache-Control"] = "no-store"
    return {"sealed": seals.seal(writer, request.provider, request.id, secret),
            "fingerprint": seals.fingerprint(writer, request.provider, secret)}


@router.post("/embed", summary="Turn pieces of a story into vectors, to search them by meaning")
async def embed_endpoint(request: EmbedRequest, response: Response,
                         authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    writer = None
    if not PROVIDERS[request.ai.provider].local and any(k.sealed is not None for k in request.ai.keys):
        writer = await signed_in_writer(authorization)
        sealer()
    response.headers["Cache-Control"] = "no-store"
    # The model that writes can't do this, and the browser has no reason to know which one can.
    ai = request.ai.model_copy(update={"model": EMBEDDERS[request.ai.provider].model, "backup": ""})
    deployments, failures = deployments_for([ai], writer)
    # A key may rest for writing and still be free for this: providers count each model on its own.
    for deployment in deployments:
        try:
            vectors, tokens = await embed(deployment, request.texts, request.purpose,
                                          get_settings().GATEWAY_TIMEOUT_SECONDS)
        except Exception as error:
            reason = ErrorClassifier.classify(error)
            effect = ErrorClassifier.effect(reason)
            # Never the provider's own words: they can repeat the key or the text.
            logger.warning(f"Embedding with {deployment.name} failed: {reason} [{type(error).__name__}]")
            failures.append({"type": "failed", **_who(deployment), "reason": reason, "state": effect.state,
                             "rest": effect.rest})
            if effect.skip in ("provider", "model"):
                break
            continue
        if tokens is None:
            tokens = sum(counter.count(deployment.provider, deployment.default_model, t) for t in request.texts)
        return {"model": f"{deployment.provider}/{deployment.default_model}", "vectors": vectors, "tokens": tokens,
                "failures": failures}
    return {"model": None, "vectors": [], "tokens": 0, "failures": failures}


@router.post("/stream", summary="Write with the writer's own AI keys")
async def stream_endpoint(request: WriterRequest,
                          authorization: Optional[str] = Header(None)) -> StreamingResponse:
    writer = None
    # Checked before the reply starts, so that 401 and 503 are real statuses. Local AIs ignore keys.
    if any(k.sealed is not None for ai in request.ais if not PROVIDERS[ai.provider].local for k in ai.keys):
        writer = await signed_in_writer(authorization)
        sealer()

    async def lines() -> AsyncIterator[str]:
        async with aclosing(events(request, writer)) as stream:
            async for event in stream:
                yield json.dumps(event) + "\n"

    # Proxies that buffer would hold the words back until the end.
    return StreamingResponse(lines(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
