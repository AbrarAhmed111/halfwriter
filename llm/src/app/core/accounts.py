"""
Who is asking: turns a Supabase sign-in token into the writer's id.

Supabase signs tokens with a private key and publishes the public half, so no secret is kept here.
"""

import threading
import time
from functools import lru_cache

import jwt

from .config import get_settings


class NotSignedIn(Exception):
    """The token is missing, expired, forged or for something else."""


class AccountsUnavailable(Exception):
    """This server can't check tokens: it isn't set up, or Supabase's public keys can't be had."""


class _PublicKeys:
    """
    Supabase's public keys, cached.

    PyJWKClient's own cache holds one lock over every lookup and starts its cooldown only after a
    successful fetch, so during an outage made-up tokens would queue everyone behind failing fetches.
    Here it only fetches.
    """

    LIFESPAN = 300
    REFETCH_AFTER = 30  # For a key that isn't cached.
    RETRY_AFTER = 10  # For a fetch that failed.

    def __init__(self, url: str):
        self._client = jwt.PyJWKClient(f"{url}/auth/v1/.well-known/jwks.json", cache_jwk_set=False, timeout=5)
        self._lock = threading.Lock()
        self._cache = ({}, float("-inf"))  # Keys by id, and when they were fetched.
        self._failed_at = float("-inf")

    def _cached(self, kid):
        keys, fetched_at = self._cache
        return keys.get(kid) if time.monotonic() - fetched_at < self.LIFESPAN else None

    def get(self, kid):
        # A cached key never waits for the lock, so a slow fetch holds up only those who need it.
        key = self._cached(kid)
        if key:
            return key
        with self._lock:
            key = self._cached(kid)
            if key:
                return key
            if time.monotonic() - self._failed_at < self.RETRY_AFTER:
                raise AccountsUnavailable
            if time.monotonic() - self._cache[1] >= self.REFETCH_AFTER:
                self._fetch()
            key = self._cached(kid)
        if not key:
            raise jwt.PyJWKClientError("No public key has this id")
        return key

    def _fetch(self):
        # Whatever goes wrong in getting the keys is the server's trouble, not the token's.
        try:
            keys = {key.key_id: key for key in self._client.get_signing_keys()}
        except Exception:
            self._failed_at = time.monotonic()
            raise AccountsUnavailable from None
        self._cache = (keys, time.monotonic())


@lru_cache(maxsize=1)
def _public_keys(url: str) -> _PublicKeys:
    try:
        return _PublicKeys(url)
    except (jwt.PyJWKClientError, ValueError):  # Not a web address.
        raise AccountsUnavailable from None


def _supabase_url() -> str:
    url = get_settings().SUPABASE_URL.rstrip("/")
    if not url:
        raise AccountsUnavailable
    return url


def signing_key(token: str):
    """The public key the token says it was signed with."""
    # Read the header first, so that nonsense is refused without fetching anything.
    header = jwt.get_unverified_header(token)
    if header.get("alg") != "ES256":
        raise jwt.InvalidAlgorithmError("Not ES256")
    return _public_keys(_supabase_url()).get(header.get("kid"))


def writer_of(token: str) -> str:
    """The id of the writer the token was issued to. Blocks while public keys are fetched."""
    issuer = f"{_supabase_url()}/auth/v1"
    # `from None` keeps the token and its claims out of tracebacks.
    try:
        claims = jwt.decode(token, signing_key(token), algorithms=["ES256"], audience="authenticated",
                            # No iat check: this server's clock may run behind Supabase's, and leeway would stretch exp.
                            issuer=issuer, options={"require": ["exp", "sub"], "verify_iat": False})
    except jwt.PyJWKClientConnectionError:
        raise AccountsUnavailable from None
    except (jwt.PyJWTError, ValueError):  # ValueError: text that can't be encoded.
        raise NotSignedIn from None
    if not claims["sub"]:
        raise NotSignedIn
    return claims["sub"]
