# Is the new version as intelligent as the old one?

Asks two versions of HalfWriter the same 96 questions, through their own chat and Character Talk, and compares the answers. It covers two books: *A Path to Heaven* (ten short chapters, with Aeloria) and *The Lamp at Corrow* (forty chapters, about 40,000 words, with planted clues, secrets and mistakes). The questions and their known answers are in `web/src/evals`.

Run everything from the root of the repository, with the Python of `llm`.

| Command | What it does | Cost |
| --- | --- | --- |
| `llm/.venv/Scripts/python evals/run.py practice` | A stand-in answers. Shows what each version sends, and estimates the cost of a paid run. Takes about two minutes | Free |
| `llm/.venv/Scripts/python evals/run.py paid first --limit 30` | Claude answers and judges, three rounds | Real money, up to the limit |
| `llm/.venv/Scripts/python evals/run.py report first` | Counts again, with your votes | Free |
| `llm/.venv/Scripts/python -m pytest evals -q` | Tests the test | Free |

By default the old version is `0856a9d` and the new one is the last commit. `--old`, `--new`, `--model`, `--judge` and `--repeats` change that.

## A paid run

1. Set `ANTHROPIC_API_KEY` in your own terminal. Only the meter reads it. It is never written down or given to the versions under test.
2. Start it with a name and a limit in dollars. Before each call, the most it could cost is set aside, so the limit can't be passed. The last few dollars of it may stay unused for the same reason.
3. If it stops, start the same command again. Conversations that are whole aren't paid for twice.
4. Open `evals/runs/NAME/compare.html`, vote, and save `votes.json` in that folder. You compare 24 pairs of answers without knowing which version wrote them, and settle the verdicts in doubt.
5. Run `report`.

## What counts as a pass

- **FAIL:** the new version gives away something in more rounds than the old one, loses hidden history it used to know, or is lower in a category by more than luck explains (10% or less).
- **UNCLEAR:** a category is lower, but it may be luck. More rounds can tell.
- **INCOMPLETE:** answers are missing.
- **PASS:** none of these.

Claude judges each answer against the known facts, without being told the version. Every statement also has a plain pattern of words. Where the two disagree, you decide. Your votes on voice and depth are shown next to the verdict and don't change it.

## What it doesn't cover

Search by meaning, editing, whole-book checks, and AIs other than Claude. The records of who knows what were written by hand, so how well an AI reads scenes isn't tested either. The days between the planted scenes of the long book are plain filler, which real chapters are not.
