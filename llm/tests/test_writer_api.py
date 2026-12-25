"""
The co-writer endpoint, end to end: a writer's keys in, their AI's words out.
"""

import dataclasses
import json

import pytest
from httpx import ASGITransport, AsyncClient

from src.app.api.routes import writer
from src.app.core.config import get_settings
from src.app.gateway import PROVIDERS, KeyAccess, deployments_of
from src.app.main import app
from src.app.schemas.writer import WriterRequest
from src.app.services import gateway as server_gateway
from src.app.services.writer_prompts import prompt_for

EMPTY = (402, {"error": {"message": "Payment required"}})


@pytest.fixture(autouse=True)
def online_ais_are_fake(provider, monkeypatch):
    for name, spec in PROVIDERS.items():
        if not spec.local:
            monkeypatch.setitem(PROVIDERS, name, dataclasses.replace(spec, base_url=provider.url))


def ai(name="gemini", *secrets, **more):
    return {"provider": name, "model": "main", "keys": [{"id": f"id-{s}", "secret": s} for s in secrets], **more}


async def ask(*ais, status=200, **body):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post(
            "/api/writer/stream", json={"task": "chat", "text": "Who is Emily?", "ais": list(ais), **body})
    assert response.status_code == status
    return [json.loads(line) for line in response.text.splitlines()] if status == 200 else response.json()


async def test_the_next_key_takes_over_and_the_browser_is_told(provider):
    provider.answers = {"a": EMPTY, "b": ["A map", "maker."]}
    assert await ask(ai("gemini", "a", "b")) == [
        {"type": "failed", "provider": "gemini", "key": "id-a", "model": "main", "reason": "out_of_balance",
         "state": "empty", "rest": 3600},
        {"type": "using", "provider": "gemini", "key": "id-b", "model": "main"},
        {"type": "text", "text": "A map"},
        {"type": "text", "text": "maker."},
        {"type": "done", "cut": False},
    ]


async def test_nothing_left_ends_in_an_error(provider):
    provider.answers = {"a": EMPTY}
    assert [e["type"] for e in await ask(ai("groq", "a"))] == ["failed", "error"]


async def test_the_servers_own_keys_are_never_used(provider, monkeypatch):
    provider.answers = {"a": EMPTY, "owner": ["Free ride"]}
    own = deployments_of(PROVIDERS["gemini"], [KeyAccess("1", "owner")], "main", "")
    monkeypatch.setattr(server_gateway, "deployments", own)
    for name in ("GOOGLE_API_KEY", "GOOGLE_API_KEY1", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"):
        monkeypatch.setenv(name, "owner")
    for name in ("gemini", "openai", "anthropic"):
        assert (await ask(ai(name, "a")))[-1] == {"type": "error"}
    assert (await ask(ai("gemini")))[-1] == {"type": "error"}
    assert {key for key, _ in provider.tried} == {"a"}


async def test_the_browser_says_which_keys_are_resting(provider):
    provider.answers = {"a": ["a"], "b": ["b"]}
    tired = ai("gemini", "a", "b")
    tired["keys"][0]["resting"] = {"*": 1200}
    assert {"type": "text", "text": "b"} in await ask(tired)
    assert provider.tried == [("b", "main")]


async def test_neither_keys_nor_the_story_are_logged(provider, caplog):
    provider.answers = {"sk-one": (400, {"error": {"message": "sk-one Emily"}}), "sk-two": ["Emily waits."]}
    with caplog.at_level("INFO"):
        await ask(ai("gemini", "sk-one"), ai("groq", "sk-two"), context="Emily went down.")
    said = " ".join(r.getMessage() for r in caplog.records)
    assert "bad_request" in said
    assert "sk-" not in said and "Emily" not in said


async def test_an_ai_on_this_computer(provider, monkeypatch):
    monkeypatch.setattr(get_settings(), "ALLOW_LOCAL_AI", True)
    provider.answers = {"local": ["Hi"]}
    assert {"type": "text", "text": "Hi"} in await ask(ai("ollama", address=f"127.0.0.1:{provider.port}"))


@pytest.mark.parametrize("allowed, address, reason", [
    (True, "169.254.169.254", "bad_address"), (True, "internal.example.com", "bad_address"),
    (False, "localhost:11434", "local_off")])
async def test_a_local_ai_cannot_be_used_to_reach_other_machines(provider, monkeypatch, allowed, address, reason):
    monkeypatch.setattr(get_settings(), "ALLOW_LOCAL_AI", allowed)
    first, last = await ask(ai("ollama", address=address))
    assert (first["reason"], last["type"]) == (reason, "error")


def test_local_ais_are_on_only_in_development_unless_asked_for(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "ALLOW_LOCAL_AI", None)
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    assert not settings.local_ai_allowed
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    assert settings.local_ai_allowed


async def test_requests_that_make_no_sense_are_refused():
    await ask(ai("skynet", "a"), status=422)
    await ask(status=422)
    await ask(ai("gemini", *[f"k{i}" for i in range(21)]), status=422)


def prompt(**body):
    return prompt_for(WriterRequest(ais=[ai("gemini", "a")], **body))


def test_prompts_carry_the_job():
    system, messages, _ = prompt(task="rewrite", action="shorten", text="It was cold.", context="[c1s1] Winter.",
                                 avoid=["Cold."])
    assert "shorter" in system and "[c1s1] Winter." in system
    assert "It was cold." in messages[-1]["content"] and "- Cold." in messages[-1]["content"]

    system, messages, _ = prompt(task="lines", idea="Someone knocks", context="She waited.")
    assert "Someone knocks" in messages[-1]["content"]

    system, messages, _ = prompt(task="chat", text="Why?", history=[
        {"role": "user", "content": "Who?"}, {"role": "assistant", "content": "Emily."}])
    assert [m["content"] for m in messages] == ["Who?", "Emily.", "Why?"]


def test_a_long_passage_gets_room_for_a_longer_version():
    assert prompt(task="rewrite", text="x" * 40_000)[2] == 20_000


async def test_an_unreachable_ai_is_reported_as_an_outage(monkeypatch):
    monkeypatch.setitem(PROVIDERS, "groq", dataclasses.replace(PROVIDERS["groq"], base_url="http://127.0.0.1:9"))
    failed, error = await ask(ai("groq", "a", "b"))
    assert (failed["reason"], failed["outage"], error["type"]) == ("network_or_timeout", True, "error")
