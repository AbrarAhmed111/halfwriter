"""
Provider registry: deployments from the server's own settings and from a writer's keys.
"""

import pytest

from src.app.core.config import Settings
from src.app.gateway import PROVIDERS, KeyAccess, build_deployments, deployments_of, local_base_url


def settings(**values):
    return Settings(_env_file=None, **values)


def test_supports_the_same_online_providers_as_ansly_plus_local_ones():
    assert set(PROVIDERS) == {"gemini", "groq", "openai", "anthropic", "mistral", "cerebras", "cohere",
                              "openrouter", "ollama", "lmstudio"}


def test_env_keys_are_numbered_and_unique(monkeypatch):
    for name in ("GROQ_API_KEY", "GROQ_API_KEY1", "GROQ_API_KEY2", "GROQ_API_KEY3"):
        monkeypatch.delenv(name, raising=False)
    built = build_deployments(settings(
        GATEWAY_PROVIDER_ORDER="groq", GROQ_API_KEY="a", GROQ_API_KEY2="b", GROQ_API_KEY3="a",
        GROQ_MODEL="fast", GROQ_FALLBACK_MODEL="better"))
    assert [(d.api_key, d.default_model) for d in built] == [
        ("a", "fast"), ("b", "fast"), ("a", "better"), ("b", "better")]
    assert [d.name for d in built[:2]] == ["Groq #1", "Groq #2"]


def test_disabled_providers_are_left_out():
    built = build_deployments(settings(
        GATEWAY_PROVIDER_ORDER="groq,mistral", GATEWAY_DISABLED_PROVIDERS="groq",
        GROQ_API_KEY1="a", MISTRAL_API_KEY1="b"))
    assert {d.provider for d in built} == {"mistral"}


def test_a_writers_resting_key_rests_for_one_model_or_all():
    keys = [KeyAccess("k1", "a", {"*": 3000}), KeyAccess("k2", "b", {"fast": 30}), KeyAccess("k3", "c")]
    built = deployments_of(PROVIDERS["gemini"], keys, "fast", "better")
    free = [(d.key_id, d.default_model) for d in built if d.is_available]
    assert free == [("k3", "fast"), ("k2", "better"), ("k3", "better")]


def test_the_same_backup_model_is_not_tried_twice():
    assert len(deployments_of(PROVIDERS["gemini"], [KeyAccess("k", "a")], "fast", "fast")) == 1


def test_keys_never_show_up_when_printed():
    [deployment] = deployments_of(PROVIDERS["gemini"], [KeyAccess("k", "sk-secret")], "fast", "")
    assert "sk-secret" not in repr(deployment) + repr(KeyAccess("k", "sk-secret"))
    assert "sk-secret" not in repr(settings(GROQ_API_KEY1="sk-secret"))


@pytest.mark.parametrize("address, url", [
    ("localhost:11434", "http://localhost:11434/v1"),
    ("http://127.0.0.1:1234/", "http://127.0.0.1:1234/v1"),
    ("http://localhost:1234/v1", "http://localhost:1234/v1"),
    ("[::1]:11434", "http://[::1]:11434/v1"),
    ("192.168.1.20:11434", None),
    ("example.com", None),
    ("localhost@example.com", None),
    ("http://localhost.example.com:11434", None),
    ("file:///etc/passwd", None),
    ("localhost:notaport", None),
    ("", None),
])
def test_local_addresses_must_be_on_this_computer(address, url):
    assert local_base_url(address) == url
