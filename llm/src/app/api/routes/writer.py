"""
Co-writer endpoint. Streams an answer from the writer's own AIs, using the keys in the request.

The reply is one JSON object per line:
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
from typing import Any, AsyncIterator, Dict, List, Tuple

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from src.app.core.config import get_settings
from src.app.gateway import (
    PROVIDERS, Failed, Finished, GatewayUnavailableError, KeyAccess, LLMGateway, ProviderDeployment, Restart,
    TextDelta, Using, deployments_of, local_base_url,
)
from src.app.schemas.writer import WriterAi, WriterRequest
from src.app.services.writer_prompts import prompt_for

router = APIRouter(prefix="/writer", tags=["Co-writer"])


def deployments_for(ais: List[WriterAi]) -> Tuple[List[ProviderDeployment], List[Dict[str, Any]]]:
    """Deployments for the writer's AIs, and a "failed" event for each one this server can't use."""
    deployments: List[ProviderDeployment] = []
    unusable: List[Dict[str, Any]] = []
    for ai in ais:
        spec = PROVIDERS[ai.provider]
        if not spec.local:
            keys = [KeyAccess(k.id, k.secret.get_secret_value().strip(), k.resting) for k in ai.keys]
            deployments += deployments_of(spec, keys, ai.model, ai.backup)
            continue
        # The address comes from the browser, so it may only ever point at this computer, and only
        # when this computer is the writer's own. Anything else would let it reach private services.
        base_url = local_base_url(ai.address)
        if base_url and get_settings().local_ai_allowed:
            deployments += deployments_of(spec, [KeyAccess("", "local")], ai.model, ai.backup, base_url)
        else:
            unusable.append({"type": "failed", "provider": ai.provider, "key": "", "model": ai.model,
                             "reason": "bad_address" if get_settings().local_ai_allowed else "local_off",
                             "state": None, "rest": 0})
    return deployments, unusable


def _who(deployment: ProviderDeployment) -> Dict[str, str]:
    return {"provider": deployment.provider, "key": deployment.key_id, "model": deployment.default_model}


async def events(request: WriterRequest) -> AsyncIterator[Dict[str, Any]]:
    deployments, unusable = deployments_for(request.ais)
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


@router.post("/stream", summary="Write with the writer's own AI keys")
async def stream_endpoint(request: WriterRequest) -> StreamingResponse:
    async def lines() -> AsyncIterator[str]:
        async with aclosing(events(request)) as stream:
            async for event in stream:
                yield json.dumps(event) + "\n"

    # Proxies that buffer would hold the words back until the end.
    return StreamingResponse(lines(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
