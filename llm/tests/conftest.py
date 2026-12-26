"""
Pytest configuration and shared test fixtures.
Ensures the application directory is in sys.path and that no test can reach a real provider.
"""

import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

# Ensure app and starter root are discoverable in test runs
STARTER_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if STARTER_ROOT not in sys.path:
    sys.path.insert(0, STARTER_ROOT)


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True)
def no_real_keys(monkeypatch):
    """The developer's own llm/.env may hold live keys. Tests start with none of them loaded."""
    from src.app.services import gateway

    monkeypatch.setattr(gateway, "deployments", [])


ISSUER = "https://x.test/auth/v1"


def use_url(monkeypatch, url):
    """Settings of the test's own, never the developer's .env."""
    from src.app.core import accounts
    from src.app.core.config import Settings

    monkeypatch.setattr(accounts, "get_settings", lambda: Settings(_env_file=None, SUPABASE_URL=url))


def claims(issuer=ISSUER, **changes):
    all_claims = {"iss": issuer, "aud": "authenticated", "sub": "writer-a", "exp": int(time.time()) + 60, **changes}
    return {name: value for name, value in all_claims.items() if value is not None}


@pytest.fixture(scope="module")
def private_key():
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture
def token(monkeypatch, private_key):
    """Makes sign-in tokens that are accepted without fetching anything."""
    from src.app.core import accounts

    use_url(monkeypatch, "https://x.test")
    monkeypatch.setattr(accounts, "signing_key", lambda _: private_key.public_key())
    return lambda **changes: jwt.encode(claims(**changes), private_key, algorithm="ES256")


class FakeProvider:
    """
    A provider on this computer that speaks the OpenAI and Anthropic streaming formats.
    `answers` maps an API key to what it gets: a list of text pieces, or (status, body[, headers]).
    A None among the pieces cuts the connection there.
    """

    def __init__(self):
        self.answers = {}
        self.calls = []
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                key = self.headers.get("x-api-key") or self.headers["Authorization"].removeprefix("Bearer ")
                fake.calls.append({"key": key, "path": self.path, "body": body})
                answer = fake.answers.get((key, body["model"]), fake.answers.get(key, (401, {"error": "no such key"})))
                if isinstance(answer, tuple):
                    data = json.dumps(answer[1]).encode()
                    self.send_response(answer[0])
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(data)))
                    for name, value in (answer[2] if len(answer) > 2 else {}).items():
                        self.send_header(name, value)
                    self.end_headers()
                    self.wfile.write(data)
                    return
                if self.path.endswith("/embeddings"):
                    # For these, an answer is how many numbers each vector has.
                    vectors = [{"object": "embedding", "index": i, "embedding": [i + 1.0] * answer}
                               for i in range(len(body["input"]))]
                    data = json.dumps({"object": "list", "model": body["model"], "data": vectors,
                                       "usage": {"prompt_tokens": 5, "total_tokens": 5}}).encode()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                    return
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                claude = self.path.endswith("/messages")
                for event in (claude_events if claude else openai_events)(answer):
                    if event is None:
                        self.close_connection = True
                        return
                    data = event.encode()
                    self.wfile.write(f"{len(data):x}\r\n".encode() + data + b"\r\n")
                    self.wfile.flush()
                self.wfile.write(b"0\r\n\r\n")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.server.server_address[1]
        self.url = f"http://127.0.0.1:{self.port}"
        threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True).start()

    @property
    def tried(self):
        return [(c["key"], c["body"]["model"]) for c in self.calls]


def openai_events(pieces):
    def event(choices, **more):
        return "data: " + json.dumps(
            {"id": "x", "object": "chat.completion.chunk", "created": 1, "model": "m", "choices": choices, **more}
        ) + "\n\n"

    for piece in pieces:
        yield piece and event([{"index": 0, "delta": {"content": piece}, "finish_reason": None}])
    yield event([{"index": 0, "delta": {}, "finish_reason": "stop"}])
    yield event([], usage={"prompt_tokens": 7, "completion_tokens": 3, "total_tokens": 10})
    yield "data: [DONE]\n\n"


def claude_events(pieces):
    def event(kind, **data):
        return f"event: {kind}\ndata: {json.dumps({'type': kind, **data})}\n\n"

    yield event("message_start", message={
        "id": "m", "type": "message", "role": "assistant", "model": "m", "content": [], "stop_reason": None,
        "stop_sequence": None, "usage": {"input_tokens": 7, "output_tokens": 1}})
    yield event("content_block_start", index=0, content_block={"type": "text", "text": ""})
    for piece in pieces:
        yield piece and event("content_block_delta", index=0, delta={"type": "text_delta", "text": piece})
    yield event("content_block_stop", index=0)
    yield event("message_delta", delta={"stop_reason": "end_turn", "stop_sequence": None}, usage={"output_tokens": 3})
    yield event("message_stop")


@pytest.fixture
def provider():
    fake = FakeProvider()
    yield fake
    fake.server.shutdown()
    fake.server.server_close()
