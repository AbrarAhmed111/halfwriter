"""
Logging Configuration.
One line for each thing that happened, with the id of the request it happened in.

What a writer wrote must never end up here, and an error's own message may quote it. So errors are
logged as what kind they were and where in the code, never what they said.
"""

import json
import logging
import re
import sys
import traceback
from contextvars import ContextVar
from datetime import datetime, timezone
from pathlib import Path
from typing import List

request_id: ContextVar[str] = ContextVar("request_id", default="")

# Nothing should log these. This is for the day something does.
_SECRETS = re.compile(r"\b(?:sk-|gsk_|csk-|AIza|sb_secret_|eyJ)[\w.\-]{6,}|\bv1\.[\w-]+\.[\w-]{16,}=*|[\w.+\-]+@[\w\-]+\.[\w.\-]+")
FRAMES = 12


def scrub(text: str) -> str:
    return _SECRETS.sub("[hidden]", text)


def what_failed(error: BaseException) -> str:
    """The kind of error. A group says what is in it, because its own name says nothing."""
    inside = getattr(error, "exceptions", None)
    if isinstance(inside, tuple) and inside:
        return " and ".join(sorted({what_failed(e) for e in inside}))
    return type(error).__name__


def where_failed(error: BaseException) -> List[str]:
    """Where in the code it was, the last place first."""
    inside = getattr(error, "exceptions", None)
    if isinstance(inside, tuple) and inside:
        return where_failed(inside[0])
    frames = traceback.extract_tb(error.__traceback__, limit=-FRAMES)
    return [f"{Path(f.filename).name}:{f.lineno} {f.name}" for f in reversed(frames)]


class SafeFormatter(logging.Formatter):
    """Lines to read in a console, or JSON to search on a host. `extra={"facts": {...}}` adds to either."""

    def __init__(self, as_json: bool = False):
        super().__init__()
        self.as_json = as_json

    def format(self, record: logging.LogRecord) -> str:
        message = record.getMessage()
        if record.name == "asyncio":
            # The lines after the first describe the task, and quote its error.
            message = message.partition("\n")[0]
        facts = dict(getattr(record, "facts", {}))
        if record.exc_info and record.exc_info[1]:
            facts.update(error=what_failed(record.exc_info[1]), at=where_failed(record.exc_info[1]))
        at = datetime.fromtimestamp(record.created, timezone.utc)
        if self.as_json:
            return json.dumps({
                "time": at.isoformat(timespec="milliseconds"), "level": record.levelname.lower(), "logger": record.name,
                **({"request": request_id.get()} if request_id.get() else {}), "message": scrub(message), **facts,
            }, ensure_ascii=False)
        parts = [at.astimezone().strftime("%H:%M:%S"), f"{record.levelname:<7}", record.name]
        if request_id.get():
            parts.append(request_id.get()[:8])
        return " | ".join([*parts, " ".join([scrub(message), *(f"{k}={v}" for k, v in facts.items())])])


def setup_logging(log_level: str = "INFO", as_json: bool = False) -> None:
    """Configures structured console logging."""
    numeric_level = getattr(logging, log_level.upper(), logging.INFO)

    # A console that can't show a symbol gets its code instead of an error for every line.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="backslashreplace")

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(SafeFormatter(as_json))
    logging.basicConfig(level=numeric_level, handlers=[handler], force=True)

    # Silence overly verbose external libraries. The AI SDKs would print whole requests, and the HTTP
    # libraries under them a header they can't send, key and all. The SDKs may use either generation.
    for name in ("openai", "anthropic", "httpx", "httpcore", "httpx2", "httpcore2"):
        logging.getLogger(name).setLevel(logging.WARNING)
