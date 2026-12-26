"""
Co-writer endpoints. `/stream` streams an answer from the writer's own AIs, using the keys in the request.
`/seal` encrypts a key for a signed-in writer to save; `/stream` then takes it in that sealed form.

The reply of `/stream` is one JSON object per line:
  {"type": "failed", "provider", "key", "model", "reason", "state", "rest"}   a key failed, moving on
                                                    (and "outage": true when its whole AI can't be reached)
  {"type": "using", "provider", "key", "model"}                               this one is answering
  {"type": "text", "text"}                                                    the next piece of the answer
  {"type": "restart"}                                                         drop the text so far
  {"type": "done", "cut"}                                                     finished; cut = hit its length limit
  {"type": "error"}                                                           nothing could answer
"""

import json
from contextlib import aclosing
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

from fastapi import APIRouter, Header, HTTPException, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse

from src.app.core.accounts import AccountsUnavailable, NotSignedIn, writer_of
from src.app.core.config import get_settings
from src.app.core.sealing import CannotOpen, Sealer, SealingOff, get_sealer
from src.app.gateway import (
    PROVIDERS, Failed, Finished, GatewayUnavailableError, KeyAccess, LLMGateway, ProviderDeployment, Restart,
    TextDelta, Using, deployments_of, local_base_url,
)
from src.app.schemas.writer import SealRequest, WriterAi, WriterRequest
from src.app.services.writer_prompts import prompt_for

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


async def events(request: WriterRequest, writer: Optional[str]) -> AsyncIterator[Dict[str, Any]]:
    deployments, unusable = deployments_for(request.ais, writer)
    for event in unusable:
        yield event
    system, messages, max_tokens = prompt_for(request)
    gateway = LLMGateway(deployments, timeout=get_settings().GATEWAY_TIMEOUT_SECONDS)
    try:
        async with aclosing(gateway.stream(system, messages, max_tokens=max_tokens)) as stream:
            async for event in stream:
                if isinstance(event, TextDelta):
                    yield {"type": "text", "text": event.text}
                elif isinstance(event, Using):
                    yield {"type": "using", **_who(event.deployment)}
                elif isinstance(event, Failed):
                    yield {"type": "failed", **_who(event.deployment), "reason": event.reason, "state": event.state,
                           "rest": event.rest, **({"outage": True} if event.outage else {})}
                elif isinstance(event, Restart):
                    yield {"type": "restart"}
                elif isinstance(event, Finished):
                    yield {"type": "done", "cut": event.cut}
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
