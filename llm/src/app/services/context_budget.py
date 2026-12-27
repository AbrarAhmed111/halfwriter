"""
Fits what the story remembers into one request.

The browser finds the pieces and says how much each matters. Only here is it known which model will read them, so
this is where they are weighed against its window, once for every model that gets tried.

What always holds:
- The instructions, the passage and room for the answer come first. The story gets a share of what is left.
- Pieces the work can't do without are never dropped, and neither is a warning about the plot. When space runs out,
  the longest of them lose their oldest words instead.
- Everything else competes by how relevant it is. A piece that doesn't fit is sent in its short form before it is
  left out, so detail goes before facts do.
- The same thing is never said twice.
"""

import re
from dataclasses import dataclass, field
from typing import Callable, Dict, List, Set

from src.app.schemas.writer import Piece

# Tokens of story worth sending for each kind of work. A better answer to "fix the grammar" is not in chapter three.
BUDGETS: Dict[str, int] = {
    "polish": 900, "shorten": 1_400, "rewrite": 3_600, "describe": 3_600, "expand": 4_200, "show": 3_600,
    "emotion": 4_200, "tension": 4_200, "dialogue": 5_000, "lines": 7_000, "draft": 24_000, "chat": 26_000, "plan": 30_000,
    "check": 24_000, "meet": 8_250,
    "proofread": 900, "copy": 2_400, "line": 6_000, "deep": 9_000, "develop": 24_000,
}
# Never fill a window completely: counts are estimates.
FILL = 0.9
# Two texts that share this much of their wording say the same thing.
SAME = 0.72
# Where a piece goes. What changes least comes first, so providers can reuse the start of the request.
TIERS = ("story", "scene", "found")


@dataclass
class Fitted:
    """What made it into the request, and what happened to the rest."""
    sections: Dict[str, str]
    sent: List[Dict[str, object]] = field(default_factory=list)
    left: List[Dict[str, object]] = field(default_factory=list)
    tokens: int = 0
    budget: int = 0


def budget_for(job: str, window: int, taken: int, answer: int, passage: int, vital: int = 0) -> int:
    """
    Tokens the story may use: what the job is worth, or whatever the window has left if that is less. `vital` is what
    the work can't be done without, so a long list of secrets is never cut only to save tokens.
    """
    worth = max(BUDGETS[job] + passage // 2, vital)
    return max(0, min(worth, int(window * FILL) - taken - answer))


def _shingles(text: str) -> Set[str]:
    words = re.findall(r"\w+", text.lower())
    return {" ".join(words[i:i + 3]) for i in range(max(1, len(words) - 2))} if words else set()


def _render(piece: Piece, text: str) -> str:
    return f"## {piece.name}\n{text}"


def _tail(text: str, room: int, count: Callable[[str], int]) -> str:
    """The end of a text, from the start of a sentence. The words nearest the work matter most."""
    if room <= 0:
        return ""
    if count(text) <= room:
        return text
    kept: List[str] = []
    used = 0
    for part in reversed(re.split(r"(?<=[.!?…”\"])\s+|\n+", text)):
        cost = count(part) + 1
        if used + cost > room:
            break
        kept.insert(0, part)
        used += cost
    return " ".join(kept) or text[-room * 3:]


def fit(pieces: List[Piece], budget: int, count: Callable[[str], int]) -> Fitted:
    chosen: Dict[int, str] = {}
    left: List[Dict[str, object]] = []
    seen: List[Set[str]] = []
    used = 0

    def repeats(text: str) -> bool:
        mine = _shingles(text)
        return len(mine) > 4 and any(len(mine & other) / len(mine) >= SAME for other in seen)

    def take(i: int, text: str) -> None:
        nonlocal used
        chosen[i] = text
        used += count(_render(pieces[i], text)) + 1
        seen.append(_shingles(text))

    must = [i for i, p in enumerate(pieces) if p.must]
    needs = {i: count(_render(pieces[i], pieces[i].text)) + 1 for i in must}
    room = budget
    # The shortest first, so that one long page can't push out the rules and the warnings.
    for n, i in enumerate(sorted(must, key=lambda i: needs[i])):
        piece = pieces[i]
        share = room // (len(must) - n)
        text = piece.text
        if needs[i] > share:
            text = piece.brief if piece.brief and count(_render(piece, piece.brief)) < share \
                else _tail(piece.text, share - count(_render(piece, "")) - 1, count)
        if text:
            before = used
            take(i, text)
            room -= used - before
        else:
            left.append({"id": piece.id, "why": "room"})

    rest = sorted((i for i, p in enumerate(pieces) if not p.must), key=lambda i: (-pieces[i].score, i))
    for i in rest:
        piece = pieces[i]
        if repeats(piece.text):
            left.append({"id": piece.id, "why": "repeat"})
            continue
        for text in filter(None, (piece.text, piece.brief)):
            if used + count(_render(piece, text)) + 1 <= budget:
                take(i, text)
                break
        else:
            left.append({"id": piece.id, "why": "room"})

    result = Fitted(sections={}, left=left, tokens=used, budget=budget)
    for tier in TIERS:
        mine = [i for i in sorted(chosen) if pieces[i].tier == tier]
        result.sections[tier] = "\n\n".join(_render(pieces[i], chosen[i]) for i in mine)
        result.sent += [{"id": pieces[i].id, "tokens": count(chosen[i]),
                         **({"short": True} if chosen[i] != pieces[i].text else {})} for i in mine]
    return result
