"""
The failover loop, run through the real SDKs against a fake provider on this computer.
"""

import dataclasses
import time

import pytest

from src.app.core.config import Settings
from src.app.gateway import (
    PROVIDERS, Failed, Finished, GatewayUnavailableError, KeyAccess, LLMGateway, Restart, TextDelta, Using,
    deployments_of,
)

EMPTY = (429, {"error": {"message": "You exceeded your current quota", "code": "insufficient_quota"}})
BUSY = (429, {"error": {"message": "Rate limit reached on requests per minute"}})
DOWN = (503, {"error": {"message": "Service unavailable"}})
WRONG = (401, {"error": {"message": "Incorrect API key"}})
ASK = {"system": "Be brief.", "messages": [{"role": "user", "content": "Hello"}]}


def ai(name, provider, *secrets, model="main", backup="", resting=None):
    """Deployments for one provider, pointed at the fake one."""
    spec = dataclasses.replace(PROVIDERS[name], base_url=provider.url)
    keys = [KeyAccess(s, s, (resting or {}).get(s, {})) for s in secrets]
    return deployments_of(spec, keys, model, backup)


async def run(gateway, **ask):
    """Everything the gateway said: (text as the reader would see it, events)."""
    text, events = "", []
    async for event in gateway.stream(**{**ASK, **ask}):
        events.append(event)
        if isinstance(event, Restart):
            text = ""
        elif isinstance(event, TextDelta):
            text += event.text
    return text, events


def of(kind, events):
    return [e for e in events if isinstance(e, kind)]


async def test_the_first_key_answers(provider):
    provider.answers = {"a": ["Hel", "lo"]}
    text, events = await run(LLMGateway(ai("groq", provider, "a", "b")))
    assert text == "Hello"
    assert provider.tried == [("a", "main")]
    assert not of(Failed, events)
    [done] = of(Finished, events)
    assert done.usage["total_tokens"] == 10 and not done.cut


async def test_an_empty_key_hands_over_to_the_next_one(provider):
    provider.answers = {"a": EMPTY, "b": ["From b"]}
    text, events = await run(LLMGateway(ai("openai", provider, "a", "b", backup="other")))
    assert text == "From b"
    [failed] = of(Failed, events)
    assert (failed.deployment.key_id, failed.reason, failed.state, failed.rest) == ("a", "out_of_balance", "empty", 3600)
    assert of(Using, events)[0].deployment.key_id == "b"


async def test_every_key_comes_before_the_backup_model_and_that_before_the_next_ai(provider):
    provider.answers = {"a": BUSY, "b": BUSY, "c": ["At last"]}
    text, _ = await run(LLMGateway(ai("groq", provider, "a", "b", backup="other") + ai("mistral", provider, "c")))
    assert text == "At last"
    assert provider.tried == [("a", "main"), ("b", "main"), ("a", "other"), ("b", "other"), ("c", "main")]


async def test_an_empty_or_wrong_key_is_not_tried_again_on_the_backup_model(provider):
    provider.answers = {"a": EMPTY, "b": WRONG, "c": BUSY, ("c", "other"): ["Backup"]}
    text, _ = await run(LLMGateway(ai("groq", provider, "a", "b", "c", backup="other")))
    assert text == "Backup"
    assert provider.tried == [("a", "main"), ("b", "main"), ("c", "main"), ("c", "other")]


async def test_a_refused_request_skips_the_other_keys_of_that_model(provider):
    provider.answers = {"a": (400, {"error": {"message": "too long"}}), ("a", "other"): ["Fits"]}
    text, events = await run(LLMGateway(ai("groq", provider, "a", "b", backup="other")))
    assert text == "Fits"
    assert provider.tried == [("a", "main"), ("a", "other")]
    assert of(Failed, events)[0].state is None


async def test_an_unreachable_ai_is_skipped_whole(provider):
    provider.answers = {"c": ["Here"]}
    gone = dataclasses.replace(PROVIDERS["groq"], base_url="http://127.0.0.1:9")
    down = deployments_of(gone, [KeyAccess("a", "a"), KeyAccess("b", "b")], "main", "other")
    text, events = await run(LLMGateway(down + ai("mistral", provider, "c")))
    assert text == "Here"
    assert [f.reason for f in of(Failed, events)] == ["network_or_timeout"]


async def test_text_from_an_ai_that_dies_halfway_is_dropped(provider):
    provider.answers = {"a": ["Half a sen", None], "b": ["A whole one."]}
    text, events = await run(LLMGateway(ai("groq", provider, "a", "b")))
    assert text == "A whole one."
    assert len(of(Restart, events)) == 1


async def test_resting_keys_are_used_only_when_nothing_else_is_left(provider):
    provider.answers = {"a": ["a"], "b": ["b"], "c": ["c"]}
    resting = {"a": {"*": 500}, "b": {"*": 50}}
    text, _ = await run(LLMGateway(ai("groq", provider, "a", "b", "c", resting=resting)))
    assert text == "c"
    text, _ = await run(LLMGateway(ai("groq", provider, "a", "b", resting=resting)))
    assert text == "b"


async def test_a_key_with_a_curly_quote_is_a_wrong_key(provider):
    provider.answers = {"b": ["Fine"]}
    text, events = await run(LLMGateway(ai("groq", provider, "sk-“a”", "b")))
    assert text == "Fine"
    assert of(Failed, events)[0].state == "wrong"


async def test_an_empty_answer_moves_on(provider):
    provider.answers = {"a": [" ", "\n"], "b": ["Words"]}
    text, events = await run(LLMGateway(ai("groq", provider, "a", "b")))
    assert text == "Words"
    assert of(Failed, events)[0].reason == "invalid_output"


async def test_thinking_out_loud_never_reaches_the_page(provider):
    provider.answers = {"a": ["<thi", "nk>She should", " leave.</th", "ink>\n\nShe ", "left."]}
    text, _ = await run(LLMGateway(ai("cerebras", provider, "a")))
    assert text == "She left."


async def test_claude_goes_through_its_own_api(provider):
    provider.answers = {"a": (400, {"type": "error", "error": {
        "type": "invalid_request_error", "message": "Your credit balance is too low to access the Anthropic API."}}),
        "b": ["Bon", "jour"]}
    text, events = await run(LLMGateway(ai("anthropic", provider, "a", "b")))
    assert text == "Bonjour"
    assert of(Failed, events)[0].state == "empty"
    call = provider.calls[-1]
    assert call["path"].endswith("/v1/messages") and call["body"]["system"] == "Be brief."
    assert of(Finished, events)[0].usage["prompt_tokens"] == 7


@pytest.mark.parametrize("name, field", [("openai", "max_completion_tokens"), ("mistral", "max_tokens")])
async def test_each_provider_gets_the_length_field_it_understands(provider, name, field):
    provider.answers = {"a": ["ok"]}
    await run(LLMGateway(ai(name, provider, "a")), max_tokens=50)
    body = provider.calls[0]["body"]
    assert body[field] == 50 and "temperature" not in body


async def test_when_everything_fails_it_says_so(provider):
    provider.answers = {"a": EMPTY, "b": DOWN}
    with pytest.raises(GatewayUnavailableError):
        await run(LLMGateway(ai("groq", provider, "a", "b")))
    with pytest.raises(GatewayUnavailableError):
        await run(LLMGateway([]))


async def test_the_servers_own_gateway_remembers_between_requests(provider):
    provider.answers = {"a": EMPTY, "b": ["b"]}
    gateway = LLMGateway(ai("groq", provider, "a", "b"))
    result = await gateway.generate(**ASK)
    assert (result.text, result.provider, result.model) == ("b", "Groq #2", "main")
    assert [e.status for e in result.status_events] == ["fallback", "switched"]
    await gateway.generate(**ASK)
    assert provider.tried == [("a", "main"), ("b", "main"), ("b", "main")]


async def test_logs_never_hold_keys_or_text(provider, caplog):
    provider.answers = {"sk-secret-1": (401, {"error": {"message": "Bad key sk-secret-1 for Hello"}}),
                        "sk-secret-2": ["My private line"]}
    with caplog.at_level("DEBUG", logger="LLMGateway"):
        await run(LLMGateway(ai("groq", provider, "sk-secret-1", "sk-secret-2")))
    said = " ".join(r.getMessage() for r in caplog.records if r.name == "LLMGateway")
    assert "invalid_api_key" in said
    for private in ("sk-secret", "Hello", "private line"):
        assert private not in said


async def test_a_key_rests_for_as_long_as_the_provider_says(provider):
    provider.answers = {"a": (*BUSY, {"Retry-After": "420"}), "b": ["b"]}
    gateway = LLMGateway(ai("groq", provider, "a", "b"))
    _, events = await run(gateway)
    assert of(Failed, events)[0].rest == 420
    assert gateway.deployments[0].cooldown_until == pytest.approx(time.time() + 420, abs=10)


async def test_a_wait_never_brings_an_empty_key_back_early(provider):
    provider.answers = {"a": (*EMPTY, {"Retry-After": "1"}), "b": ["b"]}
    _, events = await run(LLMGateway(ai("openai", provider, "a", "b")))
    assert of(Failed, events)[0].rest == 3600


async def test_every_key_gets_a_try_however_many_there_are(provider):
    secrets = [f"k{i}" for i in range(15)]
    provider.answers = {**{s: BUSY for s in secrets}, "k14": ["Last one"]}
    limit = Settings(_env_file=None).GATEWAY_MAX_ATTEMPTS
    text, _ = await run(LLMGateway(ai("groq", provider, *secrets), max_attempts=limit))
    assert text == "Last one"


async def test_a_limit_on_tries_still_holds(provider):
    provider.answers = {"a": BUSY, "b": BUSY, "c": ["c"]}
    with pytest.raises(GatewayUnavailableError):
        await run(LLMGateway(ai("groq", provider, "a", "b", "c"), max_attempts=2))
    assert len(provider.calls) == 2


def unreachable(*secrets):
    gone = dataclasses.replace(PROVIDERS["groq"], base_url="http://127.0.0.1:9")
    return deployments_of(gone, [KeyAccess(s, s) for s in secrets], "main", "other")


async def test_an_outage_rests_every_key_of_that_ai_for_the_next_request_too(provider):
    provider.answers = {"c": ["Here"]}
    gateway = LLMGateway(unreachable("a", "b") + ai("mistral", provider, "c"))
    await run(gateway)
    text, events = await run(gateway)
    assert text == "Here" and not of(Failed, events)


async def test_an_outage_never_shortens_a_longer_rest_or_revives_a_wrong_key(provider):
    provider.answers = {"d": ["Here"]}
    down = unreachable("a", "b", "c")
    down[1].mark_cooldown(5000, "daily_limit")
    down[2].mark_disabled("invalid_api_key")
    await run(LLMGateway(down + ai("mistral", provider, "d")))
    assert down[1].cooldown_until > time.time() + 4000
    assert (down[1].status, down[2].status) == ("quota_exhausted", "invalid")


async def test_an_answer_that_breaks_off_leaves_the_other_keys_in(provider):
    provider.answers = {"a": ["Half", None], "b": ["Whole"]}
    gateway = LLMGateway(ai("groq", provider, "a", "b"))
    await run(gateway)
    assert [d.is_available for d in gateway.deployments] == [False, True]


async def test_a_resting_key_that_answers_is_available_again(provider):
    provider.answers = {"a": ["a"]}
    [deployment] = ai("groq", provider, "a")
    deployment.mark_cooldown(500, "rate_limit_or_quota")
    await run(LLMGateway([deployment]))
    assert (deployment.status, deployment.reason, deployment.is_available) == ("available", None, True)


@pytest.mark.parametrize("answer, status", [
    (BUSY, "rate_limited"),
    (EMPTY, "quota_exhausted"),
    ((429, {"error": {"message": "Rate limit reached on tokens per day (TPD)"}}), "quota_exhausted"),
    (WRONG, "invalid"),
    (DOWN, "temporarily_unavailable"),
    ((404, {"error": {"message": "The model does not exist"}}), "temporarily_unavailable"),
    ((400, {"error": {"message": "too long"}}), "available"),
])
async def test_each_key_says_what_is_wrong_with_it(provider, answer, status):
    provider.answers = {"a": answer, "b": ["b"], ("b", "other"): ["b"]}
    gateway = LLMGateway(ai("groq", provider, "a") + ai("mistral", provider, "b"))
    await run(gateway)
    assert [d.status for d in gateway.deployments] == [status, "available"]


def test_a_key_is_available_again_once_its_rest_is_over(provider, monkeypatch):
    [deployment] = ai("groq", provider, "a")
    deployment.mark_cooldown(60, "rate_limit_or_quota")
    later = time.time() + 61
    monkeypatch.setattr(time, "time", lambda: later)
    assert (deployment.status, deployment.reason, deployment.available_again) == ("available", None, None)
