"""
Sealing: a writer's key, encrypted for their account and nobody else's.
"""

import base64

import pytest

from src.app.core import sealing
from src.app.core.config import Settings
from src.app.core.sealing import CannotOpen, Sealer, SealingOff, get_sealer

ONE, TWO = (base64.b64encode(bytes([n]) * 32).decode() for n in (1, 2))
WHO = ("writer-a", "gemini", "key-1")


def settings(**values):
    return Settings(_env_file=None, **values)


def test_a_sealed_key_opens_for_its_writer():
    sealed = Sealer(f"1:{ONE}").seal(*WHO, "sk-secret")
    assert sealed.startswith("v1.1.") and "sk-secret" not in sealed
    assert Sealer(f"1:{ONE}").open(*WHO, sealed) == "sk-secret"


@pytest.mark.parametrize("who", [
    ("writer-b", "gemini", "key-1"), ("writer-a", "groq", "key-1"), ("writer-a", "gemini", "key-2")])
def test_it_opens_nowhere_else(who):
    s = Sealer(f"1:{ONE}")
    with pytest.raises(CannotOpen):
        s.open(*who, s.seal(*WHO, "sk-secret"))


@pytest.mark.parametrize("spoil", [
    lambda s: s[:-6] + ("AAAAAA" if s[-6:] != "AAAAAA" else "BBBBBB"),
    lambda s: "", lambda s: "v1.1", lambda s: "v1.1.é", lambda s: "v1.1.AAAA",
    lambda s: s.replace("v1.", "v2.", 1), lambda s: s.replace("v1.1.", "v1.9.", 1),
    lambda s: "v1.1.", lambda s: "v1.1.not base64!", lambda s: "v1.1.AAA",
    lambda s: "v1.é.AAAA", lambda s: s + ".more", lambda s: s + "\n"])
def test_a_spoiled_key_is_refused(spoil):
    s = Sealer(f"1:{ONE}")
    with pytest.raises(CannotOpen):
        s.open(*WHO, spoil(s.seal(*WHO, "sk-secret")))


def test_a_sealed_payload_is_base64url():
    s = Sealer(f"1:{ONE}")
    # Random nonces: across 200 seals, standard base64 would be sure to show a + or a /.
    payloads = "".join(s.seal(*WHO, "sk-secret").split(".")[2] for _ in range(200))
    assert "+" not in payloads and "/" not in payloads


def test_sealing_twice_never_looks_the_same():
    s = Sealer(f"1:{ONE}")
    assert s.seal(*WHO, "sk") != s.seal(*WHO, "sk")


def test_a_new_master_key_seals_and_the_old_one_still_opens():
    old = Sealer(f"1:{ONE}").seal(*WHO, "sk")
    both = Sealer(f"2:{TWO},1:{ONE}")
    assert both.open(*WHO, old) == "sk"
    assert both.seal(*WHO, "sk").startswith("v1.2.")


def test_fingerprints_tell_the_same_key_apart_by_writer_and_ai():
    s = Sealer(f"1:{ONE}")
    first = s.fingerprint("a", "gemini", "sk")
    assert first == s.fingerprint("a", "gemini", "sk") and len(first) == 64
    assert len({first, s.fingerprint("b", "gemini", "sk"), s.fingerprint("a", "groq", "sk")}) == 3


@pytest.mark.parametrize("bad", [
    "", "1", "1:short", f"1:{ONE},1:{TWO}", f"a.b:{ONE}",
    f":{ONE}", f"1:{ONE},", "1:é", f"1:{ONE}!", "1:" + base64.b64encode(b"x" * 16).decode()])
def test_a_bad_setting_is_refused_without_repeating_it(bad):
    with pytest.raises(ValueError) as e:
        Sealer(bad)
    message = str(e.value)
    assert ONE not in message and TWO not in message and "short" not in message and "a.b" not in message


def test_settings_never_print_the_master_key():
    assert ONE not in repr(settings(SEAL_KEYS=f"1:{ONE}"))


@pytest.fixture
def configured(monkeypatch):
    """Points get_sealer at settings of the test's own, never the developer's .env."""
    def use(seal_keys):
        monkeypatch.setattr(sealing, "get_settings", lambda: settings(SEAL_KEYS=seal_keys))
        get_sealer.cache_clear()

    yield use
    get_sealer.cache_clear()


def test_the_server_seals_with_its_own_setting(configured):
    configured(f"1:{ONE}")
    assert get_sealer() is get_sealer()
    assert Sealer(f"1:{ONE}").open(*WHO, get_sealer().seal(*WHO, "sk")) == "sk"


def test_without_a_master_key_sealing_is_off(configured):
    configured("")
    with pytest.raises(SealingOff):
        get_sealer()
