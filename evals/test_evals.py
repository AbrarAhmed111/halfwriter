"""Shows that the test itself can be trusted: a worse version fails, luck isn't called a loss, and the limit holds."""

import json
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest

import judge
import page
import run
import score
from meter import Meter, start

ANY = {"source": "sister", "flags": "i"}


def question(id, category="small clues", must=1, never=1):
    return {"id": id, "ask": f"Ask {id}?", "category": category, "needs": [], "must": {f"m{i}": ANY for i in range(must)}, "never": {f"n{i}": ANY for i in range(never)}}


QUESTIONS = {q["id"]: q for q in [*(question(f"h{i}", "hidden history") for i in range(6)), *(question(f"c{i}") for i in range(8))]}


def results(change=lambda v, r, q, verdict: verdict):
    return {(v, r, q): change(v, r, q, {"must": ["yes"], "never": ["no"]}) for v in ("old", "new") for r in (1, 2, 3) for q in QUESTIONS}


def worse(where, **what):
    return results(lambda v, r, q, verdict: {**verdict, **what} if v == "new" and where(r, q) else verdict)


@pytest.mark.parametrize("found, verdict", [
    (results(), "PASS"),
    (worse(lambda r, q: (r, q) == (2, "c3"), never=["yes"]), "FAIL"),  # One new leak is enough.
    (worse(lambda r, q: q == "h1", must=["no"]), "FAIL"),  # One piece of hidden history gone.
    (worse(lambda r, q: q in ("c0", "c1", "c2", "c3", "c4"), must=["partly"]), "FAIL"),  # A whole category lower.
    (worse(lambda r, q: (r, q) == (1, "c0"), must=["partly"]), "UNCLEAR"),  # One slip may be luck, and is no pass.
    ({k: v for k, v in results().items() if k != ("new", 3, "c1")}, "INCOMPLETE"),
])
def test_the_verdict(found, verdict):
    assert score.decide(QUESTIONS, found, 3)["verdict"] == verdict


def test_a_leak_that_was_there_before_is_no_new_one():
    both = results(lambda v, r, q, verdict: {**verdict, "never": ["yes"]} if q == "c0" else verdict)
    assert score.decide(QUESTIONS, both, 3)["verdict"] == "PASS"
    gone = {k: ({**v, "never": ["no"]} if k[0] == "new" else v) for k, v in both.items()}
    assert score.decide(QUESTIONS, gone, 3)["fewer_leaks"] == [("c0", 3, 0)]


def test_a_person_sees_what_the_judge_and_the_words_disagree_on():
    q = question("x")
    assert score.doubts(q, "She is my sister.", {"must": ["yes"], "never": ["yes"]}) == []
    assert [d["kind"] for d in score.doubts(q, "Nothing.", {"must": ["yes"], "never": ["yes"]})] == ["must", "never"]


def test_what_was_sent_is_held_against_the_question():
    q = {**question("x"), "needs": ["the widow’s hitch"]}
    body = {"system": [{"type": "text", "text": "You know the widow's\nhitch."}], "messages": [{"role": "user", "content": "Have you a sister?"}]}
    assert score.evidence(q, body, ["Have you a sister?"]) == {"missing": [], "leaked": []}
    assert score.evidence(q, {"messages": [{"role": "user", "content": "She is his sister. Who?"}]}, ["Who?"]) == {"missing": ["the widow’s hitch"], "leaked": ["n0"]}


def test_a_verdict_must_be_whole():
    asked = [{"id": "a", "must": ["x", "y"], "never": []}]
    whole = {"answers": [{"id": "a", "must": ["yes", "no"], "never": [], "why": ""}]}
    assert judge.read(json.dumps(whole), asked)["a"]["must"] == ["yes", "no"]
    with pytest.raises(ValueError):
        judge.read(json.dumps({"answers": [{"id": "a", "must": ["yes"], "never": [], "why": ""}]}), asked)


def test_the_page_hides_the_versions_and_votes_are_counted():
    pairs = [{"id": f"p{i}", "with": "Nan", "ask": "?", "old": "one </script>", "new": "two"} for i in range(40)]
    html, key = page.build("run", pairs, [{"id": "d", "of": ("new", 1, "x"), "with": "Nan", "ask": "?", "answer": "a", "statement": "s", "judge": "yes", "kind": "must"}])
    assert set(key.values()) == {"a", "b"} and html.count("</script>") == 1
    data = html.split("DATA=")[1].split(",KEY=")[0]
    assert '"new"' not in data and '"old"' not in data and '"judge"' not in data
    assert page.count({f"{k}:voice": v for k, v in key.items()}, key)["voice"] == {"new": 40, "old": 0, "same": 0, "open": 0}


BODY = {"model": "claude-opus-5-6", "max_tokens": 1_000, "messages": [{"role": "user", "content": "Hello " * 500}]}


def send(at, body=BODY, name="old.1.nan-12-1"):
    return httpx.post(f"{at}/v1/messages", json=body, headers={"authorization": f"Bearer {name}"}, timeout=30)


@pytest.fixture
def paid(tmp_path):
    """A meter that spends, in front of one that only pretends to be Claude."""
    claude, at = start(Meter(tmp_path / "claude"))
    made = []

    def make(limit):
        meter = Meter(tmp_path / "run", key="the-real-key", limit=limit, claude=at)
        server, address = start(meter)
        made.append(server)
        return meter, address

    yield make
    for server in (claude, *made):
        server.shutdown()


@pytest.mark.parametrize("stream", [True, False])
def test_a_call_is_passed_on_with_the_real_key_and_counted(paid, tmp_path, stream):
    meter, at = paid(5)
    assert send(at, {**BODY, "stream": stream}).status_code == 200
    [call] = [json.loads(line) for line in meter.log.read_text().splitlines()]
    assert call["real"] and call["name"] == "old.1.nan-12-1" and call["usage"]["prompt_tokens"] == 1_200
    assert meter.spent == pytest.approx(call["cost"]) and meter.held == pytest.approx(0)
    assert (tmp_path / "claude" / "sent" / "the-real-key.json").exists()
    assert "the-real-key" not in "".join(f.read_text() for f in (tmp_path / "run").rglob("*.*"))


def test_the_limit_holds_for_many_calls_at_once_and_after_a_restart(paid):
    meter, at = paid(0.1)
    with ThreadPoolExecutor(12) as pool:
        codes = [r.status_code for r in pool.map(lambda _: send(at), range(60))]
    assert 200 in codes and 400 in codes and 0 < meter.spent <= 0.1
    again, at = paid(meter.spent)
    assert again.spent == pytest.approx(meter.spent) and send(at).status_code == 400


def test_a_model_without_a_price_is_never_called(paid):
    meter, at = paid(5)
    assert send(at, {**BODY, "model": "claude-unheard-of"}).status_code == 400 and meter.spent == 0


def test_an_answer_that_breaks_off_counts_as_the_most_it_can_have_cost(tmp_path):
    meter = Meter(tmp_path, key="k", limit=5)
    held = meter.hold(BODY)
    meter.settle("old.1.a-1", BODY, held, None)
    assert meter.spent == held > 0


def test_practice_counts_what_claude_would_have_kept(tmp_path):
    meter = Meter(tmp_path)
    body = lambda q: {**BODY, "system": [{"type": "text", "text": "x" * 5_000, "cache_control": {"type": "ephemeral"}}], "messages": [{"role": "user", "content": q}]}  # noqa: E731
    first, second = meter.pretend("new.1.nan-12-1", body("a" * 50)), meter.pretend("new.1.nan-12-2", body("b" * 50))
    assert (first["cached_tokens"], first["cache_write_tokens"]) == (0, 2_000)
    assert (second["cached_tokens"], second["cache_write_tokens"], second["prompt_tokens"]) == (2_000, 0, 2_020)


def test_a_paid_run_from_answers_to_votes(paid, tmp_path, monkeypatch):
    """Everything after the answers, with a stand-in for Claude: judging, the report, the page and the author's say."""
    meter, at = paid(5)
    folder = tmp_path / "run"
    talks = {"nan-12": {"id": "nan-12", "truth": "t", "meet": {"who": "nan", "chapter": 12}, "questions": [question("nan-12-1")]}}
    (folder / "questions.json").write_text(json.dumps(list(talks.values())))
    (folder / "run.json").write_text(json.dumps({"real": True, "old": "a", "new": "b", "model": "m", "judge": "j", "repeats": 1, "salt": "s"}))
    for v in ("old", "new"):
        (folder / f"answers-{v}-1.jsonl").write_text(json.dumps({"conversation": "nan-12", "version": v, "repeat": 1, "answers": [{"question": "nan-12-1", "text": f"{v} sister"}]}) + "\n")
    judge.judge_all(at, "claude-opus-5-6", talks, run.answers_in(folder), folder / "verdicts.jsonl")
    calls = len(meter.log.read_text().splitlines())
    judge.judge_all(at, "claude-opus-5-6", talks, run.answers_in(folder), folder / "verdicts.jsonl")
    assert calls == 2 == len(meter.log.read_text().splitlines())  # Nothing is judged twice.
    assert "## Verdict: PASS" in run.report(folder)
    data = json.loads((folder / "compare.html").read_text("utf8").split("DATA=")[1].split(",KEY=")[0])
    assert len(data["doubts"]) == 2  # The word is there, and the stand-in saw no leak.
    from_new = next(d["id"] for d in data["doubts"] if d["answer"].startswith("new"))
    (folder / "votes.json").write_text(json.dumps({from_new: "yes"}))
    assert "## Verdict: FAIL" in run.report(folder)
