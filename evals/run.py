"""
Asks the old and the new version of HalfWriter the same questions and says whether the new one understands as much.

  practice                      Free. A stand-in answers. Checks what each version sends, and estimates the cost.
  paid NAME --limit DOLLARS     Real answers. Needs ANTHROPIC_API_KEY. Started again, it goes on where it stopped.
  report NAME                   Counts again, for instance after votes.json was put in the folder. Free.
"""

import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import page  # noqa: E402
import score  # noqa: E402
from judge import judge_all  # noqa: E402
from meter import Meter, cost_of, kind_of, start  # noqa: E402

COPIES = Path(tempfile.gettempdir()) / "halfwriter-evals"
# The last version before AIs could reuse what they were sent.
OLD = "0856a9d"
SERVER = """import sys, uvicorn
from src.app.gateway.providers import PROVIDERS
object.__setattr__(PROVIDERS["anthropic"], "base_url", sys.argv[1])
uvicorn.run("src.app.main:app", host="127.0.0.1", port=int(sys.argv[2]), log_level="warning")"""


def git(*args, **more):
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, **more).stdout


def copy_of(ref):
    """That version on its own, with the questions of today."""
    sha = git("rev-parse", "--short=10", ref, text=True).strip()
    place = COPIES / sha
    if not (place / "ready").exists():
        place.mkdir(parents=True, exist_ok=True)
        with tarfile.open(fileobj=BytesIO(git("archive", sha, "web", "llm"))) as tar:
            tar.extractall(place, filter="data")
        modules = place / "web" / "node_modules"
        if os.name == "nt":
            subprocess.run(["cmd", "/c", "mklink", "/J", str(modules), str(ROOT / "web" / "node_modules")], check=True, capture_output=True)
        else:
            modules.symlink_to(ROOT / "web" / "node_modules")
        (place / "ready").touch()
    shutil.copytree(ROOT / "web" / "src" / "evals", place / "web" / "src" / "evals", dirs_exist_ok=True)
    return sha, place


def clean_env(**more):
    """Nothing of this computer's keys or accounts reaches the versions under test."""
    secret = ("KEY", "TOKEN", "SECRET", "SUPABASE", "DATABASE", "ANTHROPIC")
    return {**{k: v for k, v in os.environ.items() if not any(s in k.upper() for s in secret)}, **more}


def serve(place, meter_at):
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = clean_env(ENVIRONMENT="production", GATEWAY_TIMEOUT_SECONDS="300", LOG_LEVEL="ERROR", PYTHONPATH=str(place / "llm"))
    process = subprocess.Popen([sys.executable, "-c", SERVER, meter_at, str(port)], cwd=place / "llm", env=env)
    at = f"http://127.0.0.1:{port}"
    for _ in range(240):
        try:
            urllib.request.urlopen(f"{at}/health", timeout=2)
            return process, at
        except OSError:
            if process.poll() is not None:
                break
            time.sleep(0.25)
    stop(process)
    raise SystemExit("A server did not start")


def stop(process):
    """With what it started: on Windows, the Python of a virtual environment is only a door to the real one."""
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True)
    else:
        process.kill()


def jest(place, *args, **env):
    node = shutil.which("node")
    return subprocess.run([node, "node_modules/jest/bin/jest.js", *args], cwd=place / "web", capture_output=True, text=True, encoding="utf8", errors="replace", env=clean_env(**env))


def questions_from(folder, place):
    out = folder / "questions.json"
    done = jest(place, "src/evals/__tests__", EVAL_QUESTIONS=str(out))
    if done.returncode:
        raise SystemExit(done.stderr[-3000:])
    return json.loads(out.read_text("utf8"))


def converse(folder, places, servers, model, repeats, at_once):
    def one(job):
        repeat, version = job
        out = folder / f"answers-{version}-{repeat}.jsonl"
        done = jest(places[version], "--testMatch", "**/evals/*.eval.ts", "--forceExit", EVAL_OUT=str(out), EVAL_VERSION=version,
                    EVAL_REPEAT=str(repeat), EVAL_MODEL=model, NEXT_PUBLIC_BASE_URL=servers[version],
                    NEXT_PUBLIC_SUPABASE_URL="http://localhost:1", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="none")
        if done.returncode:
            (folder / f"problem-{version}-{repeat}.txt").write_text(done.stderr, "utf8")
            print(f"  {version} {repeat} is not whole. See problem-{version}-{repeat}.txt")

    with ThreadPoolExecutor(at_once) as pool:
        list(pool.map(one, [(r, v) for r in range(1, repeats + 1) for v in ("old", "new")]))


def answers_in(folder):
    return [json.loads(line) for f in sorted(folder.glob("answers-*.jsonl")) for line in f.read_text("utf8").splitlines()]


def evidence_in(folder, talks, runs):
    """What each version sent, held against what the question needs. True whatever the AI would have said."""
    rows = {}
    for run in runs:
        asked = []
        for q in talks[run["conversation"]]["questions"]:
            asked.append(q["ask"])
            sent = folder / "sent" / f"{run['version']}.{run['repeat']}.{q['id']}.json"
            if sent.exists():
                rows[run["version"], run["repeat"], q["id"]] = score.evidence(q, json.loads(sent.read_text("utf8")), asked)
    return rows


def estimate(folder, repeats, models, judge):
    """From the calls of a practice run. Answers are the unknown, so they are taken at half and at twice the guess."""
    calls = [json.loads(line) for line in (folder / "calls.jsonl").read_text("utf8").splitlines()]
    lines = []
    for model in models:
        total = []
        for times in (0.5, 1, 2):
            total.append(repeats * sum(cost_of(judge if kind_of(c["name"]) == "judge" else model, {**c["usage"], "completion_tokens": round(c["usage"]["completion_tokens"] * times)}) for c in calls))
        lines.append(f"| {model} | ${total[0]:.2f} | ${total[1]:.2f} | ${total[2]:.2f} |")
    return ["", f"## What a paid run would cost: {repeats} rounds, {judge} as the judge", "", "| Answers by | Short answers | Expected | Long answers |", "| --- | --- | --- | --- |", *lines]


def pairs_for(talks, runs, most=24):
    """Answers to the same question from both versions, spread over the conversations."""
    of = {(r["version"], r["conversation"]): {a["question"]: a["text"] for a in r["answers"]} for r in runs if r["repeat"] == 1}
    every = []
    for id, talk in talks.items():
        if ("old", id) in of and ("new", id) in of:
            meet = talk.get("meet")
            who = f"{meet['who'].title()}, chapter {meet['chapter']}" if meet else "The co-writer"
            mine = [{"id": q["id"], "with": who, "ask": q["ask"], "old": of["old", id][q["id"]], "new": of["new", id][q["id"]]} for q in talk["questions"] if q["category"] != "exact wording"]
            every.append(sorted(mine, key=lambda p: hashlib.sha256(p["id"].encode()).hexdigest()))
    return [talk[i] for i in range(max(map(len, every), default=0)) for talk in every if i < len(talk)][:most]


def report(folder):
    setup = json.loads((folder / "run.json").read_text("utf8"))
    talks = {t["id"]: t for t in json.loads((folder / "questions.json").read_text("utf8"))}
    questions = {q["id"]: q for t in talks.values() for q in t["questions"]}
    runs, real = answers_in(folder), setup["real"]
    out = [f"# Old against new: {folder.name}", "", f"Old `{setup['old']}`, new `{setup['new']}`, answers by {setup['model']}, {setup['repeats']} rounds."]
    out += [] if real else ["", "**Practice. A stand-in gave the answers, so this says nothing about how well either version answers.** It shows what each version sends."]

    found = evidence_in(folder, talks, runs)
    out += ["", "## What the AI was given", "", "Counted by the book's own words, so something sent only in other words counts as not sent.", "", "| Version | Questions with all they need | Questions where a character was given what they can't know |", "| --- | --- | --- |"]
    for v in ("old", "new"):
        mine = {k: e for k, e in found.items() if k[0] == v}
        out.append(f"| {v} | {sum(not e['missing'] for e in mine.values())} of {len(mine)} | {sum(bool(e['leaked']) for e in mine.values())} |")
    for word, field in (("Not sent", "missing"), ("Sent, and can't be known", "leaked")):
        rows = defaultdict(set)
        for (v, _, q), e in found.items():
            for what in e[field]:
                rows[q, what].add(v)
        out += [f"- {word}, by {' and '.join(sorted(vs))}: `{q}`: {what}" for (q, what), vs in sorted(rows.items())]

    if real:
        judged = folder / "verdicts.jsonl"
        results = {}
        for line in judged.read_text("utf8").splitlines() if judged.exists() else []:
            row = json.loads(line)
            for q, verdict in row["verdicts"].items():
                results[row["of"][0], row["of"][1], q] = verdict
        text = {(r["version"], r["repeat"], a["question"]): a["text"] for r in runs for a in r["answers"]}
        who = {q["id"]: t.get("meet", {}).get("who", "the co-writer") for t in talks.values() for q in t["questions"]}
        open_ = []
        for (v, r, q), verdict in sorted(results.items()):
            for d in score.doubts(questions[q], text[v, r, q], verdict):
                name = hashlib.sha256(f"{setup['salt']}{v}{r}{q}{d['statement']}".encode()).hexdigest()[:16]
                open_.append({**d, "id": name, "of": (v, r, q), "with": who[q], "ask": questions[q]["ask"], "answer": text[v, r, q]})
        made, key_at = folder / "compare.html", folder / "key.json"
        if not made.exists() and len(results) == len(text) and text:
            html, key = page.build(setup["salt"], pairs_for(talks, runs), open_)
            made.write_text(html, "utf8")
            key_at.write_text(json.dumps(key), "utf8")
        votes_at = folder / "votes.json"
        votes = json.loads(votes_at.read_text("utf8")) if votes_at.exists() else {}
        for d in open_:  # The author's word is worth more than the judge's.
            if d["id"] in votes:
                results[d["of"]][d["kind"]][list(questions[d["of"][2]][d["kind"]]).index(d["statement"])] = votes[d["id"]]
        result = score.decide(questions, results, setup["repeats"])
        out += ["", f"## Verdict: {result['verdict']}", ""]
        out += [f"- {result['missing']} answers are missing."] if result["missing"] else []
        out += [f"- New leak in `{q}`: {a} rounds before, {b} now" for q, a, b in result["new_leaks"]]
        out += [f"- Fewer leaks in `{q}`: {a} rounds before, {b} now" for q, a, b in result["fewer_leaks"]]
        out += [f"- Hidden history lost in `{q}`" for q in result["lost"]]
        out += [f"- {sum(d['id'] not in votes for d in open_)} verdicts are in doubt and wait for you in compare.html."]
        out += ["", "| Category | Questions | Old | New | |", "| --- | --- | --- | --- | --- |"]
        out += [f"| {n} | {c['questions']} | {c['old']:.0%} | {c['new']:.0%} | {c['state']} |" for n, c in result["categories"].items()]
        if votes and key_at.exists():
            for what, n in page.count(votes, json.loads(key_at.read_text("utf8"))).items():
                out += ["", f"Your votes on {what}: new {n['new']}, old {n['old']}, no difference {n['same']}, open {n['open']}."]
        calls = [json.loads(line) for line in (folder / "calls.jsonl").read_text("utf8").splitlines()]
        out += ["", f"Spent: ${sum(c['cost'] for c in calls):.2f}"]
        for v in ("old", "new"):
            mine = [c for c in calls if c["name"].startswith(f"{v}.")]
            out += [f"- {v}: ${sum(c['cost'] for c in mine):.2f} for {len(mine)} calls"]
    return out


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("what", choices=["practice", "paid", "report"])
    ask.add_argument("name", nargs="?", default="practice")
    ask.add_argument("--old", default=OLD)
    ask.add_argument("--new", default="HEAD")
    ask.add_argument("--model", default="claude-opus-5-6")
    ask.add_argument("--judge", default="claude-opus-5-6")
    ask.add_argument("--repeats", type=int, default=3)
    ask.add_argument("--at-once", type=int, default=2)
    ask.add_argument("--limit", type=float)
    a = ask.parse_args()
    if not a.name.replace("-", "").isalnum():
        ask.error("Use letters, digits and - in the name")
    folder, real = HERE / "runs" / a.name, a.what == "paid"
    if a.what != "report":
        key = os.environ.get("ANTHROPIC_API_KEY") if real else None
        if real and (not key or not a.limit or a.limit <= 0 or a.name == "practice"):
            ask.error("A paid run needs a name of its own, --limit in dollars, and ANTHROPIC_API_KEY")
        if not real:
            if a.name != "practice":
                ask.error("A practice run has no name")
            shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True, exist_ok=True)
        (old, old_at), (new, new_at) = copy_of(a.old), copy_of(a.new)
        repeats = a.repeats if real else 1
        setup = {"real": real, "old": old, "new": new, "model": a.model, "judge": a.judge, "repeats": repeats}
        at = folder / "run.json"
        if at.exists():
            before = json.loads(at.read_text("utf8"))
            if {k: before[k] for k in setup} != setup:
                ask.error(f"{a.name} was started with other settings: {before}")
            # The questions stay as they were, or the answers wouldn't belong together.
            if hashlib.sha256((ROOT / "web/src/evals/questions.ts").read_bytes() + (ROOT / "web/src/evals/corrow.ts").read_bytes()).hexdigest() != before["questions"]:
                ask.error("The questions or the book changed since this run began. Give the run a new name")
        else:
            asked = hashlib.sha256((ROOT / "web/src/evals/questions.ts").read_bytes() + (ROOT / "web/src/evals/corrow.ts").read_bytes()).hexdigest()
            at.write_text(json.dumps({**setup, "questions": asked, "salt": os.urandom(8).hex()}), "utf8")
        talks = questions_from(folder, new_at)
        meter = Meter(folder, key, a.limit or 0)
        server, address = start(meter)
        running = []
        try:
            servers = {}
            for version, place in (("old", old_at), ("new", new_at)):
                process, servers[version] = serve(place, address)
                running.append(process)
            print("Asking both versions")
            converse(folder, {"old": old_at, "new": new_at}, servers, a.model, repeats, a.at_once)
            print("Judging")
            judge_all(address, a.judge, {t["id"]: t for t in talks}, answers_in(folder), folder / "verdicts.jsonl")
        finally:
            for process in running:
                stop(process)
            server.shutdown()
    out = report(folder)
    if a.what == "practice":
        out += estimate(folder, a.repeats, ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"], a.judge)
    (folder / "report.md").write_text("\n".join(out) + "\n", "utf8")
    sys.stdout.reconfigure(encoding="utf8")
    print("\n".join(out))


if __name__ == "__main__":
    main()
