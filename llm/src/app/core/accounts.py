"""
Who is asking: turns a Supabase sign-in token into the writer's id.

Supabase signs tokens with a private key and publishes the public half, so no secret is kept here.
"""

from functools import lru_cache

import jwt

from .config import get_settings


class NotSignedIn(Exception):
    """The token is missing, expired, forged or for something else."""


class AccountsUnavailable(Exception):
    """This server can't check tokens: it isn't set up, or Supabase's public keys can't be had."""


class _PublicKeyClient(jwt.PyJWKClient):
    def get_signing_keys(self, refresh: bool = False):
        # Whatever goes wrong in getting the keys is the server's trouble, not the token's.
        try:
            return super().get_signing_keys(refresh)
        except Exception:
            raise AccountsUnavailable from None


@lru_cache(maxsize=1)
def _public_keys(url: str) -> _PublicKeyClient:
    try:
        return _PublicKeyClient(f"{url}/auth/v1/.well-known/jwks.json", lifespan=300, timeout=5)
    except jwt.PyJWKClientError:
        raise AccountsUnavailable from None


def _supabase_url() -> str:
    url = get_settings().SUPABASE_URL.rstrip("/")
    if not url:
        raise AccountsUnavailable
    return url


def signing_key(token: str):
    """The public key the token says it was signed with."""
    # Read the header first, so that nonsense is refused without fetching anything.
    kid = jwt.get_unverified_header(token).get("kid")
    return _public_keys(_supabase_url()).get_signing_key(kid)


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
