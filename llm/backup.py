"""
Keeps a copy of every writer's work outside the database, for a Supabase plan that makes no backups of its own.

    python backup.py new-key                 makes the key that locks the copies
    python backup.py save D:/Backups         writes one locked file, and keeps the last 30
    python backup.py check FILE              opens a file and counts what is in it, without showing any of it
    python backup.py restore FILE            puts back what is missing. It never changes what is there
    python backup.py restore FILE --from OLD --to NEW   the same for one writer, into another account

Needs SUPABASE_URL, SUPABASE_SECRET_KEY and BACKUP_KEY in .env or the environment. The copies can't be opened without
BACKUP_KEY, so keep it somewhere else too. Nothing of what writers wrote is ever printed.
"""

import argparse
import gzip
import json
import os
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

import httpx
from cryptography.fernet import Fernet, InvalidToken

from src.app.core.config import get_settings

# Parents first. What the app makes again from a story (its memory and links) and the count of tokens stay out.
TABLES: Dict[str, str] = {
    "stories": "user_id,id",
    "ai_keys": "user_id,id",
    "story_talks": "user_id,story_id,id",
    "bible_imports": "user_id,story_id,id",
    "story_edits": "user_id,story_id,id",
    "story_versions": "user_id,story_id,id",
    "story_readings": "user_id,story_id,scene_id",
}
PAGE = 50  # A story can be a few megabytes.
KEEP = 30


class Stop(Exception):
    """Ends with a sentence for whoever runs this."""


def _need(name: str) -> str:
    value = get_settings().lookup(name) if name == "BACKUP_KEY" else getattr(get_settings(), name)
    value = value.get_secret_value() if hasattr(value, "get_secret_value") else value
    if not (value or "").strip():
        raise Stop(f"{name} isn't set. See the top of backup.py.")
    return value.strip()


def _lock() -> Fernet:
    try:
        return Fernet(_need("BACKUP_KEY").encode())
    except ValueError:
        raise Stop("BACKUP_KEY isn't a key. Make one with: python backup.py new-key") from None


def connect(transport: Optional[httpx.BaseTransport] = None) -> httpx.Client:
    key = _need("SUPABASE_SECRET_KEY")
    headers = {"apikey": key}
    # Only the older service_role key is a token too.
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    return httpx.Client(base_url=_need("SUPABASE_URL").rstrip("/") + "/rest/v1", headers=headers, timeout=120,
                        transport=transport)


def _rows(db: httpx.Client, table: str) -> List[dict]:
    rows: List[dict] = []
    while True:
        answer = db.get(f"/{table}", params={"select": "*", "order": TABLES[table], "limit": PAGE, "offset": len(rows)})
        if answer.status_code != 200:
            raise Stop(f"Supabase refused to read {table} ({answer.status_code}). Nothing was saved.")
        page = answer.json()
        rows += page
        # Supabase may give fewer than asked for, so only an empty page is the end.
        if not page:
            return rows


def save(db: httpx.Client, folder: Path, now: Optional[datetime] = None) -> Path:
    data = {"made": (now or datetime.now(timezone.utc)).isoformat(), "tables": {t: _rows(db, t) for t in TABLES}}
    locked = _lock().encrypt(gzip.compress(json.dumps(data, ensure_ascii=False).encode()))
    folder.mkdir(parents=True, exist_ok=True)
    stamp = (now or datetime.now(timezone.utc)).strftime("%Y-%m-%d-%H%M%S")
    path, half = folder / f"halfwriter-{stamp}.backup", folder / f"halfwriter-{stamp}.half"
    half.write_bytes(locked)
    # A copy counts once it was opened again.
    if read(half)["tables"] != data["tables"]:
        raise Stop("The copy doesn't match what was read. The older ones are untouched.")
    half.replace(path)
    for old in sorted(folder.glob("halfwriter-*.backup"))[:-KEEP]:
        old.unlink()
    return path


def read(path: Path) -> dict:
    try:
        return json.loads(gzip.decompress(_lock().decrypt(path.read_bytes())))
    except InvalidToken:
        raise Stop("This file is damaged, or was locked with another BACKUP_KEY.") from None


def count(data: dict) -> str:
    return ", ".join(f"{len(rows)} {table}" for table, rows in data["tables"].items())


def restore(db: httpx.Client, data: dict, old: Optional[str] = None, new: Optional[str] = None) -> Counter:
    """Adds rows that are missing. One that exists stays as it is, whatever the copy says."""
    added: Counter = Counter()
    for table, key in TABLES.items():
        rows = [r for r in data["tables"].get(table, []) if not old or r["user_id"] == old]
        # A sealed key only opens for the account it was sealed for.
        if new and table == "ai_keys":
            continue
        rows = [{**r, "user_id": new} if new else r for r in rows]
        for i in range(0, len(rows), PAGE):
            answer = db.post(f"/{table}", params={"on_conflict": key}, json=rows[i:i + PAGE],
                             headers={"Prefer": "resolution=ignore-duplicates,return=representation"})
            if answer.status_code not in (200, 201):
                raise Stop(f"Supabase refused to write {table} ({answer.status_code}). What was added before stays. "
                           "The writer's account has to exist first.")
            added[table] += len(answer.json())
    return added


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    jobs = parser.add_subparsers(dest="job", required=True)
    jobs.add_parser("new-key")
    jobs.add_parser("save").add_argument("folder", type=Path)
    jobs.add_parser("check").add_argument("file", type=Path)
    back = jobs.add_parser("restore")
    back.add_argument("file", type=Path)
    back.add_argument("--from", dest="old")
    back.add_argument("--to", dest="new")
    asked = parser.parse_args(argv)
    try:
        if asked.job == "new-key":
            print(Fernet.generate_key().decode())
        elif asked.job == "save":
            with connect() as db:
                path = save(db, asked.folder)
            print(f"Saved {path} with {count(read(path))}.")
        elif asked.job == "check":
            data = read(asked.file)
            print(f"Made {data['made']}. Holds {count(data)}.")
        else:
            if bool(asked.old) != bool(asked.new):
                raise Stop("Give both --from and --to, or neither.")
            with connect() as db:
                added = restore(db, read(asked.file), asked.old, asked.new)
            print("Put back: " + ", ".join(f"{n} {table}" for table, n in added.items()) + ". The rest was there.")
    except (Stop, OSError, httpx.HTTPError) as problem:
        # An address holds no story, but it may hold a writer's id.
        print(problem if isinstance(problem, (Stop, OSError)) else "Supabase can't be reached.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    os.chdir(Path(__file__).parent)
    sys.exit(main())
