"""
Deleting a writer's account, with everything in it.

Only the sign-in itself has to be deleted: every table hangs on it with `on delete cascade`, so the database removes
all of a writer's rows with it, or none if that fails. Files are the exception. Supabase keeps a sign-in that still
owns some, so they go first.

Every step can be done again, so whatever went wrong halfway, asking once more finishes the job.
"""

import uuid
from typing import List

import httpx

from .accounts import NotSignedIn
from .config import get_settings

# Every bucket that keeps files in a folder named after their writer. tests/test_deletion.py checks the migrations.
BUCKETS = ("avatars",)
PAGE = 100


class DeletionOff(Exception):
    """This server has no key that may delete accounts."""


class NotFinished(Exception):
    """Supabase couldn't be reached or refused. Says which step, never what Supabase answered."""


def _client() -> httpx.AsyncClient:
    settings = get_settings()
    key = settings.SUPABASE_SECRET_KEY.get_secret_value().strip()
    if not key or not settings.SUPABASE_URL:
        raise DeletionOff
    headers = {"apikey": key}
    # Only the older service_role key is a token too. Supabase refuses a newer one that is sent as such.
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    return httpx.AsyncClient(base_url=settings.SUPABASE_URL.rstrip("/"), headers=headers, timeout=60)


def _code(response: httpx.Response) -> str:
    """Supabase's name for what went wrong."""
    try:
        body = response.json()
    except ValueError:
        return ""
    return str(body.get("error_code") or body.get("code") or "") if isinstance(body, dict) else ""


async def _still_there(supabase: httpx.AsyncClient, writer: str, token: str) -> bool:
    """
    Whether the account is. A token stays good for a while after signing out, so Supabase is asked too:
    for this, a sign-in that has ended is not enough.
    """
    response = await supabase.get("/auth/v1/user", headers={"Authorization": f"Bearer {token}"})
    if response.status_code in (401, 403, 404):
        if _code(response) == "user_not_found":
            return False
        raise NotSignedIn
    if response.status_code != 200:
        raise NotFinished("asking for the account")
    if response.json().get("id") != writer:
        raise NotSignedIn
    return True


async def _files(supabase: httpx.AsyncClient, bucket: str, folder: str) -> List[str]:
    found: List[str] = []
    folders = [folder]
    while folders:
        inside = folders.pop()
        offset = 0
        while True:
            response = await supabase.post(f"/storage/v1/object/list/{bucket}",
                                           json={"prefix": inside, "limit": PAGE, "offset": offset})
            if response.status_code != 200:
                raise NotFinished("listing files")
            items = response.json()
            for item in items:
                # A folder is only a part of names, so it has no id of its own.
                (found if item.get("id") else folders).append(f"{inside}/{item['name']}")
            if len(items) < PAGE:
                break
            offset += PAGE
    return found


async def _delete_files(supabase: httpx.AsyncClient, writer: str) -> None:
    for bucket in BUCKETS:
        found = await _files(supabase, bucket, writer)
        for i in range(0, len(found), PAGE):
            response = await supabase.request("DELETE", f"/storage/v1/object/{bucket}",
                                              json={"prefixes": found[i:i + PAGE]})
            if response.status_code != 200:
                raise NotFinished("deleting files")


async def delete_account(writer: str, token: str) -> None:
    """Deletes the account of the writer `token` was issued to. Fine to repeat, also once it is gone."""
    try:
        # It becomes part of an address and a folder's name.
        writer = str(uuid.UUID(writer))
    except ValueError:
        raise NotSignedIn from None
    async with _client() as supabase:
        try:
            if await _still_there(supabase, writer, token):
                await _delete_files(supabase, writer)
                response = await supabase.request("DELETE", f"/auth/v1/admin/users/{writer}",
                                                  json={"should_soft_delete": False})
                if response.status_code not in (200, 204, 404):
                    raise NotFinished("deleting the account")
            # Another tab may have added a picture meanwhile.
            await _delete_files(supabase, writer)
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
            # `from None`: an address in these holds the writer's id.
            raise NotFinished("reaching Supabase") from None
