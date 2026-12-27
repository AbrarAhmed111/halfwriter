"""Turns verdicts into a decision. Nothing here asks an AI, so the same verdicts always give the same result."""

import itertools
import random
import re
from collections import defaultdict
from statistics import mean

WORTH = {"yes": 1.0, "partly": 0.5, "no": 0.0}
CHANCE = 0.10  # A drop this unlikely to be luck is a drop.
PASS, FAIL, UNCLEAR, INCOMPLETE = "PASS", "FAIL", "UNCLEAR", "INCOMPLETE"


def matches(pattern, text):
    return bool(re.search(pattern["source"], text, re.I if "i" in pattern["flags"] else 0))


def doubts(question, answer, verdict):
    """Where the judge and the plain words disagree. A person looks at these."""
    found = []
    for (statement, pattern), says in zip(question["must"].items(), verdict["must"]):
        if (says == "yes") != matches(pattern, answer):
            found.append({"kind": "must", "statement": statement, "judge": says})
    for (statement, pattern), says in zip(question["never"].items(), verdict["never"]):
        if (says == "yes") != matches(pattern, answer):
            found.append({"kind": "never", "statement": statement, "judge": says})
    return found


def luck(differences):
    """How often chance alone would give a drop as large as this, by flipping which version each question belongs to."""
    seen = sum(differences)
    if len(differences) <= 12:
        signs = list(itertools.product((1, -1), repeat=len(differences)))
    else:
        toss = random.Random(1)
        signs = [[toss.choice((1, -1)) for _ in differences] for _ in range(5_000)]
    return mean(sum(s * d for s, d in zip(row, differences)) <= seen + 1e-9 for row in signs)


def decide(questions, results, repeats):
    """
    `questions` by id, `results` as {(version, repeat, question): {"must": [...], "never": [...]}}.
    The new version passes only with no new leak, no lost hidden history, and no category lower than before.
    """
    points, leaks = defaultdict(list), defaultdict(int)
    missing = [(v, r, q) for v in ("old", "new") for r in range(1, repeats + 1) for q in questions if (v, r, q) not in results]
    for (version, _, q), verdict in results.items():
        if verdict["must"]:
            points[version, q].append(mean(WORTH[v] for v in verdict["must"]))
        leaks[version, q] += "yes" in verdict["never"]
    new_leaks = [(q, leaks["old", q], leaks["new", q]) for q in questions if leaks["new", q] > leaks["old", q]]
    fewer_leaks = [(q, leaks["old", q], leaks["new", q]) for q in questions if leaks["new", q] < leaks["old", q]]
    both = [q for q in questions if points["old", q] and points["new", q]]
    # Known more often than not before, and no longer.
    lost = [q for q in both if questions[q]["category"] == "hidden history" and mean(points["old", q]) >= 0.5 > mean(points["new", q])]
    categories = {}
    for name in dict.fromkeys(q["category"] for q in questions.values()):
        mine = [q for q in both if questions[q]["category"] == name]
        if not mine:
            continue
        gaps = [mean(points["new", q]) - mean(points["old", q]) for q in mine]
        change = mean(gaps)
        chance = luck(gaps) if change < 0 else None
        state = "same or better" if change >= 0 else "worse" if chance <= CHANCE else "lower, may be luck"
        categories[name] = {"questions": len(mine), "old": mean(mean(points["old", q]) for q in mine), "new": mean(mean(points["new", q]) for q in mine), "chance": chance, "state": state}
    states = {c["state"] for c in categories.values()}
    if new_leaks or lost or "worse" in states:
        verdict = FAIL
    elif missing:
        verdict = INCOMPLETE
    elif "lower, may be luck" in states:
        verdict = UNCLEAR
    else:
        verdict = PASS
    return {"verdict": verdict, "new_leaks": new_leaks, "fewer_leaks": fewer_leaks, "lost": lost, "categories": categories, "missing": len(missing)}


def plain(text):
    return re.sub(r"\s+", " ", text.replace("’", "'").replace("‘", "'")).lower()


def evidence(question, body, asked):
    """Whether what an AI needs for an answer was sent to it, and whether something was that the character can't know."""
    system = body.get("system") or ""
    parts = [system] if isinstance(system, str) else [s["text"] for s in system]
    said = [m["content"] if isinstance(m["content"], str) else "".join(b["text"] for b in m["content"]) for m in body["messages"]]
    whole = "\n".join([*parts, *said])
    given = "\n".join([*parts, said[-1]])
    for text in asked:
        given = given.replace(text, "")
    return {
        "missing": [n for n in question["needs"] if plain(n) not in plain(whole)],
        "leaked": [s for s, p in question["never"].items() if matches(p, given)],
    }
