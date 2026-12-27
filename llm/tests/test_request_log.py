"""
Logs and error reports: enough to find what broke, and never a word of what anyone wrote.
"""

import io
import json
import logging

import pytest
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from httpx import ASGITransport, AsyncClient

from src.app.core.limits import LIMITS, Limit, Limits
from src.app.core.logging import SafeFormatter, request_id
from src.app.core.request_log import BrokenOff, RequestLog
from src.app.main import app as real_app

STORY = "Emily buried the letter under the willow"
KEY = "sk-proj-abcdef1234567890"
EMAIL = "emily.carter@example.com"
TOKEN = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ3cml0ZXItYSJ9.c2lnbmF0dXJl"
PRIVATE = (STORY, KEY, EMAIL, TOKEN)


@pytest.fixture
def logged():
    """What the server's own handler writes, line by line, as it would on a host."""
    out = io.StringIO()
    handler = logging.StreamHandler(out)
    handler.setFormatter(SafeFormatter(as_json=True))
    root = logging.getLogger()
    level = root.level
    root.addHandler(handler)
    root.setLevel(logging.DEBUG)

    def lines(logger=None):
        assert not [secret for secret in PRIVATE if secret in out.getvalue()]
        found = [json.loads(line) for line in out.getvalue().splitlines()]
        return [line for line in found if logger in (None, line["logger"])]

    yield lines
    root.removeHandler(handler)
    root.setLevel(level)


async def call(app, method, path, **more):
    transport = ASGITransport(app=app, client=("6.6.6.6", 6), raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.request(method, path, **more)


def report(**changes):
    return {"kind": "error", "name": "TypeError", "page": "/projects/[id]/write",
            "at": ["/_next/static/chunks/app/(desk)/projects/%5Bid%5D/write/page-0f3.js:1:2345"], **changes}


@pytest.fixture
def roomy(monkeypatch):
    monkeypatch.setitem(LIMITS, "/api/errors", Limit(burst=10_000, per_minute=60_000, max_bytes=4_000))


# Requests


async def test_each_request_has_an_id_of_our_own(logged):
    answers = [await call(real_app, "GET", "/health", headers={"X-Request-ID": STORY}) for _ in range(2)]
    ids = [a.headers["X-Request-ID"] for a in answers]
    assert len(set(ids)) == 2 and STORY not in ids
    lines = logged("Requests")
    assert [line["request"] for line in lines] == ids
    assert {k: lines[0][k] for k in ("method", "path", "status")} == {"method": "GET", "path": "/health", "status": 200}
    assert lines[0]["ms"] >= 0
    assert request_id.get() == ""


async def test_an_address_nobody_made_is_not_repeated(logged):
    await call(real_app, "GET", f"/{STORY}?token={TOKEN}&email={EMAIL}")
    assert logged("Requests")[0]["path"] == "unknown"


async def test_nothing_that_was_sent_is_logged(logged, roomy):
    """Whatever comes in, and whether it fits or not."""
    headers = {"Authorization": f"Bearer {TOKEN}", "X-Email": EMAIL}
    ai = {"provider": "gemini", "model": STORY, "keys": [{"id": KEY, "secret": KEY, STORY: KEY}]}
    for path, body in {
        "/api/writer/stream": {"task": STORY, "text": STORY, "ais": [ai], EMAIL: TOKEN},
        "/api/writer/embed": {"texts": [STORY], "ai": ai},
        "/api/writer/seal": {"id": EMAIL, "provider": "gemini", "secret": KEY},
        "/api/chat": {"messages": [{"role": "user", "content": "Hello!"}, {"role": STORY, "content": STORY}]},
        "/api/errors": report(name=STORY),
    }.items():
        await call(real_app, "POST", path, json=body, headers=headers)
        await call(real_app, "POST", path, content=json.dumps(body)[:-9], headers=headers)
    assert len(logged("Requests")) == 10


async def test_chat_questions_are_not_logged(logged):
    await call(real_app, "POST", "/api/chat", json={"messages": [{"role": "user", "content": STORY}]})
    assert logged("ChatService")


# What goes wrong


@pytest.fixture
def broken():
    app = FastAPI()

    @app.post("/before")
    async def before():
        raise ValueError(f"{STORY} {KEY} {EMAIL}")

    @app.post("/halfway")
    async def halfway():
        async def words():
            yield "Once "
            raise ValueError(STORY)
        return StreamingResponse(words())

    app.add_middleware(Limits)
    app.add_middleware(RequestLog)
    return app


async def test_an_error_is_told_by_its_kind_and_place(broken, logged):
    answer = await call(broken, "POST", "/before")
    assert answer.status_code == 500
    assert answer.json() == {"detail": "Something went wrong.", "request": answer.headers["X-Request-ID"]}
    [error] = [line for line in logged("Requests") if line["level"] == "error"]
    assert error["error"] == "ValueError"
    assert error["at"][0].startswith("test_request_log.py:") and error["at"][0].endswith(" before")
    assert error["request"] == answer.headers["X-Request-ID"]


async def test_an_answer_that_breaks_off_passes_nothing_on(broken, logged):
    """The server around the app prints whole tracebacks, so it only gets an error that says nothing."""
    with pytest.raises(BrokenOff) as caught:
        async with AsyncClient(transport=ASGITransport(app=broken), base_url="http://test") as client:
            await client.post("/halfway")
    assert str(caught.value) == "" and caught.value.__suppress_context__
    [error] = [line for line in logged("Requests") if line["level"] == "error"]
    assert "ValueError" in error["error"]


def test_no_logger_can_say_what_an_error_said(logged):
    try:
        raise KeyError(STORY)
    except KeyError as error:
        logging.getLogger("anything").exception("Failed")
        logging.getLogger("asyncio").error(f"Task exception was never retrieved\nfuture: <Task {error!r}>", exc_info=error)
    assert [line["error"] for line in logged()] == ["KeyError", "KeyError"]


def test_a_slip_is_caught(logged):
    logging.getLogger("anything").info(f"Asked by {EMAIL} with {KEY} and {TOKEN} and v1.1.{'A' * 40}")
    assert logged()[0]["message"] == "Asked by [hidden] with [hidden] and [hidden] and [hidden]"


# Reports from browsers


async def test_a_report_is_logged(logged, roomy):
    sent = report(react=418, digest="123456")
    answer = await call(real_app, "POST", "/api/errors", json=sent)
    assert answer.status_code == 204
    [line] = logged("Browser")
    assert {k: line[k] for k in sent} == sent


@pytest.mark.parametrize("changes", [
    {"message": STORY}, {"stack": STORY}, {"name": STORY}, {"name": "Emily was here Error"}, {"name": EMAIL},
    {"kind": STORY}, {"digest": STORY}, {"react": STORY}, {"at": [STORY]}, {"at": [f"/_next/static/{STORY}.js:1:1"]},
    {"at": [f"https://evil.test/{KEY}.js:1:1"]}, {"at": report()["at"] * 9}, {"page": "/projects" * 50}])
async def test_a_report_has_no_room_for_words(logged, roomy, changes):
    answer = await call(real_app, "POST", "/api/errors", json=report(**changes))
    assert answer.status_code == 422
    assert not logged("Browser")


@pytest.mark.parametrize("page", ["/projects/emily-and-the-willow/write", f"/{STORY}", f"/signin?email={EMAIL}"])
async def test_a_page_named_after_a_story_is_left_out(logged, roomy, page):
    assert (await call(real_app, "POST", "/api/errors", json=report(page=page))).status_code == 204
    assert logged("Browser")[0]["page"] == "other"


async def test_reports_are_limited():
    statuses = [(await call(real_app, "POST", "/api/errors", json=report())).status_code for _ in range(25)]
    assert statuses[0] == 204 and statuses[-1] == 429
    assert (await call(real_app, "POST", "/api/errors", content=b"x" * 5_000)).status_code in (413, 429)
