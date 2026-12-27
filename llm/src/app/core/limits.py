"""
How often and how much one writer may ask.

Whoever is signed in is counted by their account, everyone else by their address. The counts are in this
process's memory: a host that runs several copies of the server, as Vercel does, counts in each of them
separately and forgets with each restart. That stops a runaway script, not a determined flood. For limits that
hold across copies, write a RateStore on something they share and give it to `Limits`.
"""

import ipaddress
import logging
import math
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Callable, Optional, Protocol

from fastapi.concurrency import run_in_threadpool
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .accounts import AccountsUnavailable, NotSignedIn, writer_of
from .config import get_settings

logger = logging.getLogger("Limits")


@dataclass(frozen=True)
class Limit:
    burst: int  # Requests at once, after a quiet while.
    per_minute: float  # How fast they come back.
    max_bytes: int  # The biggest request.


# Checking a whole story or bringing in a story bible sends hundreds of requests, three at a time, each as soon as
# the one before is answered. Embedding a long story does the same. Neither should ever get here.
LIMITS = {
    # As much as Vercel lets through.
    "/api/writer/stream": Limit(burst=300, per_minute=300, max_bytes=4_500_000),
    "/api/writer/embed": Limit(burst=300, per_minute=300, max_bytes=4_500_000),
    # A writer can move every key they have into their account in one go.
    "/api/writer/seal": Limit(burst=200, per_minute=60, max_bytes=16_000),
    # Spends the server's own keys.
    "/api/chat": Limit(burst=20, per_minute=20, max_bytes=256_000),
    "/api/errors": Limit(burst=20, per_minute=10, max_bytes=4_000),
    "/api/account/delete": Limit(burst=10, per_minute=2, max_bytes=1_000),
}


class RateStore(Protocol):
    async def take(self, who: str, limit: Limit) -> float:
        """Counts one request. Returns 0 when it may go on, or else how many seconds until one may."""


class MemoryStore:
    """Counts in this process. Each `who` has a bucket that starts full and fills up again steadily."""

    def __init__(self, most: int = 20_000, now: Callable[[], float] = time.monotonic):
        self._buckets: "OrderedDict[str, tuple[float, float]]" = OrderedDict()  # What is left, and since when.
        self._most = most
        self._now = now

    async def take(self, who: str, limit: Limit) -> float:
        now = self._now()
        rate = limit.per_minute / 60
        left, since = self._buckets.pop(who, (float(limit.burst), now))
        left = min(limit.burst, left + (now - since) * rate)
        allowed = left >= 1
        self._buckets[who] = (left - 1 if allowed else left, now)
        # Whoever has been quiet the longest is forgotten first, so made-up addresses can't fill the memory.
        while len(self._buckets) > self._most:
            self._buckets.popitem(last=False)
        return 0 if allowed else (1 - left) / rate


def address_unknown() -> bool:
    """On Vercel every request comes from Vercel's own proxy, and only a header says who is behind it."""
    settings = get_settings()
    return not settings.CLIENT_ADDRESS_HEADER and settings.lookup("VERCEL") is not None


def _address(text: str) -> Optional[str]:
    try:
        ip = ipaddress.ip_address(text.strip())
    except ValueError:
        return None
    if ip.version == 4:
        return str(ip)
    if ip.ipv4_mapped:
        return str(ip.ipv4_mapped)
    # One home or phone gets at least this many IPv6 addresses to itself.
    return str(ipaddress.ip_network((ip, 64), strict=False))


def address_of(scope: Scope) -> Optional[str]:
    """
    Where the request came from. Anyone can send a header that says otherwise, so one is believed only when
    CLIENT_ADDRESS_HEADER names it, and then only its last address: a proxy adds what it saw to the end.
    """
    name = get_settings().CLIENT_ADDRESS_HEADER
    if name:
        given = Headers(scope=scope).getlist(name)
        address = _address(given[-1].rpartition(",")[2]) if given else None
        if address:
            return address
    if address_unknown() or not scope.get("client"):
        return None
    return _address(scope["client"][0]) or scope["client"][0]


async def who_asks(scope: Scope) -> Optional[str]:
    """A token only counts once it is checked, or anyone could use up someone else's limit in their name."""
    scheme, _, token = Headers(scope=scope).get("authorization", "").partition(" ")
    if scheme.lower() == "bearer" and token.strip():
        try:
            return f"writer {await run_in_threadpool(writer_of, token.strip())}"
        except (NotSignedIn, AccountsUnavailable):
            pass
    address = address_of(scope)
    return address and f"address {address}"


async def _whole_body(receive: Receive, most: int) -> Optional[bytes]:
    """The body, or None as soon as it is too big, whatever its Content-Length says."""
    parts, size = [], 0
    while True:
        message = await receive()
        if message["type"] == "http.disconnect":
            raise ConnectionResetError
        parts.append(message.get("body", b""))
        size += len(parts[-1])
        if size > most:
            return None
        if not message.get("more_body"):
            return b"".join(parts)


class Limits:
    """Turns away what is too much before anything else looks at it."""

    def __init__(self, app: ASGIApp, store: Optional[RateStore] = None):
        self.app = app
        self.store = store or MemoryStore()

    async def _wait(self, scope: Scope, limit: Limit) -> float:
        who = await who_asks(scope)
        if not who:
            return 0
        try:
            return await self.store.take(f"{scope['path']} {who}", limit)
        except Exception:
            # Writers matter more than counting them.
            logger.error("Requests could not be counted", exc_info=True)
            return 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        limit = LIMITS.get(scope["path"]) if scope["type"] == "http" and scope["method"] == "POST" else None
        if not limit:
            return await self.app(scope, receive, send)

        wait = await self._wait(scope, limit)
        if wait:
            return await JSONResponse({"detail": "Too many requests. Wait a moment."}, 429,
                                      {"Retry-After": str(math.ceil(wait))})(scope, receive, send)
        stated = Headers(scope=scope).get("content-length", "")
        body = None
        if not (stated.isdecimal() and int(stated) > limit.max_bytes):
            try:
                body = await _whole_body(receive, limit.max_bytes)
            except ConnectionResetError:
                return None
        if body is None:
            return await JSONResponse({"detail": "That is too much at once."}, 413)(scope, receive, send)

        given = False

        async def again() -> Message:
            nonlocal given
            if given:
                return await receive()
            given = True
            return {"type": "http.request", "body": body, "more_body": False}

        return await self.app(scope, again, send)
