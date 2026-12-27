# Story Intelligence and Character Talk: audit, architecture and roadmap

> **Built, with one change by the author:** talks with characters are never saved, and a character remembers nothing of an earlier talk. Follow-up questions work while a talk is open. Item 7 and section C4 were dropped for that reason, and `story_talks` has no `about` column.

Date: 2026-12-27. Status: **waiting for the author's approval. Nothing here has been built.**

## Summary

Character Talk gets knowledge wrong for a reason in its data and not in its prompt. The app stores *when readers learn something* and uses it as *when the character learns it*. It also has no record of who was present in a scene, when a scene happens in the story, or that someone has died.

The proposal is one shared record of the story, called the **ledger** here. It says what happened, what is true, who knows it, how and since when, and where the page says so. One plain function, `mindAt`, works out what a person knows at a moment. It decides **before** any AI is called, so a character never receives what they don't know. Talk, story chat, editing, checks and the story bible all read the same ledger.

It needs no new kind of database, queue or server. It adds one table and one column to the Postgres database that is already there, and it reuses the search, memory, chat, review and import code the app has.

The first phase fixes the confirmed errors in today's Character Talk, before the ledger exists.

---

## A. Audit of what exists

How it was checked: by reading the code, running both test suites (web: 716 pass; llm: 423 pass), running a throwaway test that put Aeloria through the real `mindOf`, and counting records in the live database. The throwaway test is deleted. No story text was read and no AI was called, so nothing below judges the quality of AI answers.

### A1. What happens today when the author asks a character something

1. `web/src/app/(desk)/projects/[id]/meet/page.tsx`: the author picks a person and, if they like, chapters. The default is every written chapter.
2. `askThem` in `web/src/living/run.ts` calls `mindOf` in `web/src/living/known.ts`.
3. `mindOf` builds one text from the person's notes (summary, past, wants, speech, traits, relationships, knows, learns, plans they are in on, what other notes say about them). It removes sentences that share enough words with a "dark" list. Then it adds passages of the manuscript that name the person, from chapters up to the chosen one, latest first, until 60,000 letters are full (6,000 for an AI on the writer's own computer).
4. `compose` sends it to `POST /api/writer/stream` as task `meet`.
5. `llm/src/app/services/writer_prompts.py` puts `_MEET` and that text in one system prompt. The gateway calls the writer's own AI and streams the answer.
6. `letsSlip` compares words of the answer with the dark list and may show a warning.
7. The conversation stays in memory (`web/src/store/livingSlice.ts`) and is lost when the tab closes or reloads.

### A2. Why characters get their knowledge wrong

Each of these was confirmed. "Probe" means the real function was run with the Aeloria story.

| # | Defect | Where | How confirmed |
|---|---|---|---|
| 1 | A secret, or anything with a reveal chapter, is treated as unknown to **every** character not listed as knowing it. Matching sentences are deleted even from the person's own past. Aeloria loses Araivel because *readers* learn it in chapter 9. | `known.ts:10` `darkTo` | Probe |
| 2 | A person's own past is never found when it is only told in a later chapter, because pages are cut off by chapter number. | `known.ts:112` | Probe |
| 3 | A true answer about her own origin ("I was born under the white cliffs") is flagged as a slip. | `known.ts:121` `letsSlip` | Probe |
| 4 | A person's own relationships have no time limit. "Marries, since Chapter 9" is given to her in chapter 4. | `known.ts:96` | Probe |
| 5 | Being *named* in a passage counts as being *there*. A scene where others talk about her, and nobody tells her, is given to her as lived. | `known.ts:112`, `chunk.who` | Probe |
| 6 | Death isn't known. With the default setting she receives the page of her own death and the pages after it. | `known.ts:112` | Probe |
| 7 | Feelings and growth are left out: `mood`, `now`, `tracks`, past `arc` steps, timeline events, and what other books in the series say. | `known.ts:75` | Probe for `arc`, reading for the rest |
| 8 | The author's intentions are dark to everyone, always, including the person they are about. | `known.ts:22` | Reading |
| 9 | Passages aren't chosen by the question. In a long novel the early, formative scenes drop out first. | `known.ts:111` | Reading |
| 10 | There is no way to say that someone believes something false, suspects, half knows, has forgotten, or is hiding something. | `types.ts:89` | Reading |
| 11 | Pages told from someone else's point of view are given in full, including that person's private thoughts. Only the prompt asks the AI to ignore them. | `known.ts:111`, `_MEET` | Reading |
| 12 | Chapter numbers are stored as positions. Moving a chapter doesn't update `learns`, `arc`, `reveal`, `knows.from` or events, so what people know silently shifts. | `librarySlice.ts:258` `chapterMoved` | Reading |

**The live data shows defect 1 matters.** One of the four stories has 16 plans that are secret or have a reveal chapter, and 12 of them don't say who knows. Unless the author ruled a plan out, each of those 12 is hidden today from every character, including those it is about.

**The live data also shows a gap no fix to `known.ts` can close.** Across all four stories there are 0 facts, 1 timeline event and 0 records of anyone learning something. The fields exist and are nearly empty. Good knowledge needs something that fills them.

### A3. Feature by feature

| Feature | What works | What is missing or weak |
|---|---|---|
| Character Talk | Streams, stops, chapter choice, slip warning, prompt that keeps the person in character | Everything in A2; not saved; no titles, edit, regenerate, continue or evidence; only reachable from a person's page and missing from the command palette |
| Story chat (`/talk`) | Saved and synced, search by words and meaning, budgets, stop, continue, regenerate, edits to notes with undo, pages read shown | Knows notes and passages, but can't answer "what does she know in chapter 4?" reliably |
| Story memory | Indexes only what changed, stable ids, works offline, optional cloud search | Records who is *named*, not who is present; no story time |
| Noticing (`living/notice.ts`) | Reads new pages, quotes its evidence, author approves, remembers refusals | Records the chapter that *tells* something as the chapter where it is *learned*; only fills existing note fields |
| Story bible and import | Import with approval, origins, resumes | Free text for past, knows and so on, without source or time |
| Timeline | Shows events in order | Needs a year and season, so stories without dates have no timeline (`StoryEvent`); no order such as "before chapter 1" |
| Checks | Contradictions with verified quotes | No check for knowledge that a character can't have |
| Whole-book review | Reads in steps, keeps facts and open questions | Those facts stay inside the review and aren't shared |
| Plot, clues | Threads with planted, touched and paid places | Filled by hand or by noticing; no whole-book view of clues |
| Editing | Five modes, protected passages, second reading, separate report, a "Clean" view | No finished text to take away as one piece; no knowledge of who knows what |
| Summaries | Kept up to date with consent, waits for a pause, one tab at a time | A good pattern to reuse |

### A4. Limits the design must respect

- **The writer's own AI keys do all AI work.** The server keeps no story and holds no job. Reading in the background can only run while a tab is open, and it spends the writer's money, so it needs consent.
- **The app works signed out and offline.** Whatever decides what a character knows must run in the browser.
- **The whole story is saved as one document.** The largest live story is about 263 KB. Old versions were just moved to their own table to keep saving quick, so AI findings must not be added to that document.
- **Models on the writer's own computer hold very little.** Choosing well matters more than sending much.

---

## B. Architecture

### B1. Approaches considered

| | What it is | For | Against |
|---|---|---|---|
| 1. Fix `known.ts` only | Repair the filters and the prompt | Small, quick | The information isn't there: no presence, order, beliefs or sources. Tests 8, 10, 11, 15 and 19 can't pass |
| **2. Ledger inside what exists (recommended)** | Dated, sourced records; one plain function decides who knows what; the existing Postgres, browser storage and search | Solves the cause, works offline, one source for every feature | Must be filled by an AI reading, which costs tokens once |
| 3. Graph database with a job server | Separate service extracts and answers | Strong for very complex queries | Needs the server to hold stories and keys, breaks offline use, adds cost and operations. A novel has thousands of records, which a browser handles |

Approach 2 is recommended, with the useful part of approach 1 as its first phase.

### B2. Where things live

```
Manuscript + author's notes            the only truth, in the story document
        |
        | one AI reading per scene, only when the scene has changed
        v
Readings (one per scene, with stamp)   disposable, own table, can be rebuilt
        |
        +---- author's decisions       confirmed, corrected, refused: in the story document
        v
Ledger (built in the browser)          readings + notes + decisions, ordered in story time
        |
        v
mindAt(person, moment)                 plain code, no AI
        |
        +-- Character Talk   +-- Story chat   +-- Editing   +-- Checks   +-- Bible, timeline
```

Two rules keep this simple:

- **A reading can be thrown away.** It belongs to one scene and one stamp of its text. When the scene changes, its reading is replaced and nothing else is.
- **What the author decides is kept.** It is stored with the story, wins over any reading, and is never overwritten by one. If the words it rested on are gone, the author is asked.

### B3. The records

Existing types are extended where one fits. Names are for the plan and can change.

**Time.** Points refer to scene ids and never to chapter numbers, which also cures defect 12.

```ts
/** A place in story time. Not a place in the book. */
type When =
  | { scene: string; edge: 'start' | 'end' }
  | { event: string; edge: 'before' | 'after' }
  | { past: true; order?: number }        // before the story begins
```

By default a scene happens after the one before it in the book. A scene can carry an exception: `time: { before | after | during: scene or event }`. This covers flashbacks, parallel scenes and jumps, with or without dates. `orderOf(story)` combines these into "before", "after", "same time" or "**not known**". Contradictory order is reported to the author and never guessed.

**What happened:** `StoryEvent`, extended.

- Year and season become optional.
- `at`: when it happens in the story.
- `told`: the scenes that tell it, each with a quote and *how*: shown, remembered, told by someone, hinted.
- `present`: who was there, and whether they acted, saw, or only heard. Also "there but unaware" (asleep, an infant).
- `ends`: whose life ends here.

**What is claimed:** `Fact`, extended.

- `about`: everyone it concerns.
- `truth`: true, false, or open. A lie or an unreliable narrator's account is a claim with a speaker and is not a fact.
- `from`, `until`: when it holds. "She trusts Kael" can stop being true.
- `common`: everybody in this world knows it.
- `selfKnown`: whether the person it concerns would know it by living it. Where she grew up: yes. Who her real father is: not without evidence.

**Who knows it:** `Knowing`, new. This is the centre of the design.

```ts
interface Knowing {
  id: string
  who: string
  what: { fact: string } | { event: string } | { plan: string }
  /** How they came by it. A memory of one's own is never mixed up with something heard. */
  how: 'lived' | 'saw' | 'told' | 'read' | 'worked out' | 'always'
  /** Who told them, when someone did. */
  by?: string
  from: When
  stance: 'knows' | 'believes' | 'suspects' | 'doubts' | 'unaware'
  /** The part they have, when it isn't all. */
  part?: string
  /** People they keep it from. An empty list means everyone. */
  hides?: string[]
  /** When it ended, and why. */
  until?: { when: When; why: 'forgot' | 'corrected' | 'doubted' }
  source: Source
}
```

**When readers learn it** isn't stored twice. It is the first scene in book order that tells the event or fact. `Plan.reveal` stays for what isn't written yet. Nothing in `mindAt` may read either of them, and a test enforces that.

**Where it comes from:** on every record.

```ts
interface Source {
  scene?: string
  quote?: string           // checked word for word against the page
  from: 'page' | 'author' | 'import' | 'ai'
  standing: 'confirmed' | 'stated' | 'inferred' | 'refused' | 'replaced' | 'conflict'
  sure?: 'high' | 'middling' | 'low'
}
```

The statuses in the brief map as follows:

| Status asked for | In the ledger |
|---|---|
| Confirmed fact | `standing: confirmed`, by the author, or `stated` with a checked quote |
| Character belief, suspicion | `Knowing.stance` |
| Rumor | A claim with `truth: open` and a speaker |
| Author intention | `Plan` or `Intent`, never a fact |
| AI inference | `standing: inferred` |
| Unresolved mystery | `truth: open`, linked to a thread |
| Contradicted, superseded | `conflict`, `replaced` |

An inference can never become confirmed without the author. A statement becomes `stated` only when its quote is found on the page.

**People over time.** `Entity` gains:

- `nature`: short labelled lines for temperament, values, fears, triggers, conduct under pressure, and what they hide. Each has a source and optional from and until.
- `states`: mood, aim and what weighs on them, at a `When`, with the event that caused it.
- Relationships that are directional and can have several entries over time: what one feels towards the other (trust, affection, respect, resentment, fear, power, in words and not scores), shared history and open conflicts. A's view of B is separate from B's view of A.

Existing free-text fields stay as they are and are read through adapters. Nobody has to migrate a bible by hand.

### B4. Who knows what: the rules of `mindAt`

`mindAt(ledger, person, when, overrides)` returns what they know, believe, suspect, feel and hide, each with its source. It starts from nothing and adds. Today's code starts from everything and removes.

In order:

1. **Author's overrides**, for this conversation only.
2. **An explicit `Knowing`** that applies at that moment, whatever its stance.
3. **Events they were present at**, at or before the moment: known as lived, unless there but unaware.
4. **Facts about themselves with `selfKnown`** that hold at that moment: known, *whichever chapter tells them*.
5. **Common knowledge** of the world.
6. **Everything else is left out.** This includes facts about themselves that they may not know. Those are put to the author as a question: "Does Aeloria know who her father is? Chapter 9 doesn't say."

Then:

- Nothing after the moment is included, whatever the rule, unless an override says so.
- After an event that ends someone's life, they have no mind. The latest moment to talk to them is just before it.
- If the order is not known, the item is left out and marked as a question. Wrong silence is easier to repair than a wrong revelation.
- A false belief is given **as what they believe**, without the truth. The truth goes only into the check that runs after the answer.
- A fact another person knows is never included for that reason alone.

**The manuscript's own words.** A page told from someone else's point of view contains thoughts the character never heard. So:

- Scenes told from *their* point of view: passages can be sent as written.
- Scenes they were in, told by someone else: the events and facts are sent, with their own spoken lines and what was said to them.
- Scenes they weren't in: nothing, unless a `Knowing` says how they heard of it.

The existing word filter `without` stays as a second net over passages, for lines such as "she didn't know it was the last time". It is no longer applied to what the ledger says they know.

### B5. Filling the ledger

One new AI task, `read`, reads **one scene at a time**. It returns events, presence, claims, who learns what and how, changes in feeling or relationship, the point of view and the place in story time. It also returns the scene summary, so chapter summaries no longer need their own reading.

- Input: the scene, a short list of known names and aliases, the summary of the story so far, and the few existing records that look related.
- Every record must carry a quote. `excerptOf` checks it, as checks do today. Records without a real quote are dropped or kept as `inferred`.
- Names become ids by the existing alias matching. An identity the story hides is kept as "may be the same as" until the page or the author confirms it.
- Duplicates are found with the existing search. Only unclear pairs go to the AI, as the import's `match` job does.
- A later scene that reveals an earlier event adds a `told` entry to that event. It doesn't move the event or anyone's knowledge.
- An account given by a character is stored as their claim. Two accounts that disagree are both kept and marked `conflict`.

`notice` and the fact-gathering part of the whole-book review move onto this reading step by step, so a scene is read once and not three times.

**When it runs.** As summaries do today: after the author has agreed, when writing pauses, in one tab, only scenes whose stamp has changed. It continues where it stopped after a closed tab, a lost connection or an AI at its limit. The consent question says how many words will be read. A "Read now" button covers those who don't want it to run by itself.

**Without consent, or before it is finished**, everything still works from the author's notes and fixed rules. Talk says plainly which chapters it hasn't read.

### B6. When the manuscript changes

| Change | Result |
|---|---|
| A scene is edited | Its reading is out of date at once and isn't used for facts whose quote is gone. It is read again at the next pause |
| A scene or chapter is moved | No AI call. Order is worked out again, because records point to scenes |
| A scene is deleted | Its reading goes. Facts also told elsewhere stay |
| The author's note no longer matches a page | The author is asked. Neither side is changed silently |
| A name or alias changes | Existing name matching runs again, without AI |

### B7. Story bible, both ways

- **Pages to bible:** new findings appear as suggestions in the existing updates list, with quote and source. They are grouped, so a chapter gives one card and not fifteen. Only what is new, uncertain or in conflict asks for attention. Plainly stated, unconflicted findings are usable without a click, are marked "from the page", and never overwrite an author's note.
- **Bible to everything:** an edit to a note changes the ledger at once, because the ledger is built from the notes.
- **Conversations to bible:** only when the author chooses to, through the existing note card.

### B8. Choosing what to send

Every feature uses the same three steps:

1. **Allow:** `mindAt` for a character; everything for the author's own chat; what readers know so far for checks on reveals.
2. **Rank:** the existing word and meaning search, over allowed records only. Search therefore can't leak.
3. **Fit:** the existing budgets in `context_budget.py`, which gains a `meet` entry.

For Talk, some things are always included: who they are, where and when they are, how they feel, how they speak, and what they know of the people named in the question.

### B9. Database, providers, caching

One migration:

- New table `story_readings`: `user_id, story_id, scene_id, stamp, body jsonb, model, read_at`, one row per scene, with the same own-rows policies as the other tables. Signed-out writers have the same data in the browser.

`story_memory` gains nothing. Ledger records are searched in the browser with the existing search. A novel has a few thousand of them.

AI providers are untouched: the gateway, key choice, fallback and limits stay as they are. `read` and `meet` are added as tasks. The prompt for `meet` is split into fixed instructions, the person, and what this question needs, in that order, so providers that reuse a repeated beginning can do so.

---

## C. Character Talk

### C1. What makes the person

| Part | Comes from | Changes over the story |
|---|---|---|
| Personality | `nature`, traits, confirmed or quoted | Yes, by from and until |
| Memories | Events with `how: lived` or `saw` | Up to the moment |
| Things heard | `how: told`, `read`, `worked out`, with who told them | Up to the moment |
| Beliefs, also wrong ones | `stance` | Until corrected |
| Relationships | Directional entries at that moment | Yes |
| Feelings | Latest `state` before the moment and its cause | Yes |
| Voice | Real lines they have spoken by then, found with `linesOf`; lines to the person being discussed come first | Yes |
| What they hide | `hides` | Yes |
| This conversation | Its messages while it is open, and nothing of earlier ones | Kept apart from the story |

The prompt tells the AI how to use these: a memory is told as a memory and hearsay as hearsay; they may refuse, evade, argue, or be wrong; they don't make up facts about the story. When something isn't there, they answer as a person who doesn't know, and don't fill the gap. If the author asks about a gap that a person would surely remember, such as a mother's name, the character may be vague, and the app offers the author the gap as a question.

### C2. The three modes

All three use the same function. They differ in who chooses the moment.

| Mode | Moment | Notes |
|---|---|---|
| **Author Knowledge** (default) | The latest written moment at which they are alive and present | The whole manuscript and bible are used to establish *their own* past, wherever it is told. Not omniscient |
| **At a point in the story** | The author picks a chapter, scene, or before or after an event | The same knowledge of their past. It is not what readers know at that point |
| **Custom** | Either | The author lets them know one thing, or keeps one thing from them, for this conversation. Never changes the story |

"At the end of chapter 7" means the end of that chapter's present-day line. If the whole chapter is a flashback, the author is offered both: Aeloria now, or Aeloria then.

### C3. The Aeloria scenarios

Aeloria is from Araivel, which readers learn in chapter 9. She dies in chapter 6.

| Scenario | What the ledger holds | Result |
|---|---|---|
| **A. Hidden identity** | Fact "from Araivel", told in ch 9, `selfKnown` | In ch 4 she knows. Whether she admits it depends on `hides` |
| **B. Future death** | Event in ch 6 with `ends: Aeloria` | In ch 4 it is after the moment, so it isn't sent. She can't be met after it |
| **C. Another's secret** | Fact about someone else, no `Knowing` for her | Not sent. She has no idea |
| **D. Discovers it in ch 3, readers in ch 8** | `Knowing` from ch 3, `how: saw`; told in ch 8 | Knows from ch 3 on, not before |
| **E. Learns it in ch 10** | `Knowing` from ch 10 (for a person who lives that long) | Unaware in ch 9, knows in ch 10 |
| **F. Flashback in ch 7** | Event in the past, she was present, told in ch 7 | In ch 4 she remembers it. The flashback brings nothing from the future |
| **G. Wrong belief** | `Knowing` with `stance: believes`, claim false, `until` when corrected | She holds to it, and argues for it, until then |
| **H. Never finds out** | No `Knowing`, or `unaware` | She never knows, in any mode, unless the author allows it in Custom |

These run as tests of plain code without an AI, so they give the same result every time.

### C4. Conversations that don't last

- A talk is never saved, and nobody in the story remembers it. It ends when the author leaves it, picks someone else or picks another moment.
- While it is open, follow-up questions work, an answer can be stopped or asked for again, and every answer can be copied.
- Nothing from a talk is put in the ledger, the notes or the story search.

### C5. After the answer

The answer is checked in code against what the person doesn't know. It no longer checks against what readers don't know, which removes the false alarms. A hit shows "She may have said something she can't know", what it was, and "Ask again". A second AI check is possible but off by default, because it would double the cost of every answer.

No check can promise that an AI never invents something. The design guarantees that the app never *gives* it what the person can't know, and it reports what it can detect.

---

## D. Interface

### D1. Character Talk

```
+--------------------------------------------------------------+
| (A) Aeloria            Before the fire, Chapter 4      [...]  |
|     Healer of Dunmere  Author Knowledge v                     |
+--------------------------------------------------------------+
|                                                              |
|                                   Where did you grow up?     |
|                                                              |
|  You ask that as if it were a small thing.                   |
|  By the sea. Leave it there.                                 |
|                                                              |
|  Why she said this   Ask again   Copy   Keep in my story     |
|                                                              |
+--------------------------------------------------------------+
|  Who taught you to heal?      What do you want from Kael?    |
|  [ Ask Aeloria something...                             ^ ]  |
+--------------------------------------------------------------+
```

- The line at the top always says **who** and **when**. Clicking it changes the moment or the mode. The mode is never explained with technical words.
- "Why she said this" opens on demand: "She grew up in Araivel. Told in Chapter 9. She keeps it from everyone." Each line links to the page and can be corrected there: *She doesn't know this*, *That's wrong*.
- Things the AI worked out are marked "Not confirmed by you".
- Portraits: people have no picture today. The existing avatar with initials is used. Uploaded portraits are a later, separate step.
- A way in from the sidebar and the command palette, and from a person's page as now.
- Reused: `Conversation`, `Composer`, `ChapterPick`, suggested questions, `NoteCard`, toasts with undo.

### D2. The rest

- **Person's page:** a "What she knows" section: *lived*, *was told*, *believes wrongly*, *doesn't know*, with a slider through the chapters. This is where knowledge is corrected.
- **Timeline:** works without dates. A switch between "as it happened" and "as it is told".
- **Questions for you:** one short list of what the story leaves open for the app ("Was Kael in the room?"), most useful first. It never interrupts writing.
- **Editing:** the finished text first, as one piece, with *Copy*, *Save as a version* and *Use this version*. Feedback is separate from it. The current change-by-change view stays as a second tab for those who want it. Nothing replaces the page until the author says so.
- Everything opens at once and fills in as it is ready. The ledger code loads only on the pages that use it, so the first load stays the same size.

---

## E. Roadmap by feature

Complexity is relative: S, M, L.

| # | Feature | Today | Wanted | Approach and files | Data | Needs | Size | Main risk | Done when |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Correct Talk errors | Wrong, see A2 | No reader reveal used as ignorance; no future bonds; no life after death | `living/known.ts`, `living/run.ts`, `meet/page.tsx`, `_MEET` | None | - | M | Shows a secret to someone it was rightly kept from | Defects 1, 3, 4, 6, 7 and 8 have passing tests; the plan's own people are asked about when unclear |
| 2 | Chapters that move | Numbers go wrong | Notes follow their chapter | `store/librarySlice.ts`, new pure helper | None | - | S | Missing a field | Moving, archiving and restoring a chapter keeps every note on its chapter, with undo |
| 3 | Ledger types and story time | None | Section B3 | New `web/src/ledger/`, `utils/types.ts`, `utils/restore.ts` | Fields in the story document | 2 | M | Old stories fail to load | Old stories open unchanged; order handles flashbacks, parallel scenes and unknowns |
| 4 | `mindAt` | None | Section B4 | `ledger/mind.ts` | None | 3 | M | Rules too strict, person knows too little | Scenarios A to H and the 18 plain-code tests in section H pass |
| 5 | Scene reading | Three separate readings | One, shared | `ledger/read.ts` and `keep.ts` after `memory/summaries.ts`; `writer_prompts.py`, `routes/writer.py` | `story_readings` | 3 | L | Quality differs between AIs; cost | Quotes checked; continues after a break; only changed scenes are read again |
| 6 | Character Talk on the ledger | `mindOf` | Section C | `living/*`, `meet/page.tsx`, `writer_prompts.py`, `context_budget.py` | - | 4, better with 5 | L | Answers become stiff with too many rules | All modes work; evidence matches what was sent |
| 7 | Saved conversations with characters | Dropped | The author doesn't want talks kept or remembered | - | - | - | - | - | - |
| 8 | Personality, feelings, relationships over time | Free text, unused in Talk | Section B3 | `components/story/entry.tsx`, `ledger/*` | Fields in the story document | 4, 5 | M | Too many fields for the author | Same question before and after a turning point draws on different states |
| 9 | Bible sync | Suggestions into fixed fields | Section B7 | `living/notice.ts`, `components/story/updates.tsx`, `bible/*` | - | 5 | M | Too many suggestions | One card per chapter; no author note overwritten |
| 10 | Story chat | Notes and passages | Also answers who knows what and when, disagrees with reasons, shows sources | `memory/gather.ts`, `ask.ts` | - | 4, 5 | M | Longer prompts | Answers to a fixed set of questions cite the right scene |
| 11 | Editing | Change by change | Whole improved version, separate feedback, respects knowledge and voice | `edit/*`, `components/edit/*` | - | 4 for knowledge | M | Long texts cut short | Complete text in every mode except Developmental, which gives feedback only; page untouched until chosen |
| 12 | Continuity | Contradictions | Also impossible knowledge, wrong order, acting after death, being in two places | `check/*` | - | 4, 5 | M | False alarms | Plain-code checks first; each finding shows both places |
| 13 | Plot, mystery, foreshadowing | Threads by hand | Clues planted, repeated, paid or forgotten; can the reader solve it by now | `threads` page, `ledger/*` | Links on threads | 5 | M | Subjective | Every clue opens its page |
| 14 | Character and pacing analysis | Part of review | Arcs, absence, shifts in voice; pace by scene | `review/*`, `voice` page | - | 5, 8 | M | Vague advice | Numbers come from code, advice names a scene |
| 15 | Timeline without dates | Needs year and season | Section D2 | `timeline` page | - | 3 | M | Confusing display | A story with no dates and one flashback shows correctly both ways |

---

## F. Phases

Each phase can be released on its own and leaves the app working. Each gets its own detailed plan before work starts.

1. **Stop the errors** (1, 2). Character Talk stops deleting a person's own past from their notes, and stops leaking future relationships and their death. Three things need the ledger and stay until phases 3 and 4: a past told only on later pages (defect 2), presence (5) and other people's thoughts (11). The page says so.
2. **Foundation** (3, 4). Types, story time, `mindAt`, and the tests. Little to see, and everything after it depends on it.
3. **Reading** (5, 9). The ledger fills itself, with consent, and the bible stays in step.
4. **Character Talk, complete** (6, 8). Modes, evidence, feelings and relationships.
5. **The rest of the desk** (10, 11, 15). Chat, editing, timeline.
6. **Analysis** (12, 13, 14).

Undoing a phase: `mindAt` replaces `mindOf` behind one function, so phase 4 can fall back to phase 1. Readings can be deleted without losing anything the author wrote.

---

## G. Speed and cost

The manuscript is never sent whole for a question. It is read once, scene by scene, and the results are reused.

| Work | AI calls | Rough size |
|---|---|---|
| First reading of a 100,000-word novel | One per scene, about 100 | About 135,000 tokens of story, plus about 1,000 to 1,500 per scene for instructions and names; about 60,000 to 100,000 tokens of answers |
| A scene was edited | 1 | About 3,000 to 4,000 in, up to 1,000 out |
| A chapter was moved, a note edited, a mode or moment changed | 0 | Runs in the browser |
| One question to a character | 1 | Aim: 5,000 to 8,000 in. The live average today is about 5,200 in and 65 out, over 23 calls |
| Whole-book checks | Fewer than now | Uses the ledger, opens pages only where needed |

The sizes for reading are estimates and must be measured on a real chapter before the consent text is written. Money depends on the writer's own AI, so the app shows words and tokens and not a price.

- Speed: `mindAt` and ranking should take under 50 ms for a 100,000-word novel on an ordinary laptop. A test with an artificial novel measures this. The ledger is built once and updated by scene.
- The first words of an answer depend on the AI. The app adds no waiting of its own.
- A long first reading can use a cheaper AI than Talk does, if the writer has one connected.
- AIs on the writer's own computer read shorter pieces and fewer kinds of record. Results will be weaker, and the app says so.

---

## H. Tests

**Plain code, on every change.** The 20 required tests, as fixtures of a small Aeloria novel:

| Tests | Checked by |
|---|---|
| 1 to 10, 13 to 15, 17 to 19 | `mindAt` and story time: what is, and isn't, in the result |
| 11, 12 (unreliable narrator, aliases) | Handling of recorded claims and names |
| 16 (conversations are not canon) | Ledger and story memory are identical before and after a conversation |
| 20 (revised manuscript) | Editing a scene makes its records out of date, and no others |

That is 18 tests of `mindAt` and claims, plus 16 and 20, which test the store. Additional guards:

- Changing only `reveal`, or only the chapter that tells something, never changes what `mindAt` returns for any person. This is the core rule as a test.
- What is sent to the AI is searched for every fact the person doesn't know. Expected: none.
- Old stories load and save unchanged.
- Interrupted readings continue without reading a scene twice.

**With a real AI, by hand and not on every change**, because it costs money and varies: a small written novel with known answers. It measures how many events, who was present and who learned what are found correctly, how often Talk gives away or invents something, whether answers stay in character, tokens and time. Each prompt change is compared with the last result. Extraction needs a passing mark before phase 3 is switched on for writers. The mark is set after the first measurement, not guessed now.

---

## Rules from the brief, and what keeps them

| Rule | Kept by |
|---|---|
| Not omniscient; no future or death (4, 8) | `mindAt` starts from nothing and stops at the moment |
| Author, character and reader apart (5, 6) | Three separate things; `mindAt` can't read reveals, enforced by a test |
| Own memories and hearsay apart (7) | `Knowing.how` |
| Doesn't forget their own past (9) | `selfKnown` and presence, whichever chapter tells it |
| Roleplay doesn't change the story (10) | Conversations never enter the ledger |
| Manuscript never changed by itself (11, 13) | Edits give a separate version; the author chooses |
| Assumptions aren't facts (12) | `standing`, checked quotes |
| One system, reuse, not too complex (3, 14, 16) | One ledger, one table, one column, no new service |
| Existing features stay (15) | Adapters for old notes; the current editing view stays |
| Accuracy first (17) | Unknown is left out and asked |

## Not part of this

- A server that reads stories while the writer is away. It would need to hold their keys and text.
- A graph database, a separate vector database or a job queue.
- Voice, generated portraits, several characters in one conversation. The ledger allows the last one later.
- The unused starter in `llm` (`rag/` and `/api/chat`).

## Risks

1. **The reading is only as good as the writer's AI.** Lessened by checked quotes, plain rules, questions to the author and the measured mark.
2. **`selfKnown` can be judged wrongly.** This is the most delicate judgement. When in doubt it is asked, and one click corrects it.
3. **Too many questions and suggestions.** Grouped, ranked, never blocking.
4. **A decision may lose its record when a scene is rewritten.** Decisions are kept with their own words and quote and matched again; if that fails, the author is asked.
5. **Phase 1 is a repair.** Until phases 2 to 4 are done, a character can still be given a scene they were only talked about in.

## Choices made here, to check

1. In Author Knowledge mode the character speaks from their latest living moment, and not from outside time.
2. Clearly stated findings with a checked quote are used at once, without approval, and marked as from the page. Guesses are marked as guesses.
3. If it isn't known whether someone knows a thing about themselves, Talk leaves it out and asks the author.
4. Reading by AI needs the author's consent once per story.
5. The whole improved text becomes the main result of editing; the change-by-change view stays as a second tab.

## Found along the way, not part of this work

- Supabase's security check warns that `public.rls_auto_enable()` can be called by anyone, signed in or not, and runs with its owner's rights. It also warns that protection against leaked passwords is off. Both deserve a look of their own.
