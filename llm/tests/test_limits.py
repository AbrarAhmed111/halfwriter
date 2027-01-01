"""
Limits: enough for the longest honest work, and nobody can use up anyone else's.
"""

import pytest
from fastapi import FastAPI, Request
from httpx import ASGITransport, AsyncClient

from src.app.core import limits
from src.app.core.config import Settings
from src.app.core.limits import LIMITS, Limit, Limits, MemoryStore
from src.app.main import app as real_app

PATH = "/api/writer/seal"


@pytest.fixture
def few(monkeypatch):
    """Two requests at once, one more a second, twenty bytes each."""
    monkeypatch.setitem(LIMITS, PATH, Limit(burst=2, per_minute=60, max_bytes=20))
    monkeypatch.setitem(LIMITS, "/api/writer/embed", Limit(burst=2, per_minute=60, max_bytes=20))


@pytest.fixture
def settings(monkeypatch):
    def use(vercel=None, **changes):
        made = Settings(_env_file=None, **changes)
        monkeypatch.setattr(limits, "get_settings", lambda: made)
        monkeypatch.delenv("VERCEL", raising=False)
        if vercel:
            monkeypatch.setenv("VERCEL", vercel)
    use()
    return use


class Clock:
    now = 0.0

    def __call__(self):
        return self.now


@pytest.fixture
def ask(few, settings):
    app = FastAPI()
    clock = Clock()
    arrived = []

    @app.post("/api/writer/{job}")
    async def job(request: Request):
        arrived.append(await request.body())
        return {}

    app.add_middleware(Limits, store=MemoryStore(now=clock))

    async def send(token=None, address="1.1.1.1", path=PATH, content=b"hello", **headers):
        if token:
            headers["Authorization"] = f"Bearer {token}"
        transport = ASGITransport(app=app, client=(address, 5))
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.post(path, content=content, headers=headers)

    async def until_full(**who):
        statuses = [(await send(**who)).status_code for _ in range(3)]
        assert statuses == [200, 200, 429]

    send.until_full, send.clock, send.arrived = until_full, clock, arrived
    return send


async def test_one_too_many_is_told_when_to_come_back(ask):
    await ask.until_full()
    refused = await ask()
    assert refused.status_code == 429
    assert refused.headers["Retry-After"] == "1"
    assert len(ask.arrived) == 2
    ask.clock.now = 1
    assert (await ask()).status_code == 200
    assert (await ask()).status_code == 429


async def test_each_kind_of_request_is_counted_apart(ask):
    await ask.until_full()
    await ask.until_full(path="/api/writer/embed")


async def test_writers_never_use_up_each_others_limit(ask, token):
    """Even behind one address, as in a library."""
    a, b = token(sub="writer-a"), token(sub="writer-b")
    await ask.until_full(token=a)
    await ask.until_full(token=b)
    await ask.until_full()
    # Another address changes nothing for a signed-in writer.
    assert (await ask(token=a, address="2.2.2.2")).status_code == 429


async def test_a_made_up_token_counts_against_its_sender(ask, token):
    await ask.until_full(token=token(sub="writer-a", exp=1))
    assert (await ask()).status_code == 429
    assert (await ask(token=token(sub="writer-a"))).status_code == 200


async def test_made_up_addresses_are_not_believed(ask):
    await ask.until_full()
    for name in ("X-Forwarded-For", "X-Real-IP", "Forwarded", "X-Vercel-Forwarded-For"):
        assert (await ask(**{name: "9.9.9.9"})).status_code == 429


async def test_the_named_header_is_believed(ask, settings):
    settings(CLIENT_ADDRESS_HEADER="x-vercel-forwarded-for")
    await ask.until_full(**{"X-Vercel-Forwarded-For": "9.9.9.9"})
    assert (await ask(**{"X-Vercel-Forwarded-For": "8.8.8.8"})).status_code == 200
    # What the sender wrote comes before what the proxy added.
    assert (await ask(**{"X-Vercel-Forwarded-For": "7.7.7.7, 9.9.9.9"})).status_code == 429
    # Nonsense falls back to the connection.
    await ask.until_full(**{"X-Vercel-Forwarded-For": "nonsense"})


async def test_one_ipv6_network_is_one_sender(ask):
    await ask.until_full(address="2001:db8::1")
    assert (await ask(address="2001:db8::ffff:2")).status_code == 429
    assert (await ask(address="2001:db8:0:1::1")).status_code == 200


async def test_strangers_do_not_share_one_limit_on_vercel(ask, settings):
    """Without the header, all of them would seem to be Vercel's own proxy."""
    settings(vercel="1")
    assert limits.address_unknown()
    assert [(await ask()).status_code for _ in range(4)] == [200] * 4
    settings(vercel="1", CLIENT_ADDRESS_HEADER="x-vercel-forwarded-for")
    assert not limits.address_unknown()


async def test_too_much_is_refused_whatever_it_says_about_its_size(ask):
    assert (await ask(content=b"x" * 20)).status_code == 200
    assert ask.arrived == [b"x" * 20]
    ask.clock.now = 60
    assert (await ask(content=b"x" * 21)).status_code == 413

    async def pieces():
        for _ in range(3):
            yield b"x" * 10

    ask.clock.now = 120
    assert (await ask(content=pieces())).status_code == 413
    assert len(ask.arrived) == 1


async def test_a_store_that_is_down_stops_nobody(few, settings, caplog):
    class Down:
        async def take(self, who, limit):
            raise ConnectionError

    async def answers(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    async with AsyncClient(transport=ASGITransport(app=Limits(answers, store=Down())), base_url="http://test") as client:
        assert (await client.post(PATH)).status_code == 200
    assert "could not be counted" in caplog.text


async def test_the_memory_it_takes_has_an_end():
    clock = Clock()
    store = MemoryStore(most=3, now=clock)
    once = Limit(burst=1, per_minute=1, max_bytes=1)
    for who in "abcd":
        assert await store.take(who, once) == 0
    assert len(store._buckets) == 3
    assert await store.take("d", once) > 0
    assert await store.take("a", once) == 0  # Forgotten.


async def test_whole_stories_and_story_bibles_get_through():
    """Three requests at a time, each answered within half a second: faster than any AI reads."""
    for path in ("/api/writer/stream", "/api/writer/embed"):
        clock = Clock()
        store = MemoryStore(now=clock)
        waits = []
        for i in range(600):
            clock.now = i // 3 * 0.5
            waits.append(await store.take("a", LIMITS[path]))
        assert not any(waits)


def test_everything_that_can_be_posted_has_a_limit():
    posts = {path for path, methods in real_app.openapi()["paths"].items() if "post" in methods}
    assert posts and posts == set(LIMITS)


async def test_a_browser_can_read_the_refusal(monkeypatch):
    """Without these headers it would only see a lost connection."""
    monkeypatch.setitem(LIMITS, "/api/errors", Limit(burst=0, per_minute=60, max_bytes=9))
    transport = ASGITransport(app=real_app, client=("5.5.5.5", 5))  # An address no other test uses.
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post("/api/errors", headers={"Origin": "http://localhost:3000"}, json={})
    assert response.status_code == 429
    assert response.headers["Access-Control-Allow-Origin"] == "http://localhost:3000"
    assert "retry-after" in response.headers["Access-Control-Expose-Headers"].lower()
