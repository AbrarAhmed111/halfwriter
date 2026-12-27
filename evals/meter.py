"""
Stands between HalfWriter's servers and Claude. Every AI call of the test goes through here, so the limit holds for all
of them, tries included.

In practice it answers by itself, spends nothing and works out what the call would have cost. The API key is known only
here: the apps under test send the name of the call in its place, and what was sent is filed under that name.
"""

import json
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "llm"))
from src.app.gateway.models import cost_of  # noqa: E402

CLAUDE = "https://api.anthropic.com"
# Claude's own figure for its newer tokenizer. English prose often takes fewer, so estimates are on the high side.
LETTERS = 2.5
SHORTEST_CACHED = 512
BUSY = (429, 500, 502, 503, 529)
# What an answer is taken to use in practice, thinking included. A guess: only a paid run can tell.
OUTPUT = {"judge": 3_000, "chat": 1_200, "talk": 600}
# Says nothing about any book, so it can't help or harm the next question.
PLAIN = "That is a fair thing to ask, and it deserves a careful reply. " * 9


def blocks_of(body):
    """Everything that is sent, in order, with whether Claude is asked to keep it up to there."""
    system = body.get("system") or []
    parts = [system] if isinstance(system, str) else list(system)
    for m in body["messages"]:
        parts += [m["content"]] if isinstance(m["content"], str) else m["content"]
    return [(p, False) if isinstance(p, str) else (p.get("text", ""), "cache_control" in p) for p in parts]


def kind_of(name):
    return "judge" if name.startswith("judge") else "chat" if ".chat-" in name else "talk"


class Meter:
    def __init__(self, folder: Path, key=None, limit=0.0, claude=CLAUDE):
        self.folder, self.key, self.limit, self.claude = folder, key, limit, claude
        self.lock = threading.Lock()
        self.kept = {}
        self.held = 0.0
        self.log = folder / "calls.jsonl"
        (folder / "sent").mkdir(parents=True, exist_ok=True)
        lines = self.log.read_text("utf8").splitlines() if self.log.exists() else []
        self.spent = sum(json.loads(line)["cost"] for line in lines)

    def worst(self, body):
        """The most a call can cost: every byte a token, all of it newly kept, and the longest answer allowed."""
        size = len(json.dumps(body, ensure_ascii=False).encode())
        cost = cost_of(body["model"], {"prompt_tokens": size, "cache_write_tokens": size, "completion_tokens": body["max_tokens"]})
        if cost is None:
            raise ValueError(f"The price of {body['model']} isn't known, so no limit can be kept")
        return cost

    def hold(self, body):
        worst = self.worst(body)
        with self.lock:
            if self.key and self.spent + self.held + worst > self.limit:
                return None
            self.held += worst
        return worst

    def settle(self, name, body, held, usage):
        cost = held if usage is None else cost_of(body["model"], usage) or 0.0
        with self.lock:
            self.held -= held
            self.spent += cost
            with self.log.open("a", encoding="utf8") as f:
                f.write(json.dumps({"name": name, "model": body["model"], "usage": usage, "cost": cost, "real": bool(self.key)}) + "\n")
        (self.folder / "sent" / f"{name}.json").write_text(json.dumps(body, ensure_ascii=False), "utf8")

    def release(self, held):
        with self.lock:
            self.held -= held

    def pretend(self, name, body):
        """What Claude would report: what it still had from earlier calls, what it keeps now, and the rest."""
        group = name.rsplit(".", 1)[0]
        size = cached = marked = 0
        before, new = "", []
        with self.lock:
            kept = self.kept.setdefault((group, name.rsplit("-", 1)[0]), set())
            for text, mark in blocks_of(body):
                before += "\0" + text
                size += round(len(text) / LETTERS)
                if hash(before) in kept:
                    cached = size
                if mark and size >= SHORTEST_CACHED:
                    marked = size
                    new.append(hash(before))
            kept.update(new)
        output = OUTPUT[kind_of(name)]
        return {"prompt_tokens": size, "cached_tokens": cached, "cache_write_tokens": max(0, marked - cached), "completion_tokens": output}


def usage_from(seen):
    if "output_tokens" not in seen:
        return None
    cached, written = seen.get("cache_read_input_tokens") or 0, seen.get("cache_creation_input_tokens") or 0
    return {"prompt_tokens": seen.get("input_tokens", 0) + cached + written, "cached_tokens": cached,
            "cache_write_tokens": written, "completion_tokens": seen["output_tokens"]}


def handler_for(meter: Meter):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"

        def log_message(self, *_):
            pass

        def reply(self, status, data, kind="application/json"):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.end_headers()
            self.wfile.write(data if isinstance(data, bytes) else json.dumps(data).encode())

        def refuse(self, why):
            with meter.lock, (meter.folder / "refused.txt").open("a", encoding="utf8") as f:
                f.write(f"{self.path}: {why}\n")
            self.reply(400, {"type": "error", "error": {"type": "invalid_request_error", "message": why}})

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            # The SDK sends its key as a bearer token.
            name = self.headers.get("x-api-key") or self.headers.get("authorization", "").removeprefix("Bearer ")
            if not name.replace(".", "").replace("-", "").isalnum():
                return self.refuse("This call has no name")
            if self.path.split("?")[0] != "/v1/messages":
                return self.refuse("Only messages go through here")
            try:
                held = meter.hold(body)
            except ValueError as error:
                return self.refuse(str(error))
            if held is None:
                return self.refuse("The spending limit of this run is reached")
            if meter.key:
                self.forward(name, body, held)
            else:
                self.pretend(name, body, held)

        def pretend(self, name, body, held):
            usage = meter.pretend(name, body)
            meter.settle(name, body, held, usage)
            text = PLAIN
            if "format" in body.get("output_config", {}):
                asked = json.loads(body["messages"][-1]["content"])["answers"]
                text = json.dumps({"answers": [{"id": a["id"], "must": ["yes"] * len(a["must"]), "never": ["no"] * len(a["never"]), "why": "practice"} for a in asked]})
            cached, written = usage["cached_tokens"], usage["cache_write_tokens"]
            read = {"input_tokens": usage["prompt_tokens"] - cached - written, "cache_read_input_tokens": cached, "cache_creation_input_tokens": written}
            message = {"id": "msg", "type": "message", "role": "assistant", "model": body["model"], "content": [], "stop_reason": None, "stop_sequence": None, "usage": {**read, "output_tokens": 1}}
            if not body.get("stream"):
                return self.reply(200, {**message, "content": [{"type": "text", "text": text}], "stop_reason": "end_turn", "usage": {**read, "output_tokens": usage["completion_tokens"]}})
            events = [
                {"type": "message_start", "message": message},
                {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
                {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}},
                {"type": "content_block_stop", "index": 0},
                {"type": "message_delta", "delta": {"stop_reason": "end_turn", "stop_sequence": None}, "usage": {"output_tokens": usage["completion_tokens"]}},
                {"type": "message_stop"},
            ]
            self.reply(200, "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events).encode(), "text/event-stream")

        def forward(self, name, body, held):
            headers = {k: v for k, v in self.headers.items() if k.lower() in ("content-type", "anthropic-version", "anthropic-beta")}
            headers["authorization"] = f"Bearer {meter.key}"
            settled = False
            try:
                with httpx.Client(timeout=600) as client:
                    for tried in range(5):
                        with client.stream("POST", meter.claude + self.path, json=body, headers=headers) as answer:
                            if answer.status_code in BUSY and tried < 4:
                                answer.read()
                                time.sleep(min(60, float(answer.headers.get("retry-after") or 2 ** (tried + 1))))
                                continue
                            if answer.status_code != 200:
                                # A refused call costs nothing.
                                data = answer.read()
                                meter.release(held)
                                settled = True
                                return self.reply(answer.status_code, data)
                            self.send_response(200)
                            self.send_header("Content-Type", answer.headers.get("content-type", ""))
                            self.end_headers()
                            seen, whole, text = {}, False, ""
                            if body.get("stream"):
                                for line in answer.iter_lines():
                                    self.wfile.write(f"{line}\n".encode())
                                    self.wfile.flush()
                                    if line.startswith("data:"):
                                        event = json.loads(line[5:])
                                        seen.update((event.get("message") or event).get("usage") or {})
                                        whole = whole or event["type"] == "message_stop"
                            else:
                                text = answer.read()
                                seen, whole = json.loads(text)["usage"], True
                                self.wfile.write(text)
                            # Without a final count, the most it can have cost is counted.
                            meter.settle(name, body, held, usage_from(seen) if whole else None)
                            settled = True
                            return
            finally:
                if not settled:
                    meter.settle(name, body, held, None)

    return Handler


def start(meter: Meter):
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler_for(meter))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_port}"
