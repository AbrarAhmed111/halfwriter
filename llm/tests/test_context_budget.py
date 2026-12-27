"""
What of a story reaches the model: budgets, what gives way first, and counting that differs by model.
"""

import random

import pytest

from src.app.gateway.models import TokenCounter, cost_of, facts_of
from src.app.schemas.writer import Piece, WriterRequest
from src.app.services.context_budget import budget_for, fit
from src.app.services.writer_prompts import prompt_for

AI = {"provider": "gemini", "model": "m", "keys": [{"id": "a", "secret": "a"}]}


def words(text):
    return len(text.split())


def prose(name, n):
    """Words no other piece uses."""
    return " ".join(f"{name}{i}" for i in range(n))


def piece(id, text=None, n=50, **more):
    return Piece(id=id, name=id, text=text or prose(id, n), **more)


def ids(result):
    return [s["id"] for s in result.sent]


def test_the_most_relevant_pieces_win_the_space():
    result = fit([piece("low", score=0.1), piece("high", score=0.9), piece("mid", score=0.5)], 110, words)
    assert ids(result) == ["high", "mid"]
    assert result.left == [{"id": "low", "why": "room"}]
    assert result.tokens <= 110


def test_detail_goes_before_facts_do():
    result = fit([piece("mara", n=200, brief="Mara, a surgeon.", score=0.9)], 40, words)
    assert result.sections["found"] == "## mara\nMara, a surgeon."
    assert result.sent[0]["short"]


def test_a_warning_about_the_plot_survives_the_smallest_budget():
    warning = "Readers must not learn before chapter 35 that Mara did it."
    pieces = [piece("now", n=5000, must=True, tier="scene"), piece("guard", warning, must=True, tier="story"),
              *(piece(f"p{i}", score=0.99) for i in range(20))]
    result = fit(pieces, 60, words)
    assert warning in result.sections["story"]
    # The page keeps the words nearest the work.
    assert result.sections["scene"].endswith("now4999")
    assert result.tokens <= 60


def test_the_same_thing_is_not_said_twice():
    text = "John promised his brother he would never go back to the harbour after dark."
    result = fit([piece("fact", text, score=0.9), piece("passage", text + " He did.", score=0.8)], 1000, words)
    assert ids(result) == ["fact"]
    assert result.left == [{"id": "passage", "why": "repeat"}]


def test_the_budget_follows_the_work_and_the_window():
    assert budget_for("polish", 1_000_000, 500, 4000, 100) < budget_for("dialogue", 1_000_000, 500, 4000, 100) \
        < budget_for("plan", 1_000_000, 500, 4000, 100)
    assert budget_for("plan", 4096, 500, 1365, 0) < 2000
    assert budget_for("plan", 1000, 900, 300, 0) == 0


def test_a_whole_request_fits_a_small_model():
    """A long chat about a long book, on a model with 4,096 tokens."""
    counter = TokenCounter()

    def count(text):
        return counter.count("ollama", "llama3.2", text)

    request = WriterRequest(
        task="plan", ais=[AI], text="What if John lives?",
        pieces=[piece("guard", "John dies in chapter 40.", must=True, tier="story"),
                piece("now", n=3000, must=True, tier="scene"),
                *(piece(f"p{i}", n=300, score=0.5) for i in range(30))],
        history=[{"role": role, "content": prose(role, 400)} for _ in range(10) for role in ("user", "assistant")])
    prompt = prompt_for(request, count, 4096)
    sent = sum(count(s) for s in prompt.system) + sum(count(m["content"]) for m in prompt.messages)
    assert sent + prompt.max_tokens <= 4096
    assert "John dies in chapter 40." in prompt.system[0]
    assert prompt.messages[-1]["content"].endswith("What if John lives?")
    assert prompt.messages[0]["role"] == "user"


@pytest.mark.parametrize("task", ["chat", "plan"])
@pytest.mark.parametrize("provider, model", [("anthropic", "claude-opus-5-6"), ("gemini", "gemini-2.5-flash-lite"), ("openrouter", "nobody/knows")])
def test_a_chapter_of_4500_words_is_read_in_full(task, provider, model):
    """With everything else a long book brings along, on a model that counts tokens closely and one with a small window."""
    counter = TokenCounter()
    # Words of the usual length, in another order each time.
    usual = ("she wrote to her brother about the harbour before winter came and nobody answered because every letter was "
             "opened by someone who kept the lamp burning while rain fell on empty boats under a slow grey evening").split()
    words_in = [" ".join(random.Random(n).choices(usual, k=1_500)) for n in range(3)]
    subject = [piece(f"c8s1:part-{n}", text, score=0.99, brief="Only a summary.") for n, text in enumerate(words_in)]
    rest = [piece("rules", n=200, must=True, tier="story"), piece("entries", n=600, score=0.97, tier="story"),
            piece("summaries", n=1_200, score=0.85), *(piece(f"p{i}", n=180, score=0.7) for i in range(14))]
    fitted = prompt_for(WriterRequest(task=task, ais=[AI], text="Is chapter 8 any good?", pieces=[*rest, *subject]),
                        lambda text: counter.count(provider, model, text), facts_of(provider, model).window).fitted
    assert {"c8s1:part-0", "c8s1:part-1", "c8s1:part-2"} <= {s["id"] for s in fitted.sent if not s.get("short")}


def test_what_stays_the_same_comes_first():
    pieces = [piece("found", tier="found", score=1), piece("cast", tier="scene", must=True),
              piece("rules", tier="story", must=True)]
    first, second = (prompt_for(WriterRequest(task="chat", ais=[AI], text=q, pieces=pieces)) for q in ("Who?", "Why?"))
    assert first.system == second.system
    assert "rules0" in first.system[0] and "cast0" in first.system[1]
    assert "found0" in first.messages[-1]["content"] and first.messages != second.messages


@pytest.mark.parametrize("action, effort", [("polish", "low"), ("dialogue", None)])
def test_only_simple_work_thinks_less(action, effort):
    assert prompt_for(WriterRequest(task="rewrite", action=action, ais=[AI], text="Hi")).effort == effort


def test_an_older_page_still_gets_its_story_read():
    prompt = prompt_for(WriterRequest(task="chat", ais=[AI], text="Who?", context="Kevin left."))
    assert "Kevin left." in prompt.system[1]


def test_windows_differ_by_model():
    assert facts_of("anthropic", "claude-opus-5-6").window == 1_000_000
    assert facts_of("groq", "openai/gpt-oss-20b").window == 131_072
    assert facts_of("ollama", "gemini-something").window == 4096
    assert facts_of("openrouter", "nobody/knows").window == 32_000


def test_counting_differs_by_model_and_script():
    counter, text = TokenCounter(), "She counted the steps going down. " * 50
    assert counter.count("anthropic", "claude-opus-5-6", text) > 1.4 * counter.count("gemini", "gemini-2.5-flash-lite", text)
    assert counter.count("gemini", "m", "雨が降っている") >= 7
    assert counter.count("gemini", "m", "") == 0


def test_counting_learns_from_what_the_provider_reports():
    counter, text = TokenCounter(), "word " * 4000
    for _ in range(25):
        counter.learn("gemini", "m", counter.count("gemini", "m", text), 6000)
    assert abs(counter.count("gemini", "m", text) - 6000) < 60
    before = counter.count("gemini", "m", text)
    counter.learn("gemini", "m", 10, 100)
    assert counter.count("gemini", "m", text) == before


def test_cost_counts_cached_words_at_their_own_price():
    usage = {"prompt_tokens": 10_000, "cached_tokens": 8_000, "cache_write_tokens": 1_000, "completion_tokens": 100}
    assert cost_of("claude-opus-5-6", usage) == pytest.approx((1000 * 4 + 8000 * 0.2 + 1000 * 5 + 100 * 20) / 1e6)
    assert cost_of("nobody-knows", usage) is None
