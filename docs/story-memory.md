# Story Memory

HalfWriter remembers a novel so its author never has to explain it again. The memory belongs to the story, not to an
AI model or a conversation: change the AI, close the tab, come back in a month, and it is still there.

Three rules shape it:

1. **The author is the author.** The co-writer edits, suggests and warns. Nothing becomes part of the story until the
   author says so.
2. **Send what matters, not everything.** Each kind of work gets its own depth and its own token budget.
3. **A secret stays a secret.** The co-writer knows what is coming so it can stay consistent, and is told what may not
   be hinted at yet.

## How it fits together

```text
story (browser, synced to public.stories)
  │ cut into pieces               web/src/memory/chunks.ts
  ├─► found here, in the browser  search.ts, gather.ts    works signed out and offline
  └─► kept level in the account   keeper.ts, cloud.ts     public.story_memory, story_links
                                  embed.ts ──► /api/writer/embed   only if the author turns it on
asking for something
  gather.ts   what this work needs, ranked, with a reason for each piece
  │
  ▼
llm           context_budget.py fits it to the model · writer_prompts.py puts it in order · gateway sends it
  │
  ▼
answer        guard.ts checks a rewrite · told/ asks whether to save what the author told
```

The manuscript stays the only source of truth. Everything in `story_memory` is made from it and can be made again, so
there was nothing to convert: an existing story is indexed the first time it is opened after signing in.

## What is remembered

| Kind | From | Can be hidden until a chapter |
| --- | --- | --- |
| Prose | Scenes, in pieces of about 180 words | |
| Chapter summaries | Written by the author, or by their AI once the author agrees | |
| People, places, things, groups, rules | People and World | |
| Facts, relationships, events, open questions | People, World, Timeline, Plot | |
| Plans: events, deaths, twists, hints, outlines | Plan | Yes |
| Secrets, and who in the story knows them from when | Plan | Yes |
| Decisions, confirmed, proposed or ruled out | Plan | |
| Premise, themes, conflicts, direction, ending | Plan | The ending, always |
| Writing style and rules | Style | |
| Conversations | Talk, and the chat beside the page | The chat only looks back at itself. Planning may use all of them |

**Cutting prose.** Paragraphs are never cut. A piece ends at a scene break or where two paragraphs share the fewest
words, and avoids ending inside a conversation.

**Only what changed.** A piece of prose is named after its own words, and every piece carries a stamp of its content.
Saving compares stamps, sends what is new and removes what is gone. If only a title or a chapter number changed, the
embedding is kept. A database trigger clears an embedding whenever its words change, so a stale one can't survive.
Embedding waits until writing has paused for 20 seconds.

## How things are found

`gather.ts` first takes what the work always needs, such as style, rules, who is present and the text around the passage.
Then it looks things up in up to four ways and merges the rankings:

- **By words:** BM25 in the browser, which also tries related words in several languages (`kin.ts`), so "who extinguished
  the lighthouse" finds "put the lamp out". With an account, Postgres full-text search too.
- **By meaning:** pgvector, if the author turned it on and has an AI that can do it.
- **By people:** pieces about the same people, more so when several of them share a scene.
- **By ties:** relationships and other links, one step away.

The merged list is reranked by chapters named in the question ("chapter eight", "chapters two to four"), by the kind of
thing asked about, and by closeness in the story. Weak matches and near repeats are dropped. While editing, prose
from later chapters is never used. Searching by meaning gets 1.5 seconds; after that the answer goes on without it.

For a question about the story there is a second look (`trail` in `gather.ts`): what the first one found names people and
things, and up to eight more scenes that tell about those are added. `web/src/evals/__tests__/recall.test.ts` measures how much
of what the questions on a test book need is really handed over, and fails when that gets worse.

There is no index on embeddings, on purpose. Row level security limits every search to one author and one story, which
is a few thousand rows at most. An exact scan of those is fast and misses nothing.

## Who knows what, and since when

`web/src/ledger` keeps a record of the story that is made from its scenes. Once the author agrees, their AI reads each
scene one time (`read.ts`, `run.ts`) and notes what happens, who was there, who learns what and how, and who feels what.
Every line needs a quote that is really on the page. The notes are kept in `story_readings`, or in the browser without an
account. They can be thrown away and made again, and they never change the story.

- **Story time** (`time.ts`): scenes are put in the order they happen. The author can set a scene's place in time under
  “Who and where”, and that counts before anything an AI read.
- **What someone knows** (`mind.ts`): `mindAt` works out what a person knows at a moment. It uses when *they* learn a
  thing. When *readers* learn it plays no part. If nothing says whether they know something about themselves, the author is asked.
- **The author's word**: corrections are kept in `project.rulings` and are never overwritten by a reading.
- **Where it is used**: talking to characters, “What they know” and feelings on a person's page, the chat (`brief.ts`,
  only for questions, never for lines of the book), the timeline, suggestions for the notes, and Check, “Who knows what”
  (`checks.ts`), which counts and asks no AI.

- **A second look at an answer:** after a talk, the AI is asked whether the answer gave away something the person can't know in
  other words. It costs one short extra request, and is skipped when nothing unknown is near.
- **Remembering a talk** happens only when the author asks for it, for that talk, and can be taken back.

## Secrets and what is still to come

Say John dies in chapter 40, Mara is responsible, and readers must not learn it before chapter 35. On the Plan page
that is one secret: *happens in* 40, *readers find out in* 35, *who knows* Mara.

When the author edits chapter 5, the co-writer is told:

> Chapter 40 (still to come): Mara cut the rope. Readers must not learn this before chapter 35. Knows it by now: Mara.
> Doesn't know it yet: John.

It arrives under "Secrets to keep", with an instruction never to reveal, hint at or bring it forward. Fixing grammar and
shortening are not told at all, because they don't need it. Planning and questions from the author talk about it openly.

No prompt can promise that a model obeys. So `guard.ts` also reads every rewrite before the author accepts it, without an
AI, and warns when it brings in someone the passage didn't have or uses the words of a hidden secret. It compares words,
so a hint in entirely different words can get past it. The original stays on the page until the author accepts.

## Sequels and prequels

A story can be connected to another one it comes after, before, or both (`Project.follows`). HalfWriter asks when a file is
brought in, and names the people both books share. It asks for a new story too, and "Part of a series" in a story's menu
changes it later.

- **People come along when they are mentioned**, and so do places and things. `earlier.ts` looks for their names each
  time writing pauses, without an AI. Each keeps a copy of what the other book says (`Entity.from`), apart from what is
  new here. The copy follows the other book and stays when that book is deleted. The other book is never changed.
- **In a sequel**, what happened before is known. Its chapter summaries and world rules are sent when the work looks
  that far. Its pages are looked up only for talking, planning and checking, by words and by people.
- **In a prequel**, only traits, way of talking and past are sent as known. The rest becomes secrets that are never
  told, so the warnings and the check after a rewrite cover them.
- **Both** is for a book that goes on after another one and also back to before it. The author marks the chapters set
  before it (`Chapter.past`), and the co-writer follows the open chapter. In a marked chapter the other book is still to
  come, and so are this book's unmarked chapters. In the others, all of it is known. Planning isn't tied to a chapter and
  sees everything. A flashback inside a chapter can't be marked.
- **A series** reaches back through every book, and the author can say for each one where the story stands
  (`Follows.rest`). Until they do, the answer for the nearest book counts for all of them. See `web/src/store/series.ts`.

Pages of other books are not searched by meaning, and an answer names the book instead of linking to the page.

## Talking about the book

The chat beside the page and the Talk page share one engine (`web/src/memory/converse.ts`) and one look
(`web/src/components/story/conversation.tsx`). The chat is a saved conversation with the fixed id `chat`, so it is kept
in the browser and in the account like any other. An answer belongs to its conversation, not to a page: closing the
panel or opening another page doesn't stop it.

- **What the question is about is sent in full.** `subjectOf` in `ask.ts` tells whether that is the open scene, a chapter,
  the ending or the whole book. Long scenes go in parts of 1,500 words. A broad question brings a line for every
  chapter: its summary, or how it begins and ends when it has none.
- **Every answer says what was read**, going by what the server really passed on: which chapters in full, which in part and
  which only as a summary (`reading.ts`).
- **The last ten exchanges are sent whole.** Older questions go along in a line each, and older answers are searched.
- **Changes to notes.** Only what the author asks for in so many words ("make Fenn stubborn") happens at once, and it can be
  undone (`asksToChange` in `asks.ts`, which reads the author's words and not the AI's). Deleting, merging, replacing what
  the author wrote, or anything that goes against the story waits for a yes (`risk` in `edits.ts`). A "what if" never
  changes anything.
- **What the author tells** is never saved by itself. See the next section.
- **Taking a message out** leaves its id behind, marked `gone`, so another device doesn't bring it back.
- **An answer that was cut off** keeps what came, says why, and can go on from its last whole sentence.
- **"Meant to be unclear"** on an open question (Plot page) tells the co-writer not to answer it or call it a mistake.

**Chapter summaries.** HalfWriter asks once for each story whether an AI may keep them up to date (`Project.summaries`).
It waits 30 seconds after a chapter was left, or 10 minutes for the open one, and never replaces one the author wrote.

## What the author tells

The author develops the story by talking about it. The co-writer notices what the notes don't have yet, and one card under
the answer asks **Save Information** or **Ignore**. The rule behind it: the AI detects and proposes, the author decides.

| Step | What happens | Where |
| --- | --- | --- |
| Notice | The answer ends with a hidden line that names the points and quotes the author. Without the author's own words it doesn't count | `web/src/told/find.ts`, `_TELLS` |
| Understand | An AI takes the author's words apart: what kind of statement each is, who knows it, when readers learn it. What can be read in two ways becomes a question | `_TOLD`, `toldIn` |
| Compare | The same steps as for a story bible, so an existing record is improved and a contradiction is asked about | `web/src/bible/beside.ts` |
| Decide | The card shows each change next to what the notes say now. Parts can be left out or edited | `web/src/components/story/found.tsx` |
| Save | The same way as a story bible. `origins` keeps the conversation, the message, the day, the kind of statement and what the record said before | `web/src/told/run.ts`, `adopt.ts` |

Things worth knowing when changing it:

- Until the author says yes, everything stays on the message (`Message.found`), and no other part of the app reads it.
- What the author wonders about ("what if") is only ever kept as an idea. The code makes sure of that, not the AI.
- What somebody believes and what is only a rumour are kept apart from facts (`Learned.belief`, `Fact.rumour`).
- "Save this to my Story Bible" counts as the yes. Contradictions and unclear points are still asked about.
- What was ignored isn't offered again in that conversation, unless there is something new about it.
- "Remember this" on a message of the author's does the same when the co-writer noticed nothing.
- Saving twice adds nothing twice, because ids are made from the message. Undo works until the page is reloaded.
- `llm` has to be deployed before `web`, because an older server doesn't know the task `told`.

The Talk page works the same way. Cards from before this ("Yes, that's decided") can still be answered. When two devices
add to the same conversation, both keep their messages.

**Trying it with a real AI.** `web/src/evals/told.ts` holds 40 messages with what a good card says to each, among them questions,
ideas, roleplay and one that can be read in two ways. It costs money, so it never runs by itself. With `llm` running, in `web`:

```powershell
$env:TOLD_KEY = 'your key'; npx jest --testMatch '**/evals/told.paid.ts'
```

`TOLD_AI` picks another AI, `TOLD_ONLY` a few messages by id, and `TOLD_OUT` a file for all that came back.

## Importing a story bible

Every project has "Import story bible" on its Story page, at `/projects/<id>/import`. It takes a Word file, a text or
Markdown file, or pasted text, and nothing in the story changes until the author approves it.

| Step | What happens | Where |
| --- | --- | --- |
| Split | The text is cut into sections by its headings, each with a stamp of its content | `web/src/bible/source.ts` |
| Read | An AI takes each section apart into facts with a kind, a certainty and the exact words they come from. Pages it passes over are read once more, a few at a time | `run.ts`, `facts.ts` |
| Match | Names that may mean the same person or place are paired. Only clear matches are used | `targets.ts` |
| Veil | Facts that give a secret away are moved from open profiles to the secrets | `targets.ts`, `facts.ts` |
| Join | Facts of one kind that make one point become one suggestion. A wording that drops too much is refused | `targets.ts` |
| Compare | Each point is compared with the saved record and the passages that matter for it | `targets.ts`, `compare.ts` |
| Decide | The author approves, edits, leaves out parts or rejects. Contradictions need an answer first | `web/src/components/bible` |
| Save | Records are added or updated in place and keep their ids. Where each came from is kept in `origins` | `adopt.ts` |

Things worth knowing when changing it:

- An idea is never saved as canon. "May", "might" and open questions become decisions that are not settled.
- Approving puts records into the project like any other edit, so Story Memory embeds only those records again.
- Ids are made from the import and the point, so approving twice or after an interruption adds nothing twice.
- Progress is stored after every answer in `public.bible_imports`, or in the browser when signed out. Opening an
  unfinished import offers to carry on from there.
- Pages that are word for word the same as in an earlier import aren't read again, and facts the author decided on
  aren't asked about again. Raise `READING` in `run.ts` when reading changes enough that old results shouldn't be reused.
- Another file type needs one more branch in `textOf` in `source.ts`.

## Spending fewer tokens

- **A budget for each kind of work**, from 900 tokens of story for grammar to 24,000 for a consistency check
  (`BUDGETS` in `context_budget.py`). It is enforced, not only measured.
- **Fitted to each model.** The budget is worked out again for every model tried, so a backup with a smaller window
  gets a smaller request.
- **Short forms before cuts.** What doesn't fit is sent as a summary first and left out last. Rules, style and plot
  warnings are never dropped.
- **Layers.** Nearby scenes come as text, and far chapters as one-line summaries.
- **Nothing twice.** Pieces that repeat each other are dropped, and the passage is sent once.
- **A stable start.** What changes least comes first, so providers that reuse the start of a request can charge less
  for it. Claude is told where to do this.
- **No AI where none is needed.** Searching, ranking, spotting names and the check after a rewrite all run in code.

The Memory page shows this for each answer: tokens read, reused and written, what was sent and why, what was left out
and why, and the cost when the price is known. Signed in, the numbers are also kept in `ai_usage`, also for answers that were stopped or broke off (as estimates), for a file being imported (story `import`) and for search by meaning (story `meaning`). It holds no story text.

Tokens are estimated from the length of the text before a request, separately for each family of models, and corrected
by what the provider really counted. "Not sent" is an estimate, not a bill.

## Privacy and access

- Every table has row level security: a writer reaches only their own rows. Both database functions run with the
  writer's own rights.
- Embedding uses the writer's own key and sends their text to that AI. It is off until they turn it on, and "Keep my
  writing away from online AIs" limits it to Ollama.
- "What your co-writer reads" can turn off any part.
- Deleting a story deletes its memory and conversations. Its usage numbers stay until the account is deleted.

## Where it differs from Ansly

Ansly's token handling was read before this was designed. Kept from it: stable rules first for caching, a budget and
effort for each kind of work, evidence scored before it is sent, embeddings renewed by content hash, and unknown prices
shown as unknown instead of guessed.

| Ansly | HalfWriter |
| --- | --- |
| Budgets are monitored but don't limit | Budgets are enforced |
| Four letters count as one token for every model | Estimated per family of models, and corrected by real counts |
| Doesn't look at the model's window | Fitted again for every model, including backups |
| Keywords with a boost for meaning | Four rankings merged, then reranked for the work |
| A record fits whole or not at all | A short form is tried before leaving it out |
| Near repeats are sent | Near repeats are dropped |
| No view of why something was picked | A reason for every piece, sent or left out |

## Changing it

| To change | Look at |
| --- | --- |
| How deep a kind of work looks | `depths` in `web/src/memory/gather.ts` |
| How many tokens it may use | `BUDGETS` in `llm/src/app/services/context_budget.py` |
| Which AIs can embed | `EMBEDDERS` in `llm/src/app/gateway/embeddings.py` and `web/src/memory/embedders.ts` |
| Windows and prices of models | `llm/src/app/gateway/models.py`, or `MODEL_PRICING_JSON` |
| How much a local AI may read | `LOCAL_CONTEXT_TOKENS`, together with `OLLAMA_CONTEXT_LENGTH` |
| Tables and search | `supabase/migrations/20261226024757_create_story_memory.sql` |

Every embedding is stored with 1,024 numbers and the name of its model. Changing the embedding AI makes the
story's pieces get embedded again in the background; until then, searching by words covers for them.

When none of the writer's keys for that AI can embed, the next connected AI that can takes over and stays the choice.
A short outage doesn't cause a switch, because the new AI has to read every story again.

## Known limits

- Searching by meaning and Postgres full-text need an account. Signed out, everything else works.
- Indexing runs in the browser, so it pauses when the tab closes and picks up where it left off.
- Claude can't embed. A writer who only uses Claude needs a second AI for searching by meaning.
- Only Claude's prices are listed. Others show as unknown until they are added.
- Chapter summaries by AI need the author's yes, because they cost tokens. They are kept up to date only while the story is open.
- An answer stops when the tab closes. What had come by then is kept, and can be continued.
- Changes from the chat can be undone until the page is reloaded.
- The check of the whole story (`web/src/check`) holds pages against the notes too, but it isn't started by a change to the notes.
