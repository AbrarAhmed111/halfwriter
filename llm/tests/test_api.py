"""
What anyone can see of the server without signing in.
"""

from httpx import ASGITransport, AsyncClient

from src.app.core.config import Settings
from src.app.main import app


async def get(path):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        return await client.get(path)


async def test_it_says_that_it_is_up():
    assert (await get("/")).json() == {"service": "HalfWriter", "status": "running"}
    assert (await get("/health")).json() == {"status": "healthy"}


async def test_the_starter_chat_is_gone():
    assert (await get("/api/chat/fast-prompts")).status_code == 404


def test_the_map_of_the_server_is_for_developers():
    """Read in a fresh process, because the app is made once from its settings."""
    import os
    import subprocess
    import sys

    code = "from src.app.main import app; print(app.docs_url, app.redoc_url, app.openapi_url)"
    shown = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, check=True,
                           env={**os.environ, "ENVIRONMENT": "production"})
    assert shown.stdout.split() == ["None"] * 3
    assert Settings(_env_file=None).ENVIRONMENT == "development"
