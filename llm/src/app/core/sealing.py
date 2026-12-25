"""
Sealing writers' AI keys, so they can be saved to an account without anyone reading them there.

`SEAL_KEYS` is `name:base64` pairs, comma-separated, each holding 32 bytes. The first one seals
and every one opens, so a master key can be replaced without losing what the old one sealed.
A sealed key is `v1.<name>.<base64url of nonce and ciphertext>`.
"""

import base64
import hmac
import json
import os
import re
from functools import lru_cache

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import get_settings

NONCE_BYTES = 12
BAD_SETTING = "SEAL_KEYS must be name:base64 pairs of 32 bytes each, comma-separated, with different names."


class CannotOpen(Exception):
    """The sealed key is damaged, belongs elsewhere, or its master key is gone."""


class SealingOff(Exception):
    """The server has no master key."""


def _bound_to(writer: str, provider: str, key_id: str) -> bytes:
    """What a sealed key is tied to: it opens only when all of this matches."""
    return json.dumps(["halfwriter-key", writer, provider, key_id]).encode()


class Sealer:
    def __init__(self, keys: str):
        self._ciphers = {}
        self._fingerprint_key = b""
        for entry in keys.split(","):
            name, _, encoded = entry.strip().partition(":")
            # Errors never quote the setting, and `from None` keeps an earlier one out of tracebacks.
            try:
                master = base64.b64decode(encoded, validate=True)
            except ValueError:
                raise ValueError(BAD_SETTING) from None
            if not re.fullmatch(r"[A-Za-z0-9_-]+", name) or name in self._ciphers or len(master) != 32:
                raise ValueError(BAD_SETTING)
            # Sealing and fingerprinting each get their own key, so neither can stand in for the other.
            self._ciphers[name] = AESGCM(hmac.digest(master, b"halfwriter seal", "sha256"))
            if not self._fingerprint_key:
                self._fingerprint_key = hmac.digest(master, b"halfwriter fingerprint", "sha256")

    def seal(self, writer: str, provider: str, key_id: str, secret: str) -> str:
        name, cipher = next(iter(self._ciphers.items()))
        nonce = os.urandom(NONCE_BYTES)
        data = nonce + cipher.encrypt(nonce, secret.encode(), _bound_to(writer, provider, key_id))
        return f"v1.{name}.{base64.urlsafe_b64encode(data).decode()}"

    def open(self, writer: str, provider: str, key_id: str, sealed: str) -> str:
        try:
            version, name, encoded = sealed.split(".")
            if version != "v1":
                raise CannotOpen
            data = base64.b64decode(encoded, altchars=b"-_", validate=True)
            plain = self._ciphers[name].decrypt(
                data[:NONCE_BYTES], data[NONCE_BYTES:], _bound_to(writer, provider, key_id))
            return plain.decode()
        except (ValueError, KeyError, InvalidTag):
            raise CannotOpen from None

    def fingerprint(self, writer: str, provider: str, secret: str) -> str:
        """The same for the same key, so it isn't saved twice. It can't be turned back into the key."""
        return hmac.digest(self._fingerprint_key, json.dumps([writer, provider, secret]).encode(), "sha256").hex()


@lru_cache()
def get_sealer() -> Sealer:
    keys = get_settings().SEAL_KEYS.get_secret_value()
    if not keys:
        raise SealingOff
    return Sealer(keys)
