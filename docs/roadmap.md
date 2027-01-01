# HalfWriter roadmap: a partner, a consultant and an editor

Written 27 December 2026, from the code at `cabbdfa`. The assessment describes the app as it was then.

**Built since:** all phases. Old versions are in `story_versions`, and each is sent once. From Phase 0, the version before each AI change, formatting that survives, and clear refusals
when a text or the author's rules don't fit; one saved, honest chat (Phase 1); Phases 2 to 4. All of Phase 6: suggested updates to the notes, what each person learns by chapter, and talking to a character.
A talk with a character isn't saved unless the author presses "Let them remember it" for that talk. With the author's consent an AI reads each scene once and notes who was there and who learned what, so
being there and being spoken of are kept apart. Without that reading they can't be. See `docs/story-memory.md`.
There is no separate pass over the joins between
parts: each part of a line or deep edit is given the end of the part before it, as edited. No live AI has been tried
on any of it yet.

**Phase 5:** the Check section has tabs for contradictions, an editor's opinion,
repetition and pacing. Repetition and pacing are counted without an AI. The opinion reads only the scenes that changed,
and leaves out anything whose quote isn't in the story. A thread can say where a clue is planted, comes up again and is
paid off. The opinion has only been tried with made-up answers, never with a live AI.

**Built on 1 January 2027,** after an audit of the whole product: deleted stories wait 30 days, locked backups
(`llm/README.md`), a search that understands related words and looks a second time, why a fact was replaced, what an event
came from, fears, values and limits for people, a second look at whether a character gave away what they can't know,
checking only what changed, what rests on a scene, security headers, and tests in a real browser. None of it has been
measured with a live AI.

**The aim:** authors write their own stories. The AI helps them think, critiques honestly and edits carefully. It never
takes over, and never changes the story without the author seeing it.

## The short answer

HalfWriter has a good memory of the story, but it can't yet do the two jobs that matter most here.

- **Discussing the story:** partly. The chat can look things up, but it often judges a chapter it has only partly read.
- **Professional editing:** not yet. Rewriting works for short, plain passages. It loses formatting, can't accept
  changes one by one, and explains nothing.
- **Strict story preservation:** not enforced. The prompts ask for it, and one check looks for new names and leaked
  secrets. Nothing checks for a changed event, date, relationship or line of dialogue.

The foundations worth keeping are the search, the token budgets, the model fallback, the secrets system and the story
bible import. The import already does what long edits need: it works in parts, saves after each, resumes, and changes
nothing until the author approves.

## What was tested

These were run with throwaway scripts against the real functions. No AI was called, so nothing here says how well a
given model writes or edits.

### 1. The chat judges chapters it hasn't fully read

Twelve chapters of 3,000 to 4,500 words of made-up text, chapter 8 open, no summaries, searching by meaning off:

| Question | One scene of 3,000 words | Three scenes of 1,500 words |
| --- | --- | --- |
| What do you think about this chapter? | Read 15 of 50 paragraphs | 15 of 25 in the open scene, 28 of 50 in the others |
| Is the pacing appropriate? | 15 of 50 | 15 of 25, and none of the others |
| How is the story progressing? | 15 of 50, no other chapter | 15 of 25, no other chapter |

The cause is in [gather.ts](../web/src/memory/gather.ts). The chat gets the last 900 words of the open scene, and the
search leaves that scene out because it is "already there". So the start of a long scene is never sent, and the answer
doesn't say so. Broad questions name nothing to search for, so they find nothing.

Chapter summaries would help, but they are only made when the author presses a button on the Memory page. The Talk page
is worse placed for this: it sends none of the open page.

Selecting the whole text and choosing "Ask" does send all of it. That is the only reliable way today.

### 2. Accepting an edit destroys formatting

A passage was "edited" into exactly the same words and accepted:

| Before | After |
| --- | --- |
| *never*, **back** | Plain text |
| "Line one", line break, "line two" | "Line oneline two" |
| Scene divider | Gone |
| Letter in a quote block | Ordinary paragraph |

The passage is flattened before it is sent, and put back as plain paragraphs by `commit` in
[pencil.ts](../web/src/components/write/pencil.ts).

### 3. The original isn't kept when an edit is accepted

`settleText` in [scene-editor.tsx](../web/src/components/write/scene-editor.tsx) saves a version *after* the change, not
before it. Undo works until the author leaves the scene. After that, anything typed since the last saved version and
then replaced by the AI can't be recovered.

### 4. Length limits

| Model | Longest passage tried that fits | What happens beyond it |
| --- | --- | --- |
| Claude Opus 5.6, GPT-5 | 10,000 words | Over 60,000 letters the request is refused, with a message about AI settings |
| Models with a 32,000 window | 5,000 words | The answer has no room to finish, so the edit is thrown away |
| Local AI at the default 4,096 | 800 words | At 2,500 words, the **author's rules and secrets are silently dropped** and the answer can't fit |

The last case is a real fault: [context_budget.py](../llm/src/app/services/context_budget.py) says those are never
dropped. "Fits" only means the numbers work. One pass over 10,000 words isn't careful editing on any model.

### 5. The comparison code is too heavy for chapters

[diff.ts](../web/src/utils/diff.ts) took 0.3 s and 50 MB for 2,500 words, and 1.7 s and 200 MB for 5,000. It would
freeze the page. Comparing paragraph by paragraph avoids this.

## Can it do this today?

**Yes** = works. **Partly** = there is something to build on. **No** = missing.

### Discussion partner

| Need | Today | Gap |
| --- | --- | --- |
| Specific questions about the story | Yes | |
| Opinion on a scene or chapter | Partly | Doesn't read all of it, or say so |
| Opinion on the whole story | Partly | Depends on summaries the author must ask for |
| Honest criticism | Partly | No prompt asks for it. Chat is held to one to four short paragraphs |
| Tell facts from ideas and rejected ideas | Partly | Plans and decisions carry a status and are labelled. People's entries and ideas in side chat don't |
| Know what is deliberately unclear | No | "I meant that" exists only for the Check page |
| Never turn a suggestion into canon | Partly | Talk asks first. Side chat changes notes at once, with undo |
| Remember earlier discussions | Partly | Talk is saved. Side chat is lost on refresh, and only ten exchanges are sent |

### Manuscript editor

| Need | Today | Gap |
| --- | --- | --- |
| Proofread | Partly | "Fix grammar" exists. Nothing checks that only grammar changed |
| Copy edit, line edit | Partly | "Improve" is one vague instruction for both |
| Developmental feedback | No | |
| Deep edit | No | |
| Edit a whole chapter | No | A selection can't leave one scene |
| See original and edit together | Partly | Old text struck through, new text after it. No change-by-change view |
| Accept or reject single changes | No | All or nothing |
| Ask for another version | Yes | Can't say what to do differently |
| Explain a change | No | |
| Editorial report | No | |
| Keep formatting | No | Tested above |
| Undo and history | Partly | The original isn't saved first |
| Flag something unclear | No | The reply may only hold the new passage, so the AI has no way to raise it |

### Story preservation

| Protection | Today |
| --- | --- |
| Instructions not to add events, people or facts | Yes, but "Make longer" and "Describe it more" ask for added detail, which pulls the other way |
| Secrets and later events sent as warnings | Yes |
| New names and leaked secrets noticed afterwards | Yes, by comparing words |
| Numbers, dates, places, relationships, who did what, meaning of dialogue | No |
| Author's approval before anything changes | Yes |

No system can promise that an AI never changes meaning. What can be promised: the original is always kept, every change
is visible, risky changes are marked, and nothing is applied without the author.

## The five systems underneath

The features you listed share five systems. Building those first avoids building the same thing several times.

```text
              1. Story context: what the AI reads, and what it couldn't
                    │                 │                  │
           Discussion          Editing            Review and checks
                │                 │                      │
       5. One conversation   2. Safe text format         │
          store                   │                      │
                             3. Edit sessions            │
                                  │                      │
                             4. Preservation check ◄─ shared findings
                                  │
                          The author decides
```

### 1. Story context (improve what exists)

Keep the search. Change what surrounds it:

- **A subject, always read in full.** Each request names what it is about: passage, scene, chapter or book. If it doesn't
  fit, the work is split. It is never quietly shortened.
- **A picture of the whole book.** One summary for each chapter, kept up to date, with the author's agreement because it
  uses their tokens. Broad questions start from this.
- **Reasons to look, not only words.** "Is the pacing right?" needs the chapter and its neighbours. "Does this ending
  work?" needs setups, open questions and the plan. The kind of question decides what is fetched.
- **A label on everything:** written, canon, the author's intention, an idea, ruled out, or deliberately unclear.
- **An honest account.** The answer shows what was read, and says "I read chapter 8 in full and the rest as summaries".

Rules and secrets that don't fit must stop the request with a clear message, not disappear.

### 2. Safe text format (new)

Flat text can't carry an edit safely. Each paragraph gets a short label, and italics, bold and line breaks get simple
marks. The AI answers with changes to labelled paragraphs:

```text
P14  She was <i>never</i> coming back.

{"p":"P14","to":"She was <i>never</i> coming home.","type":"wording","why":"...","kind":"preference"}
{"p":"P15","flag":"Tom left in P9. Is he back, or is this a slip?"}
```

- Paragraphs that aren't mentioned can't change.
- Dividers, headings and quote blocks are never sent as editable text.
- Broken marks or an unknown label reject that one change, not the whole edit.
- The app works out what changed by comparing texts. It doesn't trust the AI's own account.
- `flag` gives the AI a way to ask instead of guess.

### 3. Edit sessions (new, with a new table)

An edit becomes a saved piece of work, separate from the manuscript, built the way story bible imports are.

| Stored | Why |
| --- | --- |
| The original of every paragraph, with its stamp | To compare, restore, and notice if the page changed meanwhile |
| Mode, instructions, model | To repeat or revise it |
| Each change, its reason, warnings, and the author's answer | To accept or reject one by one, and come back later |
| Progress by part | To carry on after a failure |
| The report | To read apart from the edits |

It belongs in its own table, `story_edits`, with the same access rules as `bible_imports`, and in browser storage when
signed out. It should not go in the story: the whole story is saved as one record on every sync.

**Accepting:** save the original as a version, check that each paragraph still has its stamp, then apply all chosen
changes in one step. A paragraph the author has edited since is marked "changed since", and never overwritten.

### 4. Preservation check (new, building on `guard.ts`)

It runs before the author sees an edit, in three layers:

1. **Code, always.** Names, numbers, dates and places that appeared or vanished; "not" and "never" added or removed;
   lines of dialogue added, lost or given to someone else; more change than the mode allows; secrets.
2. **A second AI reading, for line and deep edits.** It gets both versions and answers one question: does anything
   *happen* differently, or does anyone know, say or mean something else? It can't rewrite.
3. **The author.** Marked changes start unaccepted, and "Accept all" leaves them for a separate look.

### 5. One conversation store (improve what exists)

Move side chat into the saved Talk store. Each suggestion from the AI gets a status: open, accepted or turned down. Only
accepted ones may be sent as fact. Changes to notes that delete, merge or contradict something ask first.

## Editing modes

The modes differ in what they may change, what they read and how they are checked. The prompt is only one part.

| | Proofread | Copy edit | Line edit | Deep edit | Developmental |
| --- | --- | --- | --- | --- | --- |
| **May change** | Spelling, grammar, punctuation | Also word choice and sentence structure | Also rhythm, flow, tone, dialogue wording | Also paragraph breaks and order within a scene | Nothing |
| **May not** | Reword a correct sentence | Merge or move paragraphs | Add facts, change what is said | Add, remove or reorder events | Rewrite |
| **Reads** | Passage, names, style rules | Also nearby text | Also people, voices, secrets, earlier scenes | Also chapter summary, plan, timeline | Whole chapter, book summary, plan, open questions |
| **Code check** | Strict: few words may change | Medium | Loose, all facts checked | Loose, all facts checked | Quotes must exist |
| **Second reading** | No | Only if marked | Yes | Yes | No |
| **Passes** | One | One | One | Language, then prose, then the joins | One for each chapter, then the whole |
| **Result** | Changes | Changes and reasons | Changes, reasons, short report | Changes and full report | Report only |

The current buttons stay as quick actions. "Fix grammar" becomes Proofread, "Improve" becomes Line edit. "Make longer" and
"Describe it more" are generating, not editing, and should be labelled so.

**Deliberate style is not a mistake.** Fragments, dialect and a character's bad grammar are kept. The author can mark a
passage "Leave this alone" and a mystery "Meant to be unclear".

## The report

Every finding is one of three kinds, always shown:

- **Mistake:** wrong by the rules of the language, or it contradicts the story. The rule or passage is named.
- **Craft:** likely to weaken the effect, with the reason.
- **Taste:** another editor might disagree.

A finding quotes the page. As on the Check page today, one whose quote can't be found isn't shown. The report covers what
works, language, weak passages, repetition, dialogue, pacing, tone and continuity. It must be able to say "this is
good, leave it".

## The editing screen

- Side by side on wide screens, in line on small ones, with a "clean" view of the result.
- Changes grouped by paragraph. Accept, reject, or edit the suggestion yourself. Keyboard first: next, accept, reject.
- "Why?" on each change. The reason comes with the edit, so it appears at once.
- Accept all in this paragraph, all of one kind ("all punctuation"), or everything unmarked.
- "Try again" with an instruction, for one paragraph or all: "less formal", "keep the long sentence".
- Finished parts appear while the rest is still being edited, and the author can keep writing.
- An estimated cost before a chapter starts.

## Your ten questions

1. **Already supported?** Specific questions, short plain rewrites with approval, secrets, labelled plans and decisions,
   whole-story contradiction checks, streaming, model fallback, version comparison for scenes.
2. **Needs improving?** What the chat reads, honesty, summaries, chat storage, the check after rewriting, versions, the
   comparison code, and handling of text that is too long.
3. **New?** The safe text format, edit sessions, the preservation check, the report, the editing screen, and a mark for
   deliberate ambiguity.
4. **Separate workflows or prompts?** Both. Discussion, editing, checking an edit and developmental feedback are separate
   workflows. The four modes that change text share one workflow with different limits, context and checks.
5. **Is retrieval enough?** The search is. What it is wrapped in isn't: subjects are cut, broad questions find nothing,
   and missing context is silent. A new database for memory isn't needed.
6. **Can streaming, budgets and fallback carry chapter editing?** With changes. A cut-off answer is thrown away whole
   today, so work must be saved in parts. One model should do a whole session; if it fails, pause and ask before another
   takes over, or the voice may shift mid-chapter. The 30-second timeout can also fail a model that thinks silently, and
   then rests that whole AI for a minute. Edits need a longer one, and signs of life meanwhile. The hosting time limit
   has to be checked too.
7. **Do long chapters need splitting?** Yes. Parts of about 600 to 1,200 words, ending between paragraphs and not inside
   a conversation, smaller for local AIs. Each part gets the same chapter summary, style notes and names, plus the end
   of the part before it as edited. A last pass looks only at the joins, and at repetition across parts.
8. **Formatting?** With the safe text format. Untouched paragraphs are never rewritten, so they can't lose anything.
9. **Storing results and history?** Sessions in `story_edits`. Versions are in `story_versions`. The story only lists them, and moves
   older ones there when it is next saved. The copy in the browser still holds all of them.
10. **Failures?** The manuscript isn't touched until the author accepts. Finished parts are saved, the rest can resume,
    and accepting is one step that either happens fully or not at all.

## Roadmap

Each phase is useful by itself. The order follows what depends on what.

### Phase 0: Never lose the author's words

Needed before any more AI editing.

- Save a version *before* an AI change, as well as after
- Until Phase 2, refuse to edit a selection with formatting that would be lost, and say why
- Stop with a clear message when rules, secrets or the passage don't fit the model
- Warn when browser storage is full
- Restore a "Full copy"
- Reset "words today" each day

### Phase 1: An honest partner who has read the book

- Subjects read in full, with an account of what was read
- Chapter summaries kept up to date, if the author agrees
- Context chosen by the kind of question
- A discussion prompt that takes a position, gives reasons, names weaknesses and says what would change its mind
- Side chat saved, with a status on each suggestion; risky note changes ask first
- "Meant to be unclear" on open questions and passages
- Chat basics: stages while waiting, answers that survive closing the panel, a notice when cut off, copy, edit, ask again

### Phase 2: Safe editing of one scene

Needs Phase 0. Shares the "subject" work with Phase 1.

- Safe text format, and applying changes in one step
- Edit sessions and the `story_edits` table
- Preservation check in code
- Proofread and Copy edit
- Editing screen: compare, accept or reject each, reasons, try again
- `story_versions` table

### Phase 3: Line editing and the report

Needs Phase 2, and the context from Phase 1.

- Line edit, with the second AI reading
- Report with mistakes, craft and taste kept apart
- "Leave this alone" marks

### Phase 4: Whole chapters

Needs Phase 3.

- Splitting, resuming, one model for each session, the pass over the joins
- Deep edit
- Developmental feedback for a chapter, then the book

### Phase 5: Review across the book

Uses the findings from Phase 3 and the context from Phase 1.

- Repetition, counted in code first
- Pacing, dialogue, character voice, plot holes, places that tell instead of show
- Re-check only what changed
- Clues linked to their payoffs

### Phase 6: A living story bible, then its people

- Suggest updates when an edit or new scene changes an established fact
- When each person learns each thing, by chapter. A person's "knows" list has no chapters today
- Talk to a character, limited to what they know at that point

### Alongside, whenever there is room

Word and EPUB download, find and replace, writing goals, account deletion, automatic checks on GitHub, error tracking,
rate limits on the AI server.

## What kind of work is it?

| Possible now, small changes | After improving what exists | New architecture or tables | Postpone |
| --- | --- | --- | --- |
| Version before each AI change | Discussion of scenes, chapters and the book | Safe text format | Co-authors and sharing |
| Honest discussion prompt | Automatic summaries | Edit sessions, `story_edits` | Offline app |
| Reading the whole open scene, when it fits | Saved side chat with statuses | Accept or reject each change | Dictation and reading aloud |
| Cut-off notice, copy, ask again | Stronger check after edits | Second AI reading | Scene board |
| Clear message for text that is too long | Better plot-hole finding | Chapter splitting and resuming | Several characters talking together |
| Selecting text and asking about it | Repetition and pacing | `story_versions` | |
| | Story bible suggestions | Knowledge by chapter | |

## How to know an edit is safe

A better prompt can't be judged by reading a few answers. Before Phase 2 ships, build a set of test passages with traps:
an unreliable narrator, a planted clue that looks like a slip, dialect, a wrong date, a secret, italics for thoughts.

For each mode and each supported AI, measure:

- facts changed without a warning. The goal is none, and one is enough to hold a release
- correct sentences changed by Proofread
- real mistakes missed
- false alarms from the preservation check
- formatting lost. This has to be none, because it is checked by code

An AI that fails a mode shouldn't be offered for it. Small local ones may only be fit for proofreading.

## Decisions for the author

1. **Summaries:** made automatically at the author's cost, or only after asking once per story? *Suggested: ask once.*
2. **Second reading** roughly doubles the cost of an edit. *Suggested: on for line and deep edits, can be turned off.*
3. **If the AI fails mid-chapter:** pause, or carry on with another? *Suggested: pause and ask.*
4. **Finished sessions:** how long to keep them? *Suggested: 30 days. The versions stay.*
