"""
Deleting an account, against a Supabase made up here. Nothing in this file can reach a real one.
"""

import json
import re
from pathlib import Path

import httpx
import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from src.app.core import deletion
from src.app.core.config import Settings
from src.app.core.deletion import BUCKETS
from src.app.core.limits import LIMITS, Limit
from src.app.main import app

EMILY = "11111111-1111-4111-8111-111111111111"
ADAM = "22222222-2222-4222-8222-222222222222"
SECRET = "sb_secret_made-up-for-this-test"
CONFIRM = {"confirm": "delete my account"}


class FakeSupabase:
    """Two writers with stories and pictures. `fail` maps a step to how often it fails before it works."""

    def __init__(self):
        self.users = {EMILY, ADAM}
        self.signed_out = set()
        self.rows = {EMILY: ["story", "memory", "talk", "import", "key", "usage"], ADAM: ["story"]}
        self.files = {f"{EMILY}/{i}.jpg" for i in range(230)} | {f"{EMILY}/old/deep/1.jpg", f"{ADAM}/1.jpg"}
        self.fail = {}
        self.asked = []
        self.key = SECRET

    def answer(self, request: httpx.Request) -> httpx.Response:
        path, body = request.url.path, json.loads(request.content or b"{}")
        step = {"GET": "user", "POST": "list"}.get(request.method) or ("files" if "/storage/" in path else "delete")
        self.asked.append(step)
        assert request.url.host == "x.test"
        assert request.headers["apikey"] == self.key
        if self.fail.get(step):
            self.fail[step] -= 1
            raise httpx.ConnectError(f"{path} {request.headers['apikey']}")
        if step == "user":
            writer = jwt.decode(request.headers["Authorization"][7:], options={"verify_signature": False})["sub"]
            if writer not in self.users:
                return httpx.Response(403, json={"code": 403, "error_code": "user_not_found"})
            if writer in self.signed_out:
                return httpx.Response(403, json={"code": 403, "error_code": "session_not_found"})
            return httpx.Response(200, json={"id": writer})
        # What only the server's own key may do. Supabase refuses a newer key sent as a token.
        expected = f"Bearer {self.key}" if self.key.startswith("eyJ") else None
        assert request.headers.get("Authorization") == expected
        if step == "list":
            assert path == "/storage/v1/object/list/avatars"
            inside = body["prefix"] + "/"
            names = sorted({f[len(inside):].partition("/")[::2] for f in self.files if f.startswith(inside)})
            seen = dict.fromkeys((name, not deeper) for name, deeper in names)
            items = [{"name": name, "id": "a" if is_file else None} for name, is_file in seen]
            return httpx.Response(200, json=items[body["offset"]:][:body["limit"]])
        if step == "files":
            assert path == "/storage/v1/object/avatars"
            self.files -= set(body["prefixes"])
            return httpx.Response(200, json=[])
        writer = path.removeprefix("/auth/v1/admin/users/")
        if writer not in self.users:
            return httpx.Response(404, json={"error_code": "user_not_found"})
        if any(f.startswith(writer) for f in self.files):
            return httpx.Response(500, json={"msg": "Database error deleting user"})
        self.users.remove(writer)
        del self.rows[writer]  # Every table cascades: see the test of the migrations below.
        return httpx.Response(200, json={})

    @property
    def left(self):
        return self.users, self.rows, {f.partition("/")[0] for f in self.files}


ONLY_ADAM = ({ADAM}, {ADAM: ["story"]}, {ADAM})


@pytest.fixture
def supabase(monkeypatch):
    fake = FakeSupabase()
    real = httpx.AsyncClient
    monkeypatch.setattr(deletion.httpx, "AsyncClient",
                        lambda **more: real(**more, transport=httpx.MockTransport(fake.answer)))
    monkeypatch.setitem(LIMITS, "/api/account/delete", Limit(burst=10_000, per_minute=60_000, max_bytes=1_000))

    def use(key):
        fake.key = key
        monkeypatch.setattr(deletion, "get_settings", lambda: Settings(
            _env_file=None, SUPABASE_URL="https://x.test/", SUPABASE_SECRET_KEY=key))

    fake.use = use
    use(SECRET)
    return fake


async def ask(token=None, body=CONFIRM, **more):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    async with AsyncClient(transport=ASGITransport(app=app, client=("7.7.7.7", 7)), base_url="http://test") as client:
        return await client.post("/api/account/delete", json=body, headers=headers, **more)


async def test_everything_of_the_writer_goes_and_nothing_else(supabase, token):
    answer = await ask(token(sub=EMILY))
    assert (answer.status_code, answer.json()) == (200, {"deleted": True})
    assert supabase.left == ONLY_ADAM


async def test_an_older_key_works_too(supabase, token):
    supabase.use("eyJ-made-up")
    assert (await ask(token(sub=EMILY))).status_code == 200
    assert supabase.left == ONLY_ADAM


async def test_nobody_can_delete_someone_else(supabase, token):
    """Whose account it is comes from the token. Naming another anywhere changes nothing."""
    mine = token(sub=EMILY)
    others = {"user": ADAM, "user_id": ADAM, "id": ADAM, "sub": ADAM, "writer": ADAM}
    await ask(mine, {**CONFIRM, **others}, params=others)
    assert supabase.left == ONLY_ADAM


@pytest.mark.parametrize("changes", [{"exp": 1}, {"aud": "anon"}, {"iss": "https://evil.test/auth/v1"}])
async def test_a_bad_token_deletes_nothing(supabase, token, changes):
    assert (await ask(token(sub=EMILY, **changes))).status_code == 401
    assert (await ask()).status_code == 401
    assert not supabase.asked


async def test_a_token_that_was_signed_out_deletes_nothing(supabase, token):
    supabase.signed_out.add(EMILY)
    assert (await ask(token(sub=EMILY))).status_code == 401
    assert supabase.asked == ["user"]


@pytest.mark.parametrize("sub", ["writer-a", "../users", f"{ADAM}/..", "%2e%2e"])
async def test_an_id_that_is_none_goes_nowhere(supabase, token, sub):
    assert (await ask(token(sub=sub))).status_code == 401
    assert not supabase.asked


@pytest.mark.parametrize("body", [{}, {"confirm": "yes"}, {"confirm": True}, {"confirm": ""}])
async def test_it_has_to_be_confirmed(supabase, token, body):
    assert (await ask(token(sub=EMILY), body)).status_code == 422
    assert not supabase.asked


@pytest.mark.parametrize("step", ["user", "list", "files", "delete"])
async def test_asking_again_finishes_what_failed_halfway(supabase, token, step, caplog):
    supabase.fail[step] = 1
    first = await ask(token(sub=EMILY))
    assert first.status_code == 502
    # The stories go together with the sign-in, never before it.
    assert supabase.rows[EMILY]
    assert (await ask(token(sub=EMILY))).status_code == 200
    assert supabase.left == ONLY_ADAM
    for private in (EMILY, SECRET):
        assert private not in caplog.text and private not in first.text


async def test_asking_again_when_the_answer_was_lost(supabase, token):
    """The account is gone, and a picture that slipped in meanwhile goes too."""
    await ask(token(sub=EMILY))
    supabase.files.add(f"{EMILY}/late.jpg")
    assert (await ask(token(sub=EMILY))).status_code == 200
    assert supabase.left == ONLY_ADAM


async def test_without_a_key_it_is_off(supabase, token):
    supabase.use("")
    answer = await ask(token(sub=EMILY))
    assert answer.status_code == 503
    assert not supabase.asked


def test_the_key_never_shows():
    assert SECRET not in repr(Settings(_env_file=None, SUPABASE_SECRET_KEY=SECRET))


def test_everything_a_writer_keeps_goes_with_their_sign_in():
    """
    A new table or bucket has to join in. A table with a `user_id` needs `on delete cascade`, to the sign-in or to a
    table that has it, and a bucket belongs in BUCKETS.
    """
    folder = Path(__file__).resolve().parents[2] / "supabase" / "migrations"
    sql = "\n".join(re.sub(r"--.*", "", f.read_text(encoding="utf-8")) for f in sorted(folder.glob("*.sql")))
    tables = dict(re.findall(r"create table (?:if not exists )?public\.(\w+) \((.*?)\n\);", sql, re.S | re.I))
    assert {"stories", "story_memory", "story_links", "story_talks", "bible_imports", "ai_keys", "ai_usage"} <= set(tables)

    def goes(table, seen=()):
        hangs_on = re.findall(r"references (auth\.users|public\.\w+)\s*\([^)]*\) on delete cascade", tables[table], re.I)
        return any(on == "auth.users" or (on[7:] in tables and on[7:] not in seen and goes(on[7:], (*seen, table)))
                   for on in hangs_on)

    assert not [table for table in tables if not goes(table)]
    buckets = re.findall(r"insert into storage\.buckets.*?values\s*\('([\w-]+)'", sql, re.S | re.I)
    assert set(buckets) == set(BUCKETS)
