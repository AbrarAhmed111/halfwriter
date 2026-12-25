"""
Sign-in tokens: only one that Supabase signed for this project names a writer.
"""

import json
import threading
import time
import urllib.request
from types import SimpleNamespace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from jwt.algorithms import ECAlgorithm, RSAAlgorithm

from src.app.core import accounts
from src.app.core.accounts import AccountsUnavailable, NotSignedIn, writer_of
from src.app.core.config import Settings

ISSUER = "https://x.test/auth/v1"


def use_url(monkeypatch, url):
    """Settings of the test's own, never the developer's .env."""
    monkeypatch.setattr(accounts, "get_settings", lambda: Settings(_env_file=None, SUPABASE_URL=url))


def claims(issuer=ISSUER, **changes):
    all_claims = {"iss": issuer, "aud": "authenticated", "sub": "writer-a", "exp": int(time.time()) + 60, **changes}
    return {name: value for name, value in all_claims.items() if value is not None}


@pytest.fixture(autouse=True)
def fresh_client():
    accounts._public_keys.cache_clear()
    yield
    accounts._public_keys.cache_clear()


@pytest.fixture(scope="module")
def private_key():
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture(scope="module")
def another_private_key():
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture
def token(monkeypatch, private_key):
    use_url(monkeypatch, "https://x.test")
    monkeypatch.setattr(accounts, "signing_key", lambda _: private_key.public_key())
    return lambda **changes: jwt.encode(claims(**changes), private_key, algorithm="ES256")


def test_a_good_token_names_its_writer(token):
    assert writer_of(token()) == "writer-a"


@pytest.mark.parametrize("changes", [
    {"exp": 1}, {"exp": None}, {"sub": None}, {"sub": ""}, {"sub": 7}, {"aud": "anon"}, {"aud": None},
    {"iss": "https://evil.test/auth/v1"}, {"iss": None}])
def test_other_tokens_are_refused(token, changes):
    sent = token(**changes)
    with pytest.raises(NotSignedIn) as e:
        writer_of(sent)
    assert str(e.value) == ""  # Nothing from the token in the message.


def test_a_token_signed_by_someone_else_is_refused(token, another_private_key):
    with pytest.raises(NotSignedIn):
        writer_of(jwt.encode(claims(), another_private_key, algorithm="ES256"))


def test_unsigned_and_shared_secret_tokens_are_refused(token):
    for forged in (jwt.encode(claims(), None, algorithm="none"),
                   jwt.encode(claims(), "s" * 32, algorithm="HS256")):
        with pytest.raises(NotSignedIn):
            writer_of(forged)


@pytest.mark.parametrize("nonsense", ["", "abc", "a.b.c", "é.é.é", "\ud800.a.b"])
def test_nonsense_is_refused(monkeypatch, nonsense):
    use_url(monkeypatch, "https://x.test")  # Refused before anything is fetched.
    with pytest.raises(NotSignedIn):
        writer_of(nonsense)


def test_no_supabase_url_means_unavailable(monkeypatch):
    use_url(monkeypatch, "")
    with pytest.raises(AccountsUnavailable):
        writer_of("abc")


def test_unreachable_public_keys_mean_unavailable(monkeypatch):
    def unreachable(_):
        raise jwt.PyJWKClientConnectionError("down")

    use_url(monkeypatch, "https://x.test")
    monkeypatch.setattr(accounts, "signing_key", unreachable)
    with pytest.raises(AccountsUnavailable):
        writer_of("abc")


# From here on the real signing_key fetches from a server on this computer.


def public_jwk(key, **extra):
    return {**ECAlgorithm.to_jwk(key.public_key(), as_dict=True), "kid": "key-1", "use": "sig", "alg": "ES256",
            **extra}


class PublicKeys:
    """Stands in for Supabase's public-key endpoint."""

    def __init__(self):
        self.status, self.body, self.asked = 200, b"", []
        endpoint = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                endpoint.asked.append(self.path)
                self.send_response(endpoint.status)
                self.send_header("Content-Length", str(len(endpoint.body)))
                self.end_headers()
                self.wfile.write(endpoint.body)

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, args=(0.05,), daemon=True).start()

    def publish(self, *keys):
        self.body = json.dumps({"keys": list(keys)}).encode()

    def token(self, key, kid="key-1"):
        return jwt.encode(claims(f"{self.url}/auth/v1"), key, algorithm="ES256",
                          headers={"kid": kid} if kid else None)


@pytest.fixture
def endpoint(monkeypatch, private_key):
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    server = PublicKeys()
    server.publish(public_jwk(private_key))
    use_url(monkeypatch, server.url + "/")
    yield server
    server.server.shutdown()
    server.server.server_close()


def test_public_keys_are_fetched_once(endpoint, private_key):
    assert writer_of(endpoint.token(private_key)) == "writer-a"
    assert writer_of(endpoint.token(private_key)) == "writer-a"
    assert endpoint.asked == ["/auth/v1/.well-known/jwks.json"]


def test_a_changed_url_is_followed(monkeypatch, endpoint, private_key):
    assert writer_of(endpoint.token(private_key)) == "writer-a"
    use_url(monkeypatch, endpoint.url + "/other")
    with pytest.raises(NotSignedIn):  # The issuer no longer matches.
        writer_of(endpoint.token(private_key))
    assert endpoint.asked[-1] == "/other/auth/v1/.well-known/jwks.json"


@pytest.mark.parametrize("kid", ["key-9", None])
def test_a_token_naming_no_published_key_is_refused(endpoint, private_key, kid):
    with pytest.raises(NotSignedIn) as e:
        writer_of(endpoint.token(private_key, kid))
    assert str(e.value) == ""


BROKEN = {
    "http error": (500, b""),
    "redirect": (302, b""),
    "not json": (200, b"<html>"),
    "not text": (200, b"\xff\xfe\xfd"),
    "not an object": (200, b"[]"),
    "empty key set": (200, b'{"keys": []}'),
    "no keys field": (200, b"{}"),
}


@pytest.mark.parametrize("status, body", BROKEN.values(), ids=BROKEN)
def test_a_broken_endpoint_means_unavailable(endpoint, private_key, status, body):
    endpoint.status, endpoint.body = status, body
    for _ in range(2):
        with pytest.raises(AccountsUnavailable):
            writer_of(endpoint.token(private_key))


@pytest.fixture
def clock(monkeypatch):
    """Lets a test move the key cache's clock ahead."""
    skew = SimpleNamespace(seconds=0)
    real = time.monotonic
    monkeypatch.setattr(accounts, "time", SimpleNamespace(monotonic=lambda: real() + skew.seconds), raising=False)
    return skew


def test_no_signing_key_among_the_keys_means_unavailable(endpoint, private_key):
    endpoint.publish(public_jwk(private_key, use="enc"))
    for _ in range(2):
        with pytest.raises(AccountsUnavailable):
            writer_of(endpoint.token(private_key))


@pytest.mark.parametrize("status, body", BROKEN.values(), ids=BROKEN)
def test_a_break_while_looking_for_a_new_key_means_unavailable(clock, endpoint, private_key, status, body):
    writer_of(endpoint.token(private_key))
    clock.seconds = 30
    endpoint.status, endpoint.body = status, body
    with pytest.raises(AccountsUnavailable):
        writer_of(endpoint.token(private_key, "key-2"))


@pytest.mark.parametrize("error", [TimeoutError(), ConnectionResetError()])
def test_a_fetch_that_fails_means_unavailable(monkeypatch, endpoint, private_key, error):
    def fail(*args, **kwargs):
        raise error

    monkeypatch.setattr(urllib.request.OpenerDirector, "open", fail)
    with pytest.raises(AccountsUnavailable):
        writer_of(endpoint.token(private_key))


@pytest.mark.parametrize("url", ["x.supabase.co", "https://[x.test"])
def test_a_url_that_is_not_a_web_address_means_unavailable(monkeypatch, private_key, url):
    use_url(monkeypatch, url)
    with pytest.raises(AccountsUnavailable):
        writer_of(jwt.encode(claims(), private_key, algorithm="ES256", headers={"kid": "key-1"}))


def test_a_published_key_of_another_kind_is_refused(endpoint, private_key):
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048).public_key()
    endpoint.publish({**RSAAlgorithm.to_jwk(other, as_dict=True), "kid": "key-1", "use": "sig", "alg": "RS256"})
    with pytest.raises(NotSignedIn):
        writer_of(endpoint.token(private_key))


def test_a_token_dated_slightly_ahead_is_accepted(token):
    # Supabase's clock may be ahead of this server's.
    assert writer_of(token(iat=int(time.time()) + 30)) == "writer-a"


def test_a_new_key_is_looked_for_at_most_every_30_seconds(clock, endpoint, private_key, another_private_key):
    writer_of(endpoint.token(private_key))
    endpoint.publish(public_jwk(private_key), public_jwk(another_private_key, kid="key-2"))
    with pytest.raises(NotSignedIn):
        writer_of(endpoint.token(another_private_key, "key-2"))
    assert len(endpoint.asked) == 1
    clock.seconds = 30
    assert writer_of(endpoint.token(another_private_key, "key-2")) == "writer-a"
    assert len(endpoint.asked) == 2


def test_cached_keys_are_fetched_again_after_300_seconds(clock, endpoint, private_key):
    writer_of(endpoint.token(private_key))
    clock.seconds = 299
    writer_of(endpoint.token(private_key))
    assert len(endpoint.asked) == 1
    clock.seconds = 300
    # The token's own 60 seconds run on the real clock, so it is still good.
    writer_of(endpoint.token(private_key))
    assert len(endpoint.asked) == 2


def test_an_outage_is_asked_about_once(endpoint, private_key):
    endpoint.status = 500
    for kid in ("a", "b", "c", "d", "e"):
        with pytest.raises(AccountsUnavailable):
            writer_of(endpoint.token(private_key, kid))
    assert len(endpoint.asked) == 1


def test_fetching_resumes_10_seconds_after_a_failure(clock, endpoint, private_key):
    endpoint.status = 500
    with pytest.raises(AccountsUnavailable):
        writer_of(endpoint.token(private_key))
    endpoint.status = 200
    clock.seconds = 9
    with pytest.raises(AccountsUnavailable):
        writer_of(endpoint.token(private_key))
    assert len(endpoint.asked) == 1
    clock.seconds = 10
    assert writer_of(endpoint.token(private_key)) == "writer-a"


def test_a_cached_key_is_still_good_during_an_outage(clock, endpoint, private_key):
    writer_of(endpoint.token(private_key))
    clock.seconds = 30
    endpoint.status = 500
    with pytest.raises(AccountsUnavailable):
        writer_of(endpoint.token(private_key, "key-9"))
    assert writer_of(endpoint.token(private_key)) == "writer-a"
    assert len(endpoint.asked) == 2


class HeldFetch:
    """A fetch that doesn't end until it is told to, and then fails."""

    def __init__(self, monkeypatch):
        self.started, self.release, self.count = threading.Event(), threading.Event(), 0

        def held(*args, **kwargs):
            self.count += 1
            self.started.set()
            self.release.wait(5)
            raise TimeoutError

        monkeypatch.setattr(urllib.request.OpenerDirector, "open", held)


def ask(sent, answers):
    """Asks on a thread of its own, keeping the answer or the refusal."""

    def run():
        try:
            answers.append(writer_of(sent))
        except (NotSignedIn, AccountsUnavailable) as e:
            answers.append(type(e))

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    return thread


def test_callers_waiting_on_a_failed_fetch_dont_fetch_in_turn(monkeypatch, endpoint, private_key):
    fetch, answers = HeldFetch(monkeypatch), []
    threads = [ask(endpoint.token(private_key, f"key-{n}"), answers) for n in range(4)]
    assert fetch.started.wait(2)
    time.sleep(0.2)  # Lets the others queue up behind the first.
    fetch.release.set()
    for thread in threads:
        thread.join(2)
    assert answers == [AccountsUnavailable] * 4
    assert fetch.count == 1


def test_a_cached_key_does_not_wait_for_a_slow_fetch(monkeypatch, clock, endpoint, private_key):
    writer_of(endpoint.token(private_key))
    clock.seconds = 30
    fetch, slow, good = HeldFetch(monkeypatch), [], []
    refresh = ask(endpoint.token(private_key, "key-9"), slow)
    assert fetch.started.wait(2)
    ask(endpoint.token(private_key), good).join(2)
    answered_during_fetch = list(good)
    fetch.release.set()
    refresh.join(2)
    assert answered_during_fetch == ["writer-a"]
    assert slow == [AccountsUnavailable]


@pytest.mark.parametrize("algorithm, key", [("none", None), ("HS256", "s" * 32)])
def test_another_algorithm_fetches_nothing(endpoint, algorithm, key):
    forged = jwt.encode(claims(f"{endpoint.url}/auth/v1"), key, algorithm=algorithm, headers={"kid": "made-up"})
    with pytest.raises(NotSignedIn):
        writer_of(forged)
    assert endpoint.asked == []
