# Story Chat that remembers: audit, architecture and implementation plan

Date: 2026-12-27. Status: **approved and built on 2026-12-27. The tests with a real AI haven’t been run yet.**

## Intent

The author develops the story by talking about it. When they reveal a motive, a twist or a rule, HalfWriter notices, says
what it understood, and asks whether to save it. What they save becomes part of the Story Bible, in the record it belongs
to, and every AI feature uses it from then on.

**The fundamental rule: the AI detects and proposes. The author decides and confirms.**

Goals:

- Notice story information in a conversation, and tell it apart from questions, what-ifs, ideas and roleplay.
- Ask once, for everything found together, with the changes and any conflicts open to review.
- Improve existing records instead of adding loose notes beside them.
- Keep what kind of statement it is, where it came from, who knows it and when readers learn it.

Not goals:

- No second memory store beside the Story Bible.
- No saving from Character Talk. The author decided earlier that those talks are never saved.
- No reading of old conversations for things that were missed.

It has failed, even if it works technically, if it saves without a yes, nags, turns a what-if into canon, or adds
something the author never said.

---

## A. What exists today

Checked by reading the code. The web test suite was run once as a baseline: 784 passed and 1 failed. The failure is a timing test
(`review/__tests__/count.test.ts`) that passes when run alone. No AI was called and no story text was read.

| Area | Today | Where |
|---|---|---|
| Conversations | The chat beside the page and the Talk page share one engine. Saved in the browser and in `story_talks`, synced and merged across devices | `memory/converse.ts`, `store/talks.ts` |
| Talk page suggestions | An answer can suggest up to five notes. Each is its own card with four buttons | `memory/notes.ts`, `components/story/note-card.tsx` |
| Changes from the chat | An answer can change people, places, things, groups, rules and relationships | `memory/edits.ts` |
| Story bible import | Takes a document apart into facts, matches names, compares each with the saved record, finds conflicts, waits for approval, saves in place, keeps sources, can be undone | `web/src/bible` |
| Noticing from pages | Suggests note changes from new scenes, waits for a yes, remembers refusals | `living/notice.ts` |
| Who knows what | A record of who knows what and since when, made from the pages | `web/src/ledger` |
| Finding what matters | Ranks notes, plans, secrets and pages for each kind of work | `memory/gather.ts`, `memory/chunks.ts` |

### Findings that shape the design

1. **The chat already breaks the new rule.** Its prompt says that when the author "tells you something in the notes is
   wrong or missing", it should change it and not ask. Additions are saved at once with an Undo, and only deletions,
   merges and replacements wait (`risk` in `edits.ts`). A test fixes this behaviour in place.
2. **The chat has no home for a twist.** From there it can't write secrets, plans, decisions or open questions. The Talk page can.
3. **The Talk page doesn't compare.** Its notes about a person are glued to the end of the description. There is no check
   for repeats or conflicts, and no source is kept.
4. **The import already does most of what is asked.** Matching, enriching in place, conflicts with "use, keep, both or my
   own words", approval, sources and undo all exist and are tested. It only accepts documents.
5. **Saved secrets can stay invisible to the characters they concern.** If a secret about Aeloria doesn't say whether she
   knows it, Character Talk leaves it out and asks the author. So the moment of saving must ask who knows.
6. **The whole-book continuity check never sees the Story Bible.** It only gets the pages, and what is meant to be unclear.
   A saved bond wouldn't count as an established fact there. "Does this fit?" for one passage does get the notes.
7. **A source can only name an import.** There is no place for the conversation, the message or the kind of statement.

---

## B. Approaches

| | What it is | For | Against |
|---|---|---|---|
| **1. Feed conversations into the import's pipeline (recommended)** | The author's message is treated like a very short document. Same facts, comparison, conflicts and saving | Conflicts and enrichment already work and are tested. One way to change the bible | Two more AI requests each time something is found |
| 2. Extend the Talk page's suggestion lines | The answer itself also says what to change | No extra request | The model compares while it talks, sees only part of the records, and would have to find conflicts by the way. Weakest where it matters most |
| 3. A separate table of chat memories | Each fact is a row that is searched | Quick to add | A second truth beside the bible, which the brief rules out |

---

## C. Architecture

```text
author's message
   |
   v
answer (one request, as today) ---- ends with a hidden line only when the author told something new
   |                                        |
   v                                        v
shown at once                        card: "I noticed some story information"
                                            |  in the background
                                            v
                              take apart    new task `told`, same facts as the import
                              compare       existing task `compare`, against the saved records
                                            |
                       +--------------------+--------------------+
                       v                                         v
                Save Information                               Ignore
                       |                                         |
             conflicts answered first                 nothing in the story changes
                       v                              remembered on the message
             adopt.ts puts it into the records
                       v
        Story Bible (the story document) --> memory pieces, updated as after any edit
                       v
  Story Chat, Character Talk, Editing, Checks, Review, Bible, Timeline
```

Until the author saves, everything found lives **only on the message** (`Message.found`). It is never in the project, so
no other feature can use it.

### C1. Noticing

- Both prompts, `_CHAT` and `_PLAN`, may end an answer with one line:
  `@@ {"do":"told","points":["…"],"q":"the author's own words"}`.
- It is only for what **the author** said, or an idea of the AI's that the author has clearly agreed to.
- Not for questions, what-ifs, tasks, opinions on the writing, roleplay, or what the notes already say.
- An idea or alternative the author wants to keep in mind may be offered, but only as an idea.
- Code checks what the model says. `q` must really be in the author's messages. A message that `isWondering` can only
  give ideas and never canon. Points already answered in this conversation are dropped.
- **When it misses something:** every message of the author's gets a "Remember this" action, which starts the same steps.

Why it is part of the answer: a separate request after every message would add cost and waiting to conversations that
mostly reveal nothing.

### C2. Understanding

New task `told`. It gets the author's words, the few exchanges before them (only to understand "she" and "that"), and the known names.
It answers in the import's format, so `factsIn` can read it, plus `as`, the kind of statement.

- It may only state what the author said, and every fact needs a quote from the author's messages.
- If a pronoun could mean two people, it doesn't choose. It returns a question, which the card shows.

Then the import's `targetsOf`, `batchesOf`, `compare` and `proposalsIn` run unchanged.

### C3. Where each kind of information goes

Each point gets one home, so nothing is stored twice.

| The author says | Saved in | Existing? |
|---|---|---|
| Motive, backstory, trait, voice | The person: `wants`, `past`, `traits`, `speech` | Yes |
| Family or other tie | `relationships` | Yes |
| Hidden truth, twist, reason readers don't know yet | `plans` as a secret or twist, with `who`, `knows`, `reveal` | Yes |
| How readers first misread something | The text of that same secret: "Readers first think …. In truth …" | Yes |
| World or magic rule | An entry of the kind rule | Yes |
| Event | `events`, or `plans` when not written yet | Yes |
| Mystery without an answer | `threads` | Yes |
| Foreshadowing | `plans` as foreshadowing | Yes |
| Decision or creative intention | `decisions` | Yes |
| Idea, hypothesis, alternative | `decisions` or `plans`, marked "only an idea" | Yes |
| What a character believes | `learns` on that person | Extended |
| Rumour | `facts` on whom it is about | Extended |

A reason that readers don't know yet goes to the secrets and not to the open profile. Otherwise the co-writer could give
it away in an early chapter. Once the author says that readers know, it goes to the profile.

### C4. Classification and source

`Origin` already links a record to where it came from. It gains optional fields:

```ts
interface Origin {
  import: string; proposal: string; doc: string; section: string; quote?: string   // as today
  talk?: string            // the conversation
  message?: string         // the author's message
  at?: number              // when it was saved
  as?: 'canon' | 'explanation' | 'correction' | 'idea' | 'hypothesis' | 'belief' | 'rumour' | 'mystery' | 'decision'
  was?: Fields             // what the record said before, when this replaced it
}
```

| Asked for | How it is kept |
|---|---|
| Confirmed canon | The record itself, `as: 'canon'` |
| Author explanation | The record itself, `as: 'explanation'` |
| Proposed idea, hypothesis | Status `proposed`, `as` tells them apart. AIs are told "only an idea so far" |
| Character belief | `learns`, with `wrong` when the author says it isn't true, or the new `belief` when that is left open |
| Rumour | A fact with the new `rumour` mark. AIs are told "only a rumour" |
| Mystery, unrevealed truth | A thread, or a secret with `reveal` |
| Superseded | The old wording in `was`, shown on the record under "Earlier". It is never sent as true |
| Source conversation and message | `talk`, `message`, `quote` |
| Related people | `who` on plans and events, `relationships` |
| When it becomes true | `chapter` on plans and events, `since` on relationships, and in words elsewhere |
| When characters learn it | `knows.from` on secrets, `chapter` on `learns` |
| When readers learn it | `reveal` |
| Confirmed by the author | Always, for anything saved. Nothing else gets in |

These chapter numbers already follow their chapter when it moves (`renumber.ts`).

### C5. Asking

The first view is short. The points are there as soon as the answer is finished.

```text
+--------------------------------------------------------------+
|  I noticed some important story information                  |
|                                                              |
|   - Why Aeloria really protects Hen                          |
|   - The bond that was transferred at the birth               |
|   - Separating the two would be fatal                        |
|                                                              |
|  Would you like me to save this to your Story Bible?         |
|                                                              |
|  [ Save Information ]   [ Ignore ]        Review changes  v  |
+--------------------------------------------------------------+
```

"Review changes" opens the details, using the import's card:

```text
|  Aeloria, What she wants                          Changed    |
|    Now:   Protective of Hen, wants to keep her close.        |
|    New:   …                                                  |
|    You said: "…"                            [ ] leave this out|
|                                                              |
|  New secret                                       Added      |
|    …                                                         |
|    Who knows this?       [Aeloria] [Hen] [Nobody yet]        |
|    Do readers know?      [Not yet] [Yes] [From chapter …]    |
|                                                              |
|  ! This doesn't fit your notes                               |
|    Notes: …        You said: …                               |
|    [Use the new one] [Keep the old one] [Keep both] [Write it]|
```

Rules:

- **One card for each answer**, whatever the number of facts.
- **Save** works at once. If the comparison is still running, the card says "Saving" and finishes by itself. If a conflict
  or an open question turns up, only that is shown and it waits for an answer. The rest is saved.
- **Who knows** and **do readers know** may be skipped. Then readers count as not knowing, and Character Talk
  asks later, as it does today.
- **After saving**, the card shows what was added and changed, word for word, with links to the records and Undo.
- **Ignore** folds the card to one line: "Not saved. Save after all". Nothing in the story changes.
- **An ignored point isn't offered again** in that conversation. It is dropped by comparing words, and the AI is told that the
  author didn't want it. New details about the same subject count as new.
- **When noticing worked but comparing failed**, the card says so and offers "Try again". Nothing is saved half.

### C6. When the author asks for it to be saved

"Save this to my Story Bible" or "Update Aeloria's details with this" is a yes. The changes are made at once and shown,
with Undo. Conflicts are still asked about, because replacing a fact needs its own yes.

Whether it was a request is decided **in code from the author's words** and not by the model. If code can't tell, for
instance in another language, the card asks. The mistake can only be one question too many.

**This changes the chat of today.** "Add Lena" or "rename Jay" still happens at once. "Jay's full name is John Hale"
is information and not a request, so it is asked about from now on.

### C7. The Talk page

It gets the same card. Its four-button cards stay readable in old conversations, but new answers don't make them any more.
"Keep as an idea" and "Rule it out" move into the review of each point.

---

## D. How the other features use it

What is saved sits in the normal records, so most features read it without new work. Four gaps need closing:

| Feature | Today | Change |
|---|---|---|
| Story Chat, Talk | Secrets are found by search, and may be missed | Secrets about people named in the question are always sent, after the most relevant ones when there are many |
| Character Talk | Uses `knows`, `learns`, `wants`, relationships | Understands `belief` and `rumour`. Never sees anything before it is saved. Doesn't show what someone can't know yet |
| Editing | Gets secrets as "never reveal this" | None |
| Check of a passage | Gets the notes | None |
| Whole-book continuity check | Doesn't get the notes | Gets confirmed rules, relationships, events and secrets. Can report "goes against your Story Bible" with one passage and one note |
| Whole-book review, twists | Gets plans and secrets | Also gets rules and relationships |
| Story Bible, Plan, Plot pages | Show "From [document]" | Also show "From your conversation on 27 December", which opens it, and "Earlier" for replaced wording |
| Timeline | Shows events | None |

---

## E. Database

**No migration.** `story_talks.messages` is `jsonb` and holds `Message.found`. `stories.story` is `json` and holds the new
optional fields. `story_memory` keeps its kinds. Row level security stays as it is.

- `utils/restore.ts` must learn the new fields, or they would be dropped when a story is loaded.
- To keep conversations small, a card that is settled keeps its points, its answer and what changed, and drops the rest.
- Saving twice, for instance on two devices, changes nothing: record ids come from the message and the point, as in the import.
- Existing stories and conversations open unchanged.

---

## F. Implementation plan

Each step ends with passing tests and can be released by itself. Tests are written first.

**Step 1. Never save without a yes.**
`memory/edits.ts`, `components/write/asks.ts`, `memory/converse.ts`, `_EDITS` in `writer_prompts.py`.
A new `asksToChange(question)` decides whether changes happen at once or wait. The test that fixes the old behaviour is changed on purpose.

**Step 2. Types and sources.**
`utils/types.ts`, `utils/restore.ts`, `components/story/origins.tsx`, `memory/chunks.ts`.
`Message.found`, the longer `Origin`, `Learned.belief`, `Fact.rumour`, and how each is worded for the AIs.

**Step 3. From a message to proposals.**
New `web/src/told/`: `find.ts` (reads the line, checks the quote, drops what was answered) and `run.ts` (takes apart, compares, saves, undoes).
Small changes in `bible/facts.ts`, `bible/adopt.ts` and `bible/compare.ts`, so that a source can be a conversation, and beliefs and rumours have a home.
`llm`: task `told` in `schemas/writer.py` and `writer_prompts.py`. It is recorded in usage like every other task.

**Step 4. The card.**
New `components/story/found.tsx`, shared parts taken out of `components/bible/card.tsx`, `conversation.tsx` ("Remember this"), `components/write/history.ts` (so the AI knows what became of it).
It loads only when there is something to show, so pages open as fast as before.

**Step 5. The Talk page moves over.** `_PLAN`, `memory/notes.ts`.

**Step 6. The other features.** `memory/gather.ts`, `check/conflicts.ts`, `_CONFLICTS`, `review/gather.ts`, `living/known.ts`.
The continuity check is the largest part, because a finding needs two passages today.

**Step 7. Proof with a real AI, and documentation.** `web/src/evals`, `docs/story-memory.md`.

### Tests without an AI

| Requirement | Test |
|---|---|
| Never saves by itself | After an answer with a `told` line, the project is the same object as before |
| Ignore | Project unchanged, conversation intact, the same point isn't offered again, a new detail is |
| Save | Existing record is improved with its id kept, no second entry, source points to the message |
| One question | Five facts give one card |
| Conflict | Isn't saved until answered. Each of the four answers gives the right text. The old wording is in `was` |
| Explicit request | Saved at once, shown, can be undone. A conflict still asks |
| The model claims a request that wasn't made | The card asks |
| Question, what-if, roleplay | Nothing becomes canon. A what-if can only become an idea |
| Invented detail | A fact without a quote from the author is dropped |
| Unclear pronoun | A question, and nothing saved for that point |
| Knowledge | With `knows` from chapter 5, Character Talk has it in 5 and not in 4. Not with "nobody yet" |
| Before saving | No other feature's request contains it |
| Next conversation | A new conversation's request contains the saved explanation |
| Interrupted | Closed tab, failed request, double click and two devices never save half or twice |
| Old data | Stories and conversations from before load unchanged |

### Tests with a real AI

These cost money, so the author is asked before they run.

- About 40 messages, half with revelations and half without. Counted: missed, wrongly noticed, wrong kind, invented details.
- Save an explanation, start a new conversation and ask "Why was Aeloria so protective of Hen?"
- The existing old-against-new questions, to show that longer instructions don't make answers worse.

A wrong save matters more than a missed one, so wrong canon must be zero. Missed points have "Remember this".

---

## G. Risks and limits

- **Small models on the writer's own computer** may forget the line or write a broken one. Then nothing is offered, and
  "Remember this" still works.
- **Cost.** Two more requests when something is found, none otherwise. The prompt grows by a few lines.
- **Ignored information stays in the conversation.** The Talk page can still find it there, marked as "nothing in it is settled",
  as it does today. Ignoring keeps it out of the bible and doesn't delete what was said.
- **Being asked too often.** Trivial details aren't offered, and the tests count wrong offers.

## H. To confirm: how the example is read

The example can be read in two ways, and the difference is the plot itself:

- **Reading 1:** Hen is Aeloria's daughter. Hen's bond was transferred to Aeloria, and separating the two kills Hen.
- **Reading 2:** Hen isn't the daughter. The bond with Hen passed to Aeloria's *daughter* when the daughter was born, and separating
  Hen from the daughter kills the daughter. So Aeloria protects Hen for her daughter's sake, and not for herself.

The later requirements describe reading 1. The original wording ("not for herself", "she only cared for her daughter")
fits reading 2 well. HalfWriter must not guess here. It would save the parts that are clear and ask one question: "Who did the bond pass to,
and who dies if they are separated?" This message will be a test for exactly that.
