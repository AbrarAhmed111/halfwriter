"""
What of a story reaches the model: budgets, what gives way first, and counting that differs by model.
"""

import random

import pytest

from src.app.gateway.models import TokenCounter, cost_of, facts_of
from src.app.schemas.writer import Piece, Turn, WriterRequest
from src.app.services.context_budget import budget_for, fit
from src.app.services.writer_prompts import fits, prompt_for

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
    # Some models ask more for all of a long prompt.
    assert cost_of("claude-haiku-5-5", {"prompt_tokens": 100_000}) == pytest.approx(0.01)
    assert cost_of("claude-haiku-5-5", {"prompt_tokens": 200_000}) == pytest.approx(0.1)


def edit(words, pieces=(), **more):
    return WriterRequest(**{"task": "rewrite", "ais": [AI], "text": "word " * words, "pieces": list(pieces), **more})


def by_letters(text):
    return len(text) // 4


def test_an_edit_that_could_not_be_finished_is_not_started():
    assert fits(edit(800), by_letters, 4096)
    assert not fits(edit(2500), by_letters, 4096)
    assert fits(edit(2500), by_letters, 128_000)


def test_prose_is_never_written_without_the_rules_and_secrets():
    secrets = piece("intents", n=1500, must=True, tier="scene")
    for task in ("rewrite", "lines"):
        assert not fits(edit(300, [secrets], task=task), by_letters, 4096)
        assert fits(edit(300, [secrets], task=task), by_letters, 32_000)


def test_a_long_list_of_secrets_is_sent_whole_when_there_is_room():
    secrets = piece("intents", n=6000, must=True, tier="scene")
    sent = prompt_for(edit(50, [secrets], action="polish"), by_letters, 128_000).fitted.sent
    assert sent[0]["id"] == "intents" and not sent[0].get("short")


def test_tags_are_explained_only_when_there_are_some():
    assert "<br>" not in " ".join(prompt_for(edit(5)).system)
    assert "<br> for a line" in " ".join(prompt_for(edit(5, text="She was <i>gone</i>.")).system)


MODES = ("proofread", "copy", "line", "deep", "develop")


def passage(mode, text="[P1] She ran.", **more):
    return WriterRequest(**{"task": "edit", "mode": mode, "ais": [AI], "text": text, **more})


def test_every_way_of_editing_has_its_own_job_and_limits():
    systems = {mode: " ".join(prompt_for(passage(mode)).system) for mode in MODES}
    assert len(set(systems.values())) == 5
    for mode, system in systems.items():
        assert '{"done":true}' in system and "{{" not in system and "{job}" not in system
        assert ('"to":' in system) == (mode != "develop")
        assert ("Never add an event" in system) == (mode != "develop")
    assert "Never replace a correct word" in systems["proofread"]
    assert '"p":"P12-P14"' in systems["deep"] and '"P12-P14"' not in systems["line"]
    assert '"note"' not in systems["copy"] and '"note"' in systems["line"]
    # A consultant may speak openly about the plan. An editor's words end up in the book.
    assert "for your eyes only" in systems["line"] and "for your eyes only" not in systems["develop"]


def test_an_edit_carries_what_came_before_and_what_was_asked():
    asked = prompt_for(passage("line", context="He sat.", idea="Keep it short", avoid=["She sprinted."]))
    said = asked.messages[-1]["content"]
    assert said.index("He sat.") < said.index("[P1] She ran.") < said.index("Keep it short") < said.index("She sprinted.")
    assert not asked.fitted.sent


def test_an_edit_is_refused_when_it_can_not_be_done_whole():
    secrets = piece("intents", n=1500, must=True, tier="scene")
    assert fits(passage("proofread", "[P1] " + "word " * 300), by_letters, 4096)
    assert not fits(passage("line", pieces=[secrets]), by_letters, 4096)
    assert not fits(passage("develop", "[P1] " + "word " * 9000), by_letters, 8192)
    assert fits(passage("develop", "[P1] " + "word " * 9000), by_letters, 128_000)


def test_the_second_reading_gets_only_the_two_versions():
    prompt = prompt_for(WriterRequest(task="verify", ais=[AI], context="1\nbefore: a\nafter: b"))
    assert len(list(filter(None, prompt.system))) == 1 and prompt.messages[0]["content"] == "1\nbefore: a\nafter: b"


def test_a_character_gets_only_what_they_can_know():
    turns = [Turn(role="user", content="Hello"), Turn(role="assistant", content="Aye.")]
    prompt = prompt_for(WriterRequest(task="meet", ais=[AI], context="<you>\nYour name: Mara\n</you>", text="Who are you?", history=turns))
    assert len(list(filter(None, prompt.system))) == 1 and "Your name: Mara" in prompt.system[0]
    assert [m["content"] for m in prompt.messages] == ["Hello", "Aye.", "Who are you?"]


def test_a_character_stays_themself_when_there_is_little_room():
    turns = [Turn(role=role, content="word " * 400) for role in ("user", "assistant") * 6]
    request = WriterRequest(task="meet", ais=[AI], context="Your name: Mara. " + "page " * 6_000 + "THE LATEST", text="Who are you?", history=turns)
    prompt = prompt_for(request, window=8_000)
    asked = sum(len(t) // 4 for t in [*prompt.system, *(m["content"] for m in prompt.messages)])
    assert asked + prompt.max_tokens < 8_000
    assert "Your name: Mara" in prompt.system[0] and prompt.system[0].endswith("THE LATEST")


def test_new_pages_are_never_cut_short_unseen():
    request = WriterRequest(task="notice", ais=[AI], context="page " * 8_000)
    assert prompt_for(request).messages[0]["content"] == request.context.strip()
    assert not fits(request, lambda t: len(t) // 4, 8_000) and fits(request, lambda t: len(t) // 4, 64_000)


def test_what_a_character_knows_goes_next_to_the_question_within_its_budget():
    known = [piece(f"known{i}", n=900, score=1 - i / 100) for i in range(40)]
    request = WriterRequest(task="meet", ais=[AI], context="Your name: Mara.", text="Who are you?", pieces=known)
    prompt = prompt_for(request)
    asked = prompt.messages[-1]["content"]
    assert asked.startswith("<known>\n## known0\n") and asked.endswith("The author says to you:\nWho are you?")
    # Who they are stays the same from one question to the next, so it can be reused.
    assert "known0" not in prompt.system[0]
    assert prompt.fitted.tokens <= 8_000 and prompt.fitted.left
    small = prompt_for(request, window=4_096)
    assert small.fitted.tokens + small.max_tokens < 4_096


def test_a_scene_is_read_whole_or_not_at_all():
    request = WriterRequest(task="scene", ais=[AI], context="page " * 8_000)
    assert prompt_for(request).messages[0]["content"] == request.context.strip()
    assert not fits(request, lambda t: len(t) // 4, 8_000) and fits(request, lambda t: len(t) // 4, 64_000)
