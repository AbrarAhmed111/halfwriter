import io
import logging
import sys

from src.app.core.logging import setup_logging


def test_symbols_survive_a_console_that_cannot_show_them(monkeypatch, capsys):
    """Windows gives a program whose output is piped, as `npm run dev` does, an old character set."""
    out = io.TextIOWrapper(io.BytesIO(), encoding="cp1252")
    root = logging.getLogger()
    handlers, level = root.handlers[:], root.level
    monkeypatch.setattr(sys, "stdout", out)
    try:
        setup_logging("INFO")
        logging.getLogger("test").info("✅ answered")
        out.flush()
    finally:
        root.handlers[:], root.level = handlers, level
    assert b"answered" in out.buffer.getvalue()
    assert "Logging error" not in capsys.readouterr().err


def test_sdks_never_print_requests():
    setup_logging("DEBUG")
    try:
        assert all(not logging.getLogger(name).isEnabledFor(logging.INFO) for name in 
                   ("openai", "anthropic", "httpx", "httpcore", "httpx2", "httpcore2"))
    finally:
        logging.getLogger().setLevel(logging.INFO)
