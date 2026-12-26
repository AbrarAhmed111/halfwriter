"""
API Integration Tests for LLM RAG Starter.
Tests /health, /api/chat, /api/chat/fast-prompts, and CORS headers.
Completely mocked (zero tokens consumed).
"""

from datetime import datetime, timezone

import pytest
from httpx import ASGITransport, AsyncClient
from unittest.mock import patch, AsyncMock

from src.app.main import app
from src.app.gateway import PROVIDERS, GatewayResult, KeyAccess, deployments_of
from src.app.rag import RAGPipeline
from src.app.services import chat_service, gateway


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.asyncio
async def test_root():
    """Test root endpoint returns service info."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/")
        assert response.status_code == 200
        data = response.json()
        assert "service" in data
        assert "endpoints" in data


@pytest.mark.asyncio
async def test_health():
    """Test health check endpoint."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        assert "rag_index" in data
        assert "gateway" in data


@pytest.mark.asyncio
async def test_health_says_what_each_key_is_doing(monkeypatch):
    """Each key shows its status and when it is back, and never the key itself."""
    deployments = deployments_of(PROVIDERS["groq"], [KeyAccess(s, f"sk-secret-{s}") for s in "abc"], "main", "")
    deployments[0].mark_cooldown(90, "rate_limit_or_quota")
    deployments[1].mark_disabled("invalid_api_key")
    monkeypatch.setattr(gateway, "deployments", deployments)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/health")
    shown = response.json()["gateway"]["deployments"]
    assert [(d["status"], d["reason"]) for d in shown] == [
        ("rate_limited", "rate_limit_or_quota"), ("invalid", "invalid_api_key"), ("available", None)]
    back = datetime.fromisoformat(shown[0]["available_again"]) - datetime.now(timezone.utc)
    assert 60 < back.total_seconds() <= 90
    assert shown[1]["available_again"] is None and shown[2]["available_again"] is None
    assert "sk-secret" not in response.text


@pytest.mark.asyncio
async def test_get_fast_prompts():
    """Test GET /api/chat/fast-prompts endpoint."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/api/chat/fast-prompts")
        assert response.status_code == 200
        data = response.json()
        assert "prompts" in data
        assert len(data["prompts"]) >= 3
        for p in data["prompts"]:
            assert "label" in p
            assert "prompt" in p
            assert "category" in p


@pytest.mark.asyncio
async def test_chat_conversational_canned():
    """Test POST /api/chat with conversational greeting bypasses LLM (0 tokens)."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        payload = {"messages": [{"role": "user", "content": "Hello!"}]}
        response = await client.post("/api/chat", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["provider"] == "canned_response"
        assert data["intent"] == "greeting"
        assert data["usage"]["total_tokens"] == 0
        assert len(data["reply"]) > 5


@pytest.mark.asyncio
async def test_chat_domain_query_via_gateway(tmp_path, monkeypatch):
    """Test POST /api/chat with technical query retrieves context and routes to gateway."""
    (tmp_path / "guide.md").write_text("# Guide\n\nAuthenticate API requests with a Bearer token.\n", encoding="utf-8")
    monkeypatch.setattr(chat_service, "rag", RAGPipeline(knowledge_dir=str(tmp_path)))
    mock_return = GatewayResult(
        text="API requests are authenticated by passing your API key in the Authorization header.",
        provider="Primary Mock Provider",
        model="mock-model",
        usage={"prompt_tokens": 40, "completion_tokens": 20, "total_tokens": 60},
    )

    with patch("src.app.services.chat_service.gateway.generate", new_callable=AsyncMock) as mock_gen:
        mock_gen.return_value = mock_return

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            payload = {"messages": [{"role": "user", "content": "How do I authenticate API requests?"}]}
            response = await client.post("/api/chat", json=payload)
            assert response.status_code == 200
            data = response.json()
            assert data["provider"] == "Primary Mock Provider"
            assert data["model"] == "mock-model"
            assert data["usage"]["total_tokens"] == 60
            assert len(data["sources"]) >= 1
            mock_gen.assert_called_once()
