"""
Gives each request an id and logs how it went: which kind, how long, what came of it. Never what was in it.
"""

import logging
import time
import uuid

from starlette.datastructures import MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .limits import LIMITS
from .logging import request_id

logger = logging.getLogger("Requests")
HEADER = "X-Request-ID"


class BrokenOff(Exception):
    """An answer stopped halfway. What stopped it is in the log already, in a form that quotes nothing."""


def _path(scope: Scope) -> str:
    """The route's own name. An address nobody made could say anything, so it isn't repeated."""
    if scope["path"] in LIMITS:
        return scope["path"]
    return getattr(scope.get("route"), "path", None) or "unknown"


class RequestLog:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        # Always our own. One from the sender could be anything, and would end up in the log.
        mine = uuid.uuid4().hex
        token = request_id.set(mine)
        began = time.monotonic()
        status = None

        async def tagged(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message)[HEADER] = mine
            await send(message)

        try:
            await self.app(scope, receive, tagged)
        except Exception:
            logger.error("Something unexpected went wrong", exc_info=True)
            if status is not None:
                raise BrokenOff from None
            await JSONResponse({"detail": "Something went wrong.", "request": mine}, 500)(scope, receive, tagged)
        finally:
            logger.info("Request", extra={"facts": {
                "method": scope["method"], "path": _path(scope), "status": status,
                "ms": round((time.monotonic() - began) * 1000)}})
            request_id.reset(token)
