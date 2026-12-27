"""
The co-writer endpoint, end to end: a writer's keys in, their AI's words out.
"""

import base64
import dataclasses
import json
import logging

from unittest.mock import ANY

import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr

from src.app.api.routes import writer
from src.app.core.config import get_settings
from src.app.core.logging import setup_logging
from src.app.core.sealing import get_sealer
from src.app.gateway import PROVIDERS, KeyAccess, deployments_of
from src.app.main import app
from src.app.schemas.writer import WriterRequest
from src.app.services import gateway as server_gateway
from src.app.services.writer_prompts import prompt_for
from tests.conftest import use_url

EMPTY = (402, {"error": {"message": "Payment required"}})
MASTER = "1:" + base64.b64encode(bytes(32)).decode()
SURROGATE = "sk-hidden\ud800"


@pytest.fixture(autouse=True)
def online_ais_are_fake(provider, monkeypatch):
    for name, spec in PROVIDERS.items():
        if not spec.local:
            monkeypatch.setitem(PROVIDERS, name, dataclasses.replace(spec, base_url=provider.url))


@pytest.fixture(autouse=True)
def seal_keys(monkeypatch):
    """Sets SEAL_KEYS, which starts empty whatever the developer's .env says."""
    def use(value):
        monkeypatch.setattr(get_settings(), "SEAL_KEYS", SecretStr(value))
        get_sealer.cache_clear()

    use("")
    yield use
    get_sealer.cache_clear()


def ai(name="gemini", *secrets, **more):
    return {"provider": name, "model": "main", "keys": [{"id": f"id-{s}", "secret": s} for s in secrets], **more}


async def post(path, body, token=None, authorization=None):
    if token:
        authorization = f"Bearer {token}"
    headers = {"Authorization": authorization} if authorization else {}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # json.dumps escapes what isn't ASCII, so a lone surrogate reaches the server as a browser would send it.
        return await client.post(path, content=json.dumps(body),
                                 headers={"Content-Type": "application/json", **headers})


async def seal(token, secret="a", provider="mistral", status=200, **more):
    response = await post("/api/writer/seal", {"id": "key-1", "provider": provider, "secret": secret}, token, **more)
    assert response.status_code == status
    if status == 200:
        assert response.headers["Cache-Control"] == "no-store"
    return response.json()


def sealed_ai(name, sealed, key_id="key-1", **more):
    return {"provider": name, "model": "main", "keys": [{"id": key_id, "sealed": sealed}], **more}


def sealed_for(provider, secret="a", writer="writer-a", key_id="key-1"):
    return get_sealer().seal(writer, provider, key_id, secret)


def unreadable(provider, key="key-1"):
    return {"type": "failed", "provider": provider, "key": key, "model": "main", "reason": "unreadable_key",
            "state": "wrong", "rest": None}


async def ask(*ais, status=200, token=None, authorization=None, **body):
    response = await post("/api/writer/stream", {"task": "chat", "text": "Who is Emily?", "ais": list(ais), **body},
                          token, authorization)
    assert response.status_code == status
    return [json.loads(line) for line in response.text.splitlines()] if status == 200 else response.json()


async def test_the_next_key_takes_over_and_the_browser_is_told(provider):
    provider.answers = {"a": EMPTY, "b": ["A map", "maker."]}
    assert await ask(ai("gemini", "a", "b")) == [
        {"type": "failed", "provider": "gemini", "key": "id-a", "model": "main", "reason": "out_of_balance",
         "state": "empty", "rest": 3600},
        {"type": "using", "provider": "gemini", "key": "id-b", "model": "main", "input": ANY},
        {"type": "text", "text": "A map"},
        {"type": "text", "text": "maker."},
        {"type": "done", "cut": False, "usage": {
            "input": 7, "output": 3, "cached": 0, "written": 0, "context": 0, "saved": 0, "cost": None}},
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


async def test_neither_keys_nor_the_story_are_logged(provider, caplog, seal_keys, token):
    seal_keys(MASTER)
    provider.answers = {"sk-one": (400, {"error": {"message": "sk-one Emily"}}), "sk-two": ["Emily waits."],
                        "sk-three": (400, {"error": {"message": "sk-three Emily"}})}
    sent = token()
    with caplog.at_level("DEBUG"):
        sealed = (await seal(sent, "sk-three"))["sealed"]
        await ask(ai("gemini", "sk-one"), sealed_ai("mistral", sealed), ai("groq", "sk-two"),
                  context="Emily went down.", token=sent)
    assert ("sk-three", "main") in provider.tried
    # Formatted, so that tracebacks are searched too.
    said = " ".join(logging.Formatter().format(r) for r in caplog.records)
    assert "bad_request" in said
    assert "sk-" not in said and "Emily" not in said
    assert "v1." not in said and sealed not in said and sent not in said


@pytest.mark.parametrize("name", ["gemini", "anthropic"])
async def test_a_key_that_cannot_be_sent_is_not_logged_while_debugging(name):
    records = []
    handler = logging.Handler()
    handler.emit = lambda record: records.append(logging.Formatter().format(record))
    root = logging.getLogger()
    handlers, level = root.handlers[:], root.level
    try:
        setup_logging("DEBUG")
        root.addHandler(handler)
        await ask(ai(name, "sk-Qx7\nZv9"))
    finally:
        root.handlers[:], root.level = handlers, level
    said = " ".join(records)
    assert "failed" in said
    assert "sk-Qx7" not in said and "Zv9" not in said


@pytest.mark.parametrize("character", ["\n", "\r", "\0", "\t", "\x7f"])
async def test_a_key_with_a_control_character_is_not_sealed(seal_keys, token, character):
    seal_keys(MASTER)
    reply = await seal(token(), f"sk-hid{character}den", status=422)
    assert [e["msg"] for e in reply["detail"]] == ["Value error, The key holds a character that can’t be used."]
    assert "sk-hid" not in json.dumps(reply)


async def test_space_around_a_key_is_stripped_before_sealing(seal_keys, token):
    seal_keys(MASTER)
    saved = await seal(token(), " \r\n\tsk-mine\t\r\n ")
    assert get_sealer().open("writer-a", "mistral", "key-1", saved["sealed"]) == "sk-mine"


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
    made = prompt_for(WriterRequest(ais=[ai("gemini", "a")], **body))
    return "\n\n".join(made.system), made.messages, made.max_tokens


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


def test_the_chat_answers_the_author_and_not_the_open_page():
    system, messages, _ = prompt(
        task="chat", text="?", history=[
            {"role": "user", "content": "how do jay dies?"}, {"role": "assistant", "content": "(never answered)"}],
        pieces=[{"id": "now", "name": "The scene that is open", "text": "Manchester.", "tier": "scene"},
                {"id": "f", "name": "Chapter 9", "text": "Jay fell.", "tier": "found"}])
    rules = " ".join(system.split())
    assert "still waiting for an answer" in rules and "Don't comment on it" in rules
    assert messages[0]["content"] == "how do jay dies?"
    assert messages[-1]["content"].endswith("</found>\n\nThe author's message, a reply to what was just said:\n?")


def test_planning_says_what_to_do_with_a_no():
    system, messages, _ = prompt(task="plan", text="naa", history=[
        {"role": "user", "content": "How should it end?"}, {"role": "assistant", "content": "She dies."}])
    assert '"naa"' in system and "Don't defend, repeat, reword or adjust it" in system
    assert "Never reply with only @@ lines" in system
    assert [m["content"] for m in messages] == ["How should it end?", "She dies.", "naa"]


def test_a_draft_writes_all_that_was_asked_for_and_goes_on_where_it_stopped():
    beats = {"id": "beats", "name": "What happens in this chapter", "text": "Velkorath traps the soldiers.", "tier": "scene", "must": True}
    talk = [{"role": "user", "content": "The captain dies."}, {"role": "assistant", "content": "Noted."}]
    whole, messages, room = prompt(task="draft", text="Write chapter 3", pieces=[beats], history=talk)
    assert "Velkorath traps the soldiers." in whole and "never refuse" in whole
    assert "not their ghostwriter" not in whole and "one to three sentences" not in whole
    assert "The captain dies." in messages[0]["content"] and "<draft>" not in messages[-1]["content"]
    assert room >= 8000
    _, messages, _ = prompt(task="draft", text="Write chapter 3", context="Jamaica ran.", history=talk)
    assert "<draft>\nJamaica ran.\n</draft>" in messages[-1]["content"]


@pytest.mark.parametrize("task", ["chat", "plan"])
def test_the_chat_never_turns_down_writing_when_the_page_can_have_it_written(task):
    can, cannot = (prompt(task=task, text="Write chapter 3", writes=w)[0] for w in (True, False))
    assert '"do":"write"' in can and "not their ghostwriter" not in can
    assert '"do":"write"' not in cannot and "not their ghostwriter" in cannot


def test_the_plan_stays_out_of_the_prose_but_not_out_of_the_chat():
    for task in ("lines", "rewrite"):
        system = prompt(task=task, text="It was cold.", context="## Your plan\nJohn dies.")[0]
        assert "John dies." in system and "Never reveal, hint at or bring forward" in system
    system = prompt(task="chat", text="How does John die?", context="## Your plan\nJohn dies.")[0]
    assert "talk about them openly" in system and "Never reveal, hint at or bring forward" not in system


def test_the_chat_can_change_the_notes_when_the_page_can_carry_it_out():
    entries = {"id": "entries", "name": "Everyone and everything in the notes", "text": "- [jay] Jay (person)", "tier": "story"}
    system = prompt(task="chat", text="jay is jahanzaib khan", pieces=[entries])[0]
    assert '@@ {"do":"merge"' in system and "[jay] Jay (person)" in system
    assert "@@" not in prompt(task="chat", text="Who is Jay?")[0]
    assert '"do":' not in prompt(task="check", text="Jay left.", pieces=[entries])[0]


@pytest.mark.parametrize("task", ["chat", "plan"])
def test_the_partner_takes_a_position_and_keeps_facts_apart_from_ideas(task):
    rules = " ".join(prompt(task=task, text="Is chapter 3 any good?", context="Jay left.")[0].split())
    for rule in ("Take a position in the first sentence", "Give reasons from the text", "Name the biggest weakness plainly",
                 "Challenge a questionable choice", "what would change your mind", "up to ten"):
        assert rule in rules
    for kind in ('"only an idea so far"', '"Ruled out by the author"', '"Meant to be unclear"', '"Already decided"',
                 "is only a suggestion until the author has agreed to it", "only a summary"):
        assert kind in rules
    assert "{_" not in rules and "{{" not in rules


def test_a_what_if_changes_nothing():
    entries = {"id": "entries", "name": "Everyone and everything in the notes", "text": "- [jay] Jay (person)", "tier": "story"}
    rules = " ".join(prompt(task="chat", text="what if Jay died?", pieces=[entries])[0].split())
    assert "what if Mara were his sister?" in rules and "add no line" in rules and '"against":' in rules
    assert '@@ {"kind":"event"' in prompt(task="plan", text="What if Jay died?")[0]


def test_what_the_author_tells_is_handed_over_and_never_saved_by_the_answer():
    entries = {"id": "entries", "name": "Everyone and everything in the notes", "text": "- [jay] Jay (person)", "tier": "story"}
    for task in ("chat", "plan"):
        rules = " ".join(prompt(task=task, text="Jay is her son.", pieces=[entries], tells=True)[0].split())
        assert '@@ {"do":"told"' in rules and "Never say that you saved it" in rules and "copied exactly from the author's" in rules
        assert '{"kind":"event"' not in rules and "{tell" not in rules and "{told" not in rules
    chat = " ".join(prompt(task="chat", text="Jay is her son.", pieces=[entries], tells=True)[0].split())
    # Only being asked is a reason to change the notes.
    assert "Telling you something is not asking for a change" in chat and "is wrong or missing, make it" not in chat
    # A page from before the update can't show the card.
    assert '"do":"told"' not in prompt(task="chat", text="Jay is her son.", pieces=[entries])[0]
    # Without entries to change there is still something to tell.
    assert '"do":"told"' in prompt(task="chat", text="Jay is her son.", tells=True)[0]


async def test_what_was_told_is_read_as_the_authors_own_words():
    system, messages, _ = prompt(task="told", context='<section id="S1">\nJay is her son.\n</section>')
    rules = " ".join(system.split())
    assert messages[-1]["content"].startswith("<section")
    for kind in ('"belief"', '"rumour"', '"ask":', '"as":', '"from":5', '{"kind":"bond"', "Never change what the author means"):
        assert kind in rules
    assert "<source>talk</source>" in " ".join(prompt(task="compare", context="T1")[0].split())


def test_a_rewrite_adds_nothing_to_the_plot():
    assert "Never add events, characters or facts" in prompt(task="rewrite", action="expand", text="It was cold.")[0]


def test_a_long_passage_gets_room_for_a_longer_version():
    assert prompt(task="rewrite", text="x" * 40_000)[2] == 20_000


async def test_seal_then_write(provider, seal_keys, token):
    seal_keys(MASTER)
    provider.answers = {"sk-mine": ["Hi"]}
    saved = await seal(token(), "  sk-mine \n", "gemini")
    assert set(saved) == {"sealed", "fingerprint"}
    assert saved["fingerprint"] == get_sealer().fingerprint("writer-a", "gemini", "sk-mine")
    events = await ask(sealed_ai("gemini", saved["sealed"]), token=token())
    assert {"type": "text", "text": "Hi"} in events
    assert provider.tried == [("sk-mine", "main")]
    assert "sk-mine" not in json.dumps([saved, events])


async def test_plain_and_sealed_keys_work_together(provider, seal_keys, token):
    seal_keys(MASTER)
    provider.answers = {"a": EMPTY, "b": ["Hi"]}
    both = sealed_ai("gemini", sealed_for("gemini", "b"))
    both["keys"].insert(0, {"id": "plain", "secret": "a"})
    events = await ask(both, token=token())
    assert [(e["type"], e.get("key")) for e in events[:2]] == [("failed", "plain"), ("using", "key-1")]
    assert provider.tried == [("a", "main"), ("b", "main")]


async def test_plain_keys_need_no_token(provider):
    provider.answers = {"a": ["Hi"]}
    assert {"type": "text", "text": "Hi"} in await ask(ai("gemini", "a"))
    # A token nobody can check is not looked at.
    assert {"type": "text", "text": "Hi"} in await ask(ai("gemini", "a"), authorization="Bearer nonsense")


async def test_another_writer_cannot_use_a_sealed_key(provider, seal_keys, token):
    seal_keys(MASTER)
    provider.answers = {"a": ["Hi"]}
    theirs = sealed_for("gemini")
    assert await ask(sealed_ai("gemini", theirs), token=token(sub="writer-b")) == [
        unreadable("gemini"), {"type": "error"}]
    assert provider.tried == []


async def test_a_sealed_key_does_not_move_to_another_ai(provider, seal_keys, token):
    seal_keys(MASTER)
    provider.answers = {"a": ["Hi"]}
    assert await ask(sealed_ai("groq", sealed_for("gemini")), token=token()) == [
        unreadable("groq"), {"type": "error"}]
    assert provider.tried == []


async def test_an_unreadable_key_gives_way_to_the_next(provider, seal_keys, token):
    seal_keys(MASTER)
    provider.answers = {"a": EMPTY, "b": ["Hi"]}
    mixed = ai("gemini", "a", "b")
    mixed["keys"].insert(1, {"id": "bad", "sealed": "v1.1.damaged"})
    events = await ask(mixed, token=token())
    assert events[0] == unreadable("gemini", "bad")
    assert [(e["type"], e.get("key")) for e in events[1:3]] == [("failed", "id-a"), ("using", "id-b")]
    assert provider.tried == [("a", "main"), ("b", "main")]


async def test_a_resting_sealed_key_waits(provider, seal_keys, token):
    seal_keys(MASTER)
    provider.answers = {"a": ["a"], "b": ["b"]}
    tired = sealed_ai("gemini", sealed_for("gemini", "a"))
    tired["keys"][0]["resting"] = {"*": 1200}
    tired["keys"].append({"id": "other", "secret": "b"})
    await ask(tired, token=token())
    assert provider.tried == [("b", "main")]


async def test_a_local_ai_ignores_sealed_keys(provider, monkeypatch):
    monkeypatch.setattr(get_settings(), "ALLOW_LOCAL_AI", True)
    provider.answers = {"local": ["Hi"]}
    local = sealed_ai("ollama", "v1.1.damaged", address=f"127.0.0.1:{provider.port}")
    events = await ask(local)
    assert [e["type"] for e in events] == ["using", "text", "done"]


@pytest.mark.parametrize("authorization", [None, "Basic x", "Bearer ", "expired"])
async def test_sealed_keys_need_a_token(provider, seal_keys, token, authorization):
    seal_keys(MASTER)
    if authorization == "expired":
        authorization = f"Bearer {token(exp=1)}"
    body = {"id": "key-1", "provider": "gemini", "secret": "a"}
    for path, sent in (("/api/writer/seal", body), ("/api/writer/stream",
                       {"task": "chat", "ais": [sealed_ai("gemini", sealed_for("gemini"))]})):
        response = await post(path, sent, authorization=authorization)
        assert (response.status_code, response.headers["WWW-Authenticate"]) == (401, "Bearer")
        assert response.json() == {"detail": "Sign in again."}
    assert provider.tried == []


@pytest.mark.parametrize("missing", ["SEAL_KEYS", "SUPABASE_URL"])
async def test_sealing_that_is_not_set_up_is_503(monkeypatch, seal_keys, token, missing):
    sent = token()
    if missing == "SUPABASE_URL":
        seal_keys(MASTER)
        use_url(monkeypatch, "")
    for reply in (await seal(sent, status=503),
                  await ask(sealed_ai("gemini", "v1.1.x"), token=sent, status=503)):
        assert reply == {"detail": "Saved keys aren’t available right now."}


async def test_the_token_is_checked_before_sealing(seal_keys, token):
    await seal(None, status=401)
    await ask(sealed_ai("gemini", "v1.1.x"), status=401)


@pytest.mark.parametrize("key", [{"secret": "sk-hidden", "sealed": "v1.hidden"}, {}, {"secret": None}])
async def test_a_key_is_either_plain_or_sealed(key):
    await ask({"provider": "gemini", "model": "main", "keys": [{"id": "k", **key}]}, status=422)


@pytest.mark.parametrize("provider_name", ["ollama", "lmstudio", "skynet"])
async def test_only_online_ais_have_keys_to_seal(provider_name, token):
    await seal(token(), provider=provider_name, status=422)


@pytest.mark.parametrize("secret", ["", "   ", "x" * 501])
async def test_a_blank_or_over_long_key_is_not_sealed(secret, token):
    await seal(token(), secret, status=422)


@pytest.mark.parametrize("key", [
    {"secret": "sk-hidden" + "x" * 591},
    {"secret": "sk-hidden", "sealed": "v1.hidden"},
    {"sealed": "v1.hidden" + "x" * 3000},
    {"secret": SURROGATE},
    {"sealed": SURROGATE},
    {"secret": ["sk-hidden"]},
    {"secret": "a", "resting": {"sk-hidden": "sk-hidden"}},
    {"secret": "a", "resting": {SURROGATE: "soon"}},
])
async def test_a_refused_request_is_not_repeated(key):
    reply = await ask({"provider": "gemini", "model": "main", "keys": [{"id": "k", **key}]}, status=422)
    assert "hidden" not in json.dumps(reply)
    assert all(set(error) == {"loc", "msg", "type"} for error in reply["detail"])


@pytest.mark.parametrize("secret", ["sk-hidden" + "x" * 591, SURROGATE, ["sk-hidden"]])
async def test_a_refused_seal_is_not_repeated(secret, token):
    reply = await seal(token(), secret, status=422)
    assert "hidden" not in json.dumps(reply)
    assert all(set(error) == {"loc", "msg", "type"} for error in reply["detail"])


async def test_a_body_that_is_not_json_is_not_repeated():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for path in ("/api/writer/seal", "/api/writer/stream", "/api/chat"):
            for kind in ("application/json", "text/plain"):
                response = await client.post(path, content='{"secret": "sk-hidden', headers={"Content-Type": kind})
                assert response.status_code == 422 and "hidden" not in response.text


@pytest.mark.parametrize("path", ["/api/writer/seal", "/api/writer/stream"])
async def test_the_browser_may_send_a_token(path):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.options(path, headers={
            "Origin": get_settings().allowed_origins_list[0], "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type"})
    assert response.status_code == 200
    assert "authorization" in response.headers["Access-Control-Allow-Headers"].lower()


async def test_a_malformed_master_key_stops_the_server(seal_keys):
    seal_keys("1:too-short")
    with pytest.raises(ValueError, match="SEAL_KEYS"):
        async with app.router.lifespan_context(app):
            pass


async def test_an_unreachable_ai_is_reported_as_an_outage(monkeypatch):
    monkeypatch.setitem(PROVIDERS, "groq", dataclasses.replace(PROVIDERS["groq"], base_url="http://127.0.0.1:9"))
    failed, error = await ask(ai("groq", "a", "b"))
    assert (failed["reason"], failed["outage"], error["type"]) == ("network_or_timeout", True, "error")


def test_reading_a_story_asks_for_one_find_a_line():
    request = WriterRequest(task="read", context="Kevin left.", ais=[ai("gemini", "a")])
    (system,), messages, max_tokens, *_ = prompt_for(request)
    assert "one JSON object per line" in system and '"kind":"person"' in system
    assert "Kevin left." in messages[0]["content"] and "Kevin left." not in system
    assert max_tokens == 8000


async def test_the_story_is_fitted_and_the_browser_is_told(provider):
    provider.answers = {"a": ["Well."]}
    pieces = [{"id": "rules", "name": "Rules", "text": "No adverbs.", "tier": "story", "must": True},
              {"id": "p1", "name": "Chapter 2", "text": "word " * 20_000, "score": 0.9}]
    events = await ask(ai("gemini", "a"), task="chat", text="Who?", pieces=pieces, whole=400_000)
    read, done = events[1], events[-1]
    assert read["type"] == "read" and [s["id"] for s in read["sent"]] == ["rules"]
    assert read["left"] == [{"id": "p1", "why": "room"}]
    assert done["usage"]["context"] == read["tokens"] and done["usage"]["saved"] > 20_000


async def test_a_backup_with_a_smaller_window_gets_a_request_that_fits(provider, monkeypatch):
    monkeypatch.setattr(get_settings(), "ALLOW_LOCAL_AI", True)
    provider.answers = {"a": EMPTY, "local": ["Well."]}
    pieces = [{"id": f"p{i}", "name": f"Part {i}", "text": f"w{i} " * 900, "score": 0.5} for i in range(8)]
    await ask({**ai("gemini", "a"), "model": "gemini-3.5-flash-lite"},
              {"provider": "ollama", "model": "m", "address": f"127.0.0.1:{provider.port}"},
              task="plan", text="What next?", pieces=pieces)
    big, small = (len(json.dumps(c["body"]["messages"])) for c in provider.calls)
    assert small < 4096 * 3.6 < big


async def test_claude_is_told_what_to_keep_ready(provider):
    provider.answers = {"a": ["Well."]}
    pieces = [{"id": "rules", "name": "Rules", "text": "No adverbs.", "tier": "story", "must": True}]
    await ask({**ai("anthropic", "a"), "model": "claude-opus-5-6"}, task="rewrite", action="polish", text="Hi", pieces=pieces)
    body = provider.calls[0]["body"]
    assert "No adverbs." in body["system"][0]["text"] and body["system"][0]["cache_control"]["type"] == "ephemeral"
    assert "cache_control" not in body["system"][-1]
    assert body["output_config"] == {"effort": "low"}


def marked(blocks):
    return [b["text"] for b in blocks if "cache_control" in b]


async def test_claude_keeps_a_conversation_ready_for_the_next_question(provider):
    provider.answers = {"a": ["Well."]}
    claude = {**ai("anthropic", "a"), "model": "claude-opus-5-6"}
    pieces = [{"id": "rules", "name": "Rules", "text": "No adverbs.", "tier": "story", "must": True},
              {"id": "now", "name": "The scene that is open", "text": "Mara ran.", "tier": "scene"},
              {"id": "c1", "name": "Chapter 1", "text": "It rained.", "tier": "found"}]
    first = [{"role": "user", "content": "Who is Mara?"}, {"role": "assistant", "content": "A sailor."}]
    then = [*first, {"role": "user", "content": "And Tom?"}, {"role": "assistant", "content": "Her brother."}]
    await ask(claude, task="chat", text="And Tom?", history=first, pieces=pieces)
    await ask(claude, task="chat", text="Why?", history=then, pieces=[*pieces[:2], {**pieces[2], "text": "It snowed."}])
    one, two = (call["body"] for call in provider.calls)
    # The rules, and the instructions with the open scene. Neither changed, so both are found again.
    assert len(marked(one["system"])) == 2 and "Mara ran." in marked(one["system"])[1]
    assert one["system"] == two["system"]
    # What was said before ends in a mark too, and what was looked up comes after it.
    assert marked(one["messages"][1]["content"]) == ["A sailor."] and "It rained." in one["messages"][2]["content"]
    assert two["messages"][1] == {"role": "assistant", "content": "A sailor."}
    assert marked(two["messages"][3]["content"]) == ["Her brother."]
    assert sum(json.dumps(two).count(m) for m in ('"cache_control"',)) <= 4


async def test_claude_keeps_a_character_and_the_rules_of_a_long_job_ready(provider):
    provider.answers = {"a": ["Aye."]}
    claude = {**ai("anthropic", "a"), "model": "claude-opus-5-6"}
    known = [{"id": "known:1", "name": "What you know", "text": "You are from Araivel.", "tier": "found"}]
    await ask(claude, task="meet", context="<you>\nYour name: Mara\n</you>", text="Who are you?", pieces=known)
    await ask(claude, task="scene", context="One scene.")
    await ask(claude, task="edit", mode="line", text="She ran.", pieces=[
        {"id": "who", "name": "Mara", "text": "A sailor.", "tier": "scene"}])
    meet, scene, edit = (call["body"]["system"] for call in provider.calls)
    assert "Your name: Mara" in marked(meet)[0] and "Araivel" not in json.dumps(meet)
    assert len(marked(scene)) == len(scene) == 1
    # Each part of a chapter has its own surroundings. The instructions before them are the same.
    assert len(marked(edit)) == 2 and "A sailor." in edit[-1]["text"] and "cache_control" not in edit[-1]


async def embed(ai, texts=("One", "Two"), token=None, **more):
    return await post("/api/writer/embed", {"ai": ai, "texts": list(texts), **more}, token)


async def test_vectors_come_back_one_length_and_in_order(provider):
    provider.answers = {"a": EMPTY, "b": 768}
    reply = (await embed(ai("gemini", "a", "b"))).json()
    assert reply["model"] == "gemini/gemini-embedding-001" and reply["tokens"] == 5
    assert [len(v) for v in reply["vectors"]] == [1024, 1024]
    assert sum(x * x for x in reply["vectors"][1]) == pytest.approx(1, abs=1e-3) and reply["vectors"][1][-1] == 0
    assert [(f["key"], f["reason"]) for f in reply["failures"]] == [("id-a", "out_of_balance")]
    assert provider.calls[1]["body"]["dimensions"] == 1024


async def test_an_ai_that_cant_make_vectors_is_refused(provider):
    assert (await embed(ai("anthropic", "a"))).status_code == 422
    assert (await embed(ai("gemini", "a"), [" "])).status_code == 422
    assert not provider.calls


async def test_vectors_with_a_saved_key_need_a_sign_in(provider, token, seal_keys):
    seal_keys(MASTER)
    provider.answers = {"a": 1024}
    ai = sealed_ai("mistral", sealed_for("mistral"))
    assert (await embed(ai)).status_code == 401
    assert (await embed(ai, token=token(sub="writer-b"))).json()["vectors"] == []
    assert len((await embed(ai, token=token())).json()["vectors"]) == 2


async def test_a_key_that_may_not_make_vectors_can_still_write(provider):
    provider.answers = {"a": (401, {"error": {"message": "You have insufficient permissions for this operation. "
                                                         "Missing scopes: model.request."}})}
    [failure] = (await embed(ai("openai", "a"))).json()["failures"]
    assert (failure["reason"], failure["state"]) == ("model_or_endpoint_not_found", "missing")


async def test_vectors_that_are_too_long_are_not_cut(provider):
    provider.answers = {"a": 3072}
    reply = (await embed(ai("mistral", "a"))).json()
    assert reply["vectors"] == [] and reply["failures"][0]["reason"] == "invalid_output"


async def test_a_long_chapter_is_cut_to_a_small_window_before_it_is_summed_up(provider, monkeypatch):
    monkeypatch.setattr(get_settings(), "ALLOW_LOCAL_AI", True)
    provider.answers = {"local": ["They walk down."]}
    text = "START " + "word " * 11_000 + "END"
    await ask({"provider": "ollama", "model": "m", "address": f"127.0.0.1:{provider.port}"}, task="summary", text=text)
    asked = json.dumps(provider.calls[0]["body"]["messages"])
    assert "START" in asked and "END" in asked and len(asked) < 4096 * 5


@pytest.mark.parametrize("task, said", [("bible", "story bible"), ("match", "one and the same"), ("veil", "surprises"), ("sift", "complete points"), ("compare", "verdict"), ("told", "just told"), ("conflicts", "continuity"), ("review", "across it")])
def test_importing_and_checking_send_only_what_they_were_handed(task, said):
    system, messages, answer = prompt(task=task, context="Kevin may betray Mara.", text="ignored")
    assert said in system
    assert messages == [{"role": "user", "content": "Kevin may betray Mara."}]
    assert answer == 8000


async def test_a_model_that_cannot_hold_the_whole_text_is_passed_over(provider, monkeypatch):
    monkeypatch.setattr(get_settings(), "ALLOW_LOCAL_AI", True)
    monkeypatch.setattr(get_settings(), "LOCAL_CONTEXT_TOKENS", 4096)
    provider.answers = {"local": ["half"], "a": ["{}"]}
    small = ai("ollama", address=f"127.0.0.1:{provider.port}")
    first, *rest = await ask(small, ai("gemini", "a"), task="bible", context="Kevin waits. " * 1500)
    assert (first["provider"], first["reason"]) == ("ollama", "bad_request")
    assert {"type": "text", "text": "{}"} in rest
    assert {"type": "text", "text": "half"} in await ask(small, task="bible", context="Kevin waits.")

def test_the_chat_hands_a_scene_over_only_when_the_page_can_show_the_change():
    entries = {"id": "entries", "name": "Everyone and everything in the notes", "text": "- [jay] Jay (person)", "tier": "story"}
    old = prompt(task="chat", text="too casual", pieces=[entries])[0]
    new = prompt(task="chat", text="too casual", pieces=[entries], pages=True)[0]
    assert '"do":"page"' not in old and "can't change the pages of the book, the plan" in old
    assert '"do":"page"' in new and "can't change the plan, decisions or settings" in new and "{fixed}" not in old + new


def test_a_few_words_after_an_answer_are_read_as_a_reply_to_it():
    entries = {"id": "entries", "name": "Everyone and everything in the notes", "text": "- [jay] Jay (person)", "tier": "story"}
    scene = {"id": "c1s4", "name": "Chapter 1, scene 4", "text": "They sat.", "tier": "found"}
    talk = [{"role": "user", "content": "provide me all characters list"}, {"role": "assistant", "content": "Jay, John."}]
    system, messages, _ = prompt(task="chat", text="with little descriptions", pieces=[entries, scene], pages=True, history=talk)
    assert messages[:2] == talk
    assert messages[-1]["content"].endswith("The author's message, a reply to what was just said:\nwith little descriptions")
    assert "Stay with what you two are talking about" in system and "Then it has none." in system


def test_an_asked_for_change_may_touch_the_story_and_an_edit_may_not():
    edit = prompt(task="edit", mode="deep", text="[P1] It was cold.", idea="Hint at the money")
    asked = prompt(task="edit", mode="deep", text="[P1] It was cold.", idea="Hint at the money", asked=True)
    assert "The story is not yours to change" in edit[0] and "as far as it leaves the story" in edit[1][-1]["content"]
    assert "The story is not yours to change" not in asked[0] and "the story itself may change" in asked[0]
    assert "Hint at the money" in asked[1][-1]["content"] and "leaves the story as it is" not in asked[1][-1]["content"]
