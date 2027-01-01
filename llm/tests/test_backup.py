"""
Backups: everything comes back, nothing that is there gets overwritten, and no copy can be read without its key.
"""

import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest
from cryptography.fernet import Fernet

import backup
from src.app.core.config import Settings

STORY = "Emily buried the letter under the willow"


class Database:
    """Tables behind the few calls of Supabase's REST API that a backup makes."""

    def __init__(self, **tables):
        self.tables = {t: list(tables.get(t, [])) for t in backup.TABLES}
        self.status = 200

    def __call__(self, request):
        table, asked = request.url.path.split("/")[-1], request.url.params
        if self.status != 200:
            return httpx.Response(self.status, json={"message": STORY})
        rows, key = self.tables[table], backup.TABLES[table].split(",")
        if request.method == "GET":
            start = int(asked["offset"])
            return httpx.Response(200, json=rows[start:start + int(asked["limit"])])
        assert asked["on_conflict"] == backup.TABLES[table] and "ignore-duplicates" in request.headers["Prefer"]
        there = {tuple(r[k] for k in key) for r in rows}
        new = [r for r in json.loads(request.content) if tuple(r[k] for k in key) not in there]
        rows.extend(new)
        return httpx.Response(201, json=new)

    def open(self):
        return backup.connect(httpx.MockTransport(self))


@pytest.fixture(autouse=True)
def settings(monkeypatch):
    made = Settings(_env_file=None, SUPABASE_URL="https://x.test", SUPABASE_SECRET_KEY="sb_secret_x",
                    BACKUP_KEY=Fernet.generate_key().decode())
    monkeypatch.setattr(backup, "get_settings", lambda: made)
    return made


def writer(name="a", stories=3):
    return {
        "stories": [{"user_id": name, "id": f"s{i:03}", "story": {"text": STORY}, "rev": "1"} for i in range(stories)],
        "story_talks": [{"user_id": name, "story_id": "s000", "id": "t", "talk": {}}],
        "ai_keys": [{"user_id": name, "id": "k", "sealed": "v1.x"}],
    }


def test_everything_comes_back(tmp_path):
    full = Database(**writer(stories=120))
    path = backup.save(full.open(), tmp_path)
    empty = Database()
    added = backup.restore(empty.open(), backup.read(path))
    assert empty.tables == full.tables and added["stories"] == 120


def test_what_is_there_is_never_changed(tmp_path):
    path = backup.save(Database(**writer()).open(), tmp_path)
    newer = Database(stories=[{"user_id": "a", "id": "s000", "story": "newer", "rev": "2"}])
    added = backup.restore(newer.open(), backup.read(path))
    assert newer.tables["stories"][0]["story"] == "newer" and added["stories"] == 2


def test_one_writer_can_move_to_another_account(tmp_path):
    both = writer("a")
    both["stories"] += writer("b")["stories"]
    path = backup.save(Database(**both).open(), tmp_path)
    fresh = Database()
    backup.restore(fresh.open(), backup.read(path), "a", "new")
    assert {r["user_id"] for r in fresh.tables["stories"]} == {"new"} and len(fresh.tables["stories"]) == 3
    assert fresh.tables["ai_keys"] == []


def test_a_copy_is_locked(tmp_path, monkeypatch):
    path = backup.save(Database(**writer()).open(), tmp_path)
    assert b"willow" not in path.read_bytes()
    monkeypatch.setattr(backup, "get_settings", lambda: Settings(
        _env_file=None, BACKUP_KEY="A" * 43 + "="))
    with pytest.raises(backup.Stop, match="another BACKUP_KEY"):
        backup.read(path)


def test_a_failed_read_leaves_the_older_copies(tmp_path):
    path = backup.save(Database(**writer()).open(), tmp_path)
    down = Database()
    down.status = 503
    with pytest.raises(backup.Stop) as problem:
        backup.save(down.open(), tmp_path)
    assert list(tmp_path.iterdir()) == [path] and STORY not in str(problem.value)


def test_only_the_last_ones_are_kept(tmp_path):
    (tmp_path / "my notes.txt").write_text("mine")
    start = datetime(2027, 1, 1, tzinfo=timezone.utc)
    for day in range(backup.KEEP + 3):
        backup.save(Database().open(), tmp_path, start + timedelta(days=day))
    names = sorted(p.name for p in tmp_path.glob("*.backup"))
    assert len(names) == backup.KEEP and names[0].startswith("halfwriter-2027-01-04")
    assert (tmp_path / "my notes.txt").exists()


def test_every_table_is_saved_or_left_out_on_purpose():
    sql = "".join(p.read_text(encoding="utf-8") for p in (Path(__file__).parents[2] / "supabase/migrations").glob("*.sql"))
    made = set(re.findall(r"create table (?:if not exists )?public\.(\w+)", sql))
    assert made - set(backup.TABLES) == {"story_memory", "story_links", "ai_usage"}
