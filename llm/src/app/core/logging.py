"""
Logging Configuration.
Sets up standardized console logging format for the application.
"""

import logging
import sys


def setup_logging(log_level: str = "INFO") -> None:
    """Configures structured console logging."""
    numeric_level = getattr(logging, log_level.upper(), logging.INFO)

    # A console that can't show a symbol gets its code instead of an error for every line.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="backslashreplace")

    logging.basicConfig(
        level=numeric_level,
        format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
        datefmt="%H:%M:%S",
        stream=sys.stdout,
        force=True,
    )

    # Silence overly verbose external libraries. The AI SDKs would print whole requests, and the HTTP
    # libraries under them a header they can't send, key and all. The SDKs may use either generation.
    for name in ("openai", "anthropic", "httpx", "httpcore", "httpx2", "httpcore2"):
        logging.getLogger(name).setLevel(logging.WARNING)
