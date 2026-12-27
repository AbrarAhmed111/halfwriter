# AI token use, context and cost: audit and plan

Date: 2026-12-27. Status: **partly built.** The author asked for the savings that cost no intelligence. The sections below describe the app as it was before.

## What was built

| Improvement | Built |
| --- | --- |
| 1. Record all use | Stopped and broken-off answers (as marked estimates), file imports, embeddings, cache writes, tries and times. Prices for Haiku 5.5 and two Gemini Flash-Lite models. Not yet: which chapter or conversation, asked or background, thinking tokens |
| 2. Caching in story chat | Marks fixed, earlier messages marked, and everything that depends on the question placed next to it. Old messages leave five exchanges at a time |
| 3. Caching in Character Talk | One stable part for each person and moment. Lines said around the person asked about now come with the question |
| 10. Search places | Lines of up to 40 words have their own places, so they can't push out pages |
| 13. Rereads | Scenes are compared by their words. Older stamps still count, so nothing is read again because of this change |
| 14. Edit context | The instructions for an edit are marked. Context is still sent for each part |

Also fixed: a broad question filled the budget and dropped the rules of the world, because they scored lowest. They now score higher than scenes nobody asked about, and chat and plan have 2,000 tokens more room.

Not built, because each could cost quality or needs its own tests: 4 to 9, 11, 12 and 15. Number 16 was left for the author to decide.

### Measured before and after

The old and the new code built the same 24-question conversation and the same 24-question talk for the synthetic books. Claude's caching was simulated with its published prices, with no pause of more than 5 minutes. No AI was called. "Paid" is input in normal-price tokens, on average for each question.

| | Sent before | Sent now | Paid before | Paid now | Change |
| --- | --- | --- | --- | --- | --- |
| Chat, 10 chapters | 11,903 | 12,664 | 11,708 | 7,143 | -39% |
| Chat, 60 chapters | 16,605 | 17,380 | 16,251 | 7,929 | -51% |
| Chat, 100 chapters | 19,164 | 20,041 | 18,663 | 7,422 | -60% |
| Talk, 10 chapters | 10,540 | 10,786 | 10,540 | 8,928 | -15% |
| Talk, 60 chapters | 10,515 | 10,843 | 10,515 | 8,977 | -15% |
| Talk, 100 chapters | 10,436 | 10,673 | 10,436 | 8,941 | -14% |

Every line the old code gave the AI in chat is still sent. In talks 99.7% is, and the rest are the least relevant passages, exchanged for others. Slightly more is sent now, so an AI that reuses nothing costs 2% to 6% more for each question.

The brief this answers was cut off at "C. Optimization opportunities, rank improvements". Sections C to H below continue it in the way the rest of the brief suggests.

## Summary

HalfWriter does **not** send the whole manuscript with every question. Each job already has a token budget, and pages are looked up by words, meaning, people and ties. In a simulated 60-chapter book, a story question sends about 14,000 to 27,000 tokens out of a 211,000-token manuscript. A character talk stays near 10,000 tokens at every book size.

What is left to save is mostly in four places:

1. **Prompt caching on Claude barely works in chat, and not at all in Character Talk.** The part of a chat request that was meant to be reused is never marked for reuse. This is a confirmed defect.
2. **Whole-book work reads the book again and again.** Four separate passes read the same pages. Together they send 5 to 7 times the size of the manuscript. The continuity check starts from nothing every time it runs.
3. **Every job uses the same class of model.** Sorting facts costs the same per token as a deep conversation about the plot.
4. **Much of the spending is not recorded**, so neither the author nor this audit can see all of it.

For one modelled month of work on a 60-chapter book, the realistic estimate is about **30% fewer input tokens**. On Claude, about **60% less is paid for input**, because reused tokens are nearly free there. These are projections from measured request sizes, not results.

The first step should be measurement plus the caching fix. Neither changes what the AI is told, so the risk to quality is very low.

### How to read the numbers

| Label | Meaning |
| --- | --- |
| **Live** | Read from the `ai_usage` table: 498 calls, one writer, 26 and 27 December 2026, all on `gemini-3.5-flash-lite`. |
| **Simulated** | The app's real code built the requests for synthetic books of 10, 30, 60 and 100 chapters, with 2,500 words and 2 scenes per chapter. Tokens are counted at 4 letters each. No AI was called. |
| **Projected** | Worked out from simulated numbers with the assumptions stated. Nothing was built to check them. |

Claude cuts the same text into more tokens. The app starts from 2.5 letters per token for Claude, which makes its counts about 1.6 times those shown here. Percentages stay about the same.

No AI was called for this audit, so **nothing here measures the quality of answers**. Synthetic prose also repeats words more than real prose does, which can change what a search finds.

---

## A. How requests are built today

### A1. The path of a request

1. The browser gathers what a job needs. Editing and chat use `web/src/memory/gather.ts`. Talks use `prepare` in `web/src/living/known.ts`.
2. `compose` in `web/src/utils/writer.ts` sends it to the server. This is the only path for writing features.
3. `llm/src/app/services/context_budget.py` fits the pieces into the job's budget and drops repeats.
4. `prompt_for` in `llm/src/app/services/writer_prompts.py` puts the instructions, story and question together.
5. `llm/src/app/gateway/` sends it to the writer's own AI, tries the next key or model if one fails, and streams the answer.
6. `note` in `web/src/utils/writer.ts` records the usage, but only if the answer finished and a project is known.

Authors use their own keys. The server keeps no story and runs no jobs. Background work needs an open tab and the author's consent. This plan keeps all of that.

### A2. Feature by feature

"Analysis" and "writing" are the two model choices in Settings. By default both are the same class of model.

| Feature | Model choice | What is sent | Budget | Calls | Repeats and waste |
| --- | --- | --- | --- | --- | --- |
| Story discussion (`chat`, "general chat" is the same job) | Analysis | Instructions (about 2,100 tokens including edit and page rules), all chapter summaries, the open scene in full, the list of all notes, decisions, up to 14 looked-up pieces, last 10 exchanges, up to 60 older questions in short form | 24,000 | 1 | Summaries, notes and instructions repeat with every question |
| Planning (`plan`) | Analysis | The same, plus the plan, and up to 22 looked-up pieces | 28,000 | 1 | The same |
| Character Talk (`meet`) | Analysis | Instructions, what this person knows at that moment, scenes they lived, up to 40 turns | 8,000 | 1 | Fills its whole budget even when little is relevant |
| Page check (`check`) | Analysis | The page, all summaries, up to 16 pieces | 24,000 | 1 | Summaries |
| Proofread | Writing | The passage and style | 900 | 1 per 6,000 letters | Small |
| Copy edit | Writing | The passage, names and style | 2,400 | 1 per 6,000 letters | Story part differs for each passage, so little is reused |
| Line and deep edit | Writing, then the check | The passage, its surroundings, people, some pages | 6,000 and 9,000 | 1 per 6,000 letters, plus 1 `verify` each | Context is sent again for each part |
| Developmental edit | Writing | Up to 50,000 letters, summaries, plan | 24,000 | 1 per part | Low |
| Selection tools (polish, rewrite, dialogue and so on) | Writing | The passage and a few pieces | 900 to 7,000 | 1 | Low |
| Story bible import (`bible`, `match`, `veil`, `sift`, `compare`) | Analysis | 9,000-letter parts, then facts in groups | Set by letters | Many small calls | Long instructions repeat. `compare` rules are about 37% of an average request |
| Scene readings (`scene`: who is there, who learns what, relationships, events) | Analysis | One scene and up to 12,000 letters of what is known | Set by letters | 1 per scene | Known facts grow with the book |
| Chapter summaries | Analysis | One chapter | Set by letters | 1 per chapter | None. Skipped when scene readings exist |
| Noticing new facts (`notice`) | Analysis | Up to 40,000 letters of pages and 40,000 of notes | Set by letters | 1 per part | Reads pages the scene reading has already read |
| Continuity check (`conflicts`) | Analysis | The whole story, 200,000 letters a part | Set by letters | 1 per part | **The whole book, every time** |
| Plot, people and mystery review (`review`) | Analysis | Up to 40,000 letters a part, plus facts | Set by letters | 1 per part | The same pages a fourth time |
| Meaning search (embeddings) | The writer's embedding AI | Only pieces that changed | None | 24 pieces a call | Changing the embedding AI does all of them again |

Also found:

- `llm/src/app/api/routes/chat.py` still offers `/api/chat` from the starter kit. Nothing in the web app calls it. If the server has keys of its own, it can spend them.
- The `continuity` model setting is saved but never used to choose a model.

### A3. When the context is full

- **Writer jobs:** required pieces are shortened to their last part. Others are swapped for a short version or dropped, lowest score first.
- **Older chat:** after 10 exchanges, earlier questions become one line each, and old answers are only found by search.
- **Edits, imports and checks:** the text is split into parts. If an edit's answer is cut off, it is thrown away and both halves are asked again, so that part is paid for twice.
- **Local models:** they are given 4,096 tokens by default, so much more is dropped.

### A4. Two findings about quality

These matter because saving tokens is only worthwhile if the right things are sent.

**Small notes can push out pages.** `rank` in `web/src/memory/gather.ts:252` counts *pieces*, not tokens. In the simulated 100-chapter book, one question about two characters used 11 of its 14 places on 14-token relationship notes, most of them about other people. Three pieces of prose were found, and all three were then dropped as repeats. The question reached the AI with **no looked-up prose**, while only about 12,300 of its 24,000 tokens were used. The repeats may come from the synthetic text. The counting problem comes from the code.

**Changing only the formatting costs a new reading.** Scene readings, noticing and review compare the page's HTML, for example `web/src/ledger/read.ts:17`. Making one word italic sends the scene to the AI again. Chapter summaries compare plain text and do not have this problem.

---

## B. Where the tokens go

### B1. Live use

Total: 1,417,554 input, about 246,900 output and 103,239 cached tokens.

| Job | Calls | Input | Share of input | Average input | Average output | Cached |
| --- | --- | --- | --- | --- | --- | --- |
| compare (import) | 248 | 614,123 | 43% | 2,476 | 609 | 0% |
| chat | 27 | 223,771 | 16% | 8,288 | 73 | 8% |
| Character Talk | 37 | 202,582 | 14% | 5,475 | 65 | 43% |
| bible (import) | 86 | 149,305 | 11% | 1,736 | 840 | 0% |
| plan | 9 | 68,982 | 5% | 7,665 | 99 | 0% |
| sift (import) | 50 | 50,575 | 4% | 1,012 | 319 | 0% |
| veil (import) | 26 | 39,643 | 3% | 1,525 | 39 | 0% |
| deep edit | 5 | 35,517 | 3% | 7,103 | 228 | 0% |
| lines | 3 | 19,568 | 1% | 6,523 | 44 | 0% |
| match (import) | 7 | 13,488 | 1% | 1,927 | 22 | 0% |

Story bible imports took **61% of the input and 97% of the output**. This is two days of early testing by one person, so it does not show normal use. There are no live records at all for scene readings, summaries, noticing, continuity, review, proofreading, copy, line or developmental edits.

### B2. Simulated requests

| Request | 10 chapters | 30 | 60 | 100 |
| --- | --- | --- | --- | --- |
| Whole manuscript, for comparison | 35,150 | 105,383 | 211,044 | 350,926 |
| Chat: about a character | 9,920 | 12,173 | 13,984 | 15,718 |
| Chat: about a fact | 10,644 | 12,672 | 15,260 | 18,704 |
| Chat: about a chapter | 10,631 | 12,705 | 15,145 | 18,703 |
| Chat: broad question | 20,912 | 24,037 | 27,455 | 27,434 |
| Character Talk | about 10,100 | about 10,100 | about 10,100 | about 10,100 |
| Proofread one chapter | 8,096 | 8,116 | 8,255 | 8,210 |
| Copy edit one chapter | 17,129 | 18,600 | 19,034 | 19,003 |
| Line edit one chapter, without its second check | 22,345 | 25,957 | 27,609 | 29,088 |
| Developmental edit of one chapter | 10,894 | 13,039 | 16,151 | 19,047 |

Chat and talk are measured after 8 earlier exchanges.

One chat question about a character in a 60-chapter book is made of:

| Part | Tokens | Changes between questions? |
| --- | --- | --- |
| All chapter summaries | 4,307 | No |
| Instructions | about 2,100 | No |
| Looked-up prose | 1,974 | Yes |
| The open scene | 1,739 | Only when the author moves or writes |
| Earlier messages | 1,303 | Grows |
| World rules | 748 | Rarely |
| List of notes | 565 | Rarely |
| People in the question | 458 | Yes |
| Overview and decisions | 344 | Partly |

### B3. Whole-book work

| Pass over the whole book | 10 chapters | 30 | 60 | 100 |
| --- | --- | --- | --- | --- |
| Scene readings | 62,469 | 229,012 | 497,163 | 866,274 |
| Noticing new facts | 40,768 | 127,957 | 270,816 | 472,852 |
| Continuity check | 35,198 | 109,199 | 222,524 | 374,056 |
| Review | 47,335 | 166,371 | 378,055 | 719,501 |
| **Together** | **185,770** | **632,539** | **1,368,558** | **2,432,683** |
| Compared with the manuscript | 5.3 times | 6.0 times | 6.5 times | 6.9 times |

After the first time, scene readings, noticing and review only read scenes that changed. The continuity check does not.

### B4. Caching

Providers charge much less for the start of a request if it is exactly the same as in a recent request.

| Provider | How it works | Price of reused input |
| --- | --- | --- |
| Claude Opus 5.6, Sonnet 5.6 | The request must mark it. At least 512 tokens, kept for 5 minutes and renewed with each use | 5% of normal. Storing it costs 125% once |
| Claude Haiku 5.5 | The same | 10% of normal |
| OpenAI | Automatic for a long enough identical start. 1,024 tokens for newer models | Depends on the model |
| Gemini 3.5 Flash-Lite | Automatic. Google's pages found did not state the minimum for this model | $0.03 instead of $0.30 per million |

Four things prevent reuse today:

1. **Defect.** `_claude_system` in `llm/src/app/gateway/adapters.py:69` removes empty sections *before* it marks every section but the last. Chat adds an empty last section (`writer_prompts.py:729`) so that the one before it is marked. It is removed first, so that section is never marked. At 60 chapters, chat marks 1,738 of about 10,160 tokens of instructions and story, and plan marks 7,089 of about 10,150. The existing test covers only a rewrite, so it did not catch this.
2. **Character Talk and all import and background jobs mark nothing**, because they send one single section.
3. **Text that changes sits before text that does not.** In a 60-chapter chat, moving from a question about a chapter to a broad question kept only 1,017 of 27,460 tokens the same. In talks only about 730 of 10,100 tokens stayed the same. One cause is that sample lines in `known.ts:253` change order with the question.
4. **Earlier messages are never marked**, and after 10 exchanges the oldest one drops off with every question, which changes the start of the history each time.

The gateway keeps the benefit while the same key and model answer. If it falls back to another provider, or to a key of another account, the first request there pays in full. That is correct behaviour and should stay.

### B5. What is not recorded

| Not recorded | Effect |
| --- | --- |
| Attempts that failed or broke off, and answers the author stopped | Paid tokens are missing |
| Reading a file on import (`web/src/utils/reading.ts:51` sends an empty project) | A whole-book read is missing |
| Embedding tokens | Returned by the server, never saved |
| Work done while signed out | Only the last 20 runs are kept, in memory |
| Thinking tokens and cache writes | Costs cannot be explained |
| Which conversation, chapter or scene, and whether the author asked or it ran in the background | Costs cannot be traced to a cause |
| Time taken, number of attempts, cut-off answers | Speed and waste cannot be seen |
| Prices for every model except Claude Opus 5.6 and Sonnet 5.6 | All 498 live calls have no cost |

The "saved" figure compares each request with sending the whole story. Nobody would do that, so it is flattering and should not be used to judge this work.

---

## C. Improvements, ranked

Savings are projections. "Paid" means the cost of input after reuse on Claude. "Risk" is the risk of worse answers.

| # | Improvement | Saves | Risk | Work |
| --- | --- | --- | --- | --- |
| 1 | Record all use, with its cause (section F) | Nothing by itself. Everything else depends on it | None | Medium |
| 2 | Fix the marking defect, mark history, and put what never changes first | 45% to 60% of paid chat input on Claude. Fewer raw tokens: none | Very low | Small to medium |
| 3 | Do the same for Character Talk, with a fixed part for each person and moment | Together with 6, about 55% of paid talk input on Claude | Low | Medium |
| 4 | Continuity check reads what changed and what it touches, with the ledger | 70% to 95% of each repeated check | Medium. Needs a full check as a choice | Large |
| 5 | Offer a cheaper model for sorting and extracting | Price, not tokens. Haiku 5.5 costs 1/40 of Opus 5.6 per token | Medium. Must be tested job by job | Small |
| 6 | A lowest relevance for talks, so the budget is a limit and not a target | About 25% of raw talk input | Low to medium | Small |
| 7 | One reading of each scene for the ledger, summary and new facts | About half of the first whole-book work, together with 4 and 8 | Medium | Large |
| 8 | Send a scene reading only what is known about who and what is in the scene | Up to 10% of scene readings at 100 chapters. More as the book grows | Low | Small |
| 9 | Summaries in layers, for long books | 6% to 28% of raw chat input, more in longer books | Medium | Medium |
| 10 | Count looked-up pieces by tokens and kind, not by number | None. It makes answers better | Improves quality | Small |
| 11 | Send the open scene in full only when the question may concern it | About 6% of raw chat input | Low to medium | Small |
| 12 | Import: larger groups for `compare`, mark the instructions | About 20% to 35% of paid import input | Low to medium | Medium |
| 13 | Compare plain text to decide if a scene changed | All readings caused by formatting | Very low | Very small |
| 14 | Send edit context once for each chapter and reuse it | About 20% of paid line-edit input | Low | Medium |
| 15 | Keep the good half of a cut-off edit | Rare, but a full request each time | Low | Medium |
| 16 | Remove `/api/chat` | Closes an unused way to spend the server's keys | None | Very small |

**A trade-off to note.** On Claude, text that never changes costs 5% when reused. Sending all 4,307 tokens of summaries then costs as much as 215 new ones. Choosing different summaries for each question would send *fewer* tokens and cost *more*. So the order matters: first make the start of the request stable, then make it smaller, and never swap its contents for each question. Models without reuse, and local models with little room, gain more from the smaller request.

### Things not to do

- Don't drop rules about honesty, secrets or the author's standing instructions to save a few hundred tokens. Once reused, they cost almost nothing.
- Don't replace pages with summaries when a question is about wording, tone, a clue or a contradiction.
- Don't set one fixed number of search results for every question.
- Don't run background work on the server to get cheaper bulk prices. The app promises that the server keeps no story.

---

## D. The proposed architecture

Most of it exists. The aim is one shared understanding of the story that is updated in small steps and read by every feature.

### D1. Layers

| Layer | Holds | Exists? | Used for |
| --- | --- | --- | --- |
| 0. Manuscript | The author's words | Yes | The final authority. Quotes, wording, tone, clues |
| 1. Scene readings (the ledger) | Who is there, when, what happens, who learns what, feelings, a summary | Yes | Knowledge, timeline, continuity |
| 2. Chapter summaries | Built from scene readings, without a second AI call | Yes | Story questions |
| 3. Part summaries | One for about 8 to 10 chapters, built from chapter summaries | **New** | Long books and broad questions |
| 4. Book overview | What the book is about, threads, open questions | Partly | Every story question |
| 5. Structured notes | People, places, rules, relationships, decisions, secrets | Yes | Exact facts |
| 6. Search index | Words, and meaning if turned on | Yes | Finding pages |

**What belongs where.** Anything with a yes-or-no or "since when" answer belongs in the database: who knows a secret, who is dead, who was present. Search by meaning is for finding pages when the words differ. It must never decide what is true or what a character may know. The manuscript is needed for anything about how something is written.

### D2. Choosing context

1. **Work out what is asked**, with plain code first, as `aimOf` does now: a person, a fact, a chapter, wording, or the whole book.
2. **Always include the stable part:** instructions, overview, summaries, standing decisions, list of notes.
3. **Look up the rest by kind.** Give each kind its own share of tokens: pages, facts, relationships and plans. Relationship notes must be about someone in the question.
4. **Stop at a lowest relevance**, not at a fixed number. A hard question gets more and a simple one gets less.
5. **Always include at least one original passage** for a question about events, if any passes the lowest relevance.
6. **Say what was not read.** If the budget left something out, the answer should be able to say so.

### D3. Order of a request

From what changes least to what changes most:

1. Instructions for the job. *Mark.*
2. Stable story: overview, summaries, rules, note list, decisions, all in a fixed order. *Mark.*
3. The open scene. *Mark.*
4. Earlier messages. *Mark the last one.*
5. What was looked up, and the question.

Claude allows four marks, which is exactly enough. Trim old messages in blocks, for example ten at once, so the start changes once in a while and not on every question.

### D4. Updating in small steps

| When this changes | Do again | Leave alone |
| --- | --- | --- |
| Formatting only | Nothing | Everything |
| Words in a scene | That scene's reading, its search pieces, the joined chapter summary | Other scenes |
| A scene's facts or summary, after its new reading | The part summary, checks on facts it touches | Other parts |
| Order of scenes or story time | "Who knows what, when" by plain code, checks on moved facts | All readings |
| A note about a person | Checks on that person | The manuscript index |
| A name | The words in saved readings and the index, by plain code | AI readings |
| A scene is deleted | Remove its facts, check what relied on them | Other readings |
| The instructions for a job | Results of that job, only when the author agrees, because it costs money | Other jobs |
| The embedding AI | All search pieces, with a warning first | Readings and summaries |

Each saved result should carry a stamp of the plain text it came from, the version of its instructions and the model. A result is out of date only if one of those that matters has changed. Two open tabs already share one lock.

### D5. Continuity check

1. Plain code compares ledger facts first: someone present after death, knowing something too early, in two places at once.
2. The AI receives facts from the scenes that changed, earlier facts about the same people and things, and the **original passages** behind possible conflicts.
3. A **full read stays available** and is offered before finishing a book. Some contradictions are in wording that no reading wrote down, and only a full read finds those.

### D6. Conversation memory

| Kind | Where it lives | Can it change the story? |
| --- | --- | --- |
| What is true in the story | Manuscript, notes, ledger | It is the story |
| What a character remembers | Worked out by `mindAt` for one person and moment | No |
| Talks between author and character | The open talk only. By the author's earlier decision they are never saved | No |
| "What if" ideas | The conversation, labelled as an idea | No |
| Instructions from the author | Decisions and preferences | Only how the AI works |

Long story chats should keep the last exchanges whole, older questions as short lines and old answers by search, as today. A summary of the chat can come later, if measurement shows a need. It must keep decisions and rejected ideas word for word.

### D7. Caching

| What | Kept where | Out of date when |
| --- | --- | --- |
| Reused start of a request | The provider, for minutes | Any letter of it changes. Not controlled by us |
| Gathered context | The browser's memory, per version of the project | The project changes |
| Readings and summaries | The author's account or browser | Section D4 |
| Meaning of search pieces | Postgres | The piece or embedding AI changes |

Answers should **not** be cached. The same question deserves a new answer, and an old one could be wrong after an edit. Only exact repeats caused by a double click should be stopped.

### D8. Choosing models

| Work | Suggested default | Why |
| --- | --- | --- |
| Story questions, planning, Character Talk, line, deep and developmental edits | The author's main model | Judgement and voice |
| Continuity and review | The author's main model | Missing a problem is expensive |
| `verify` | The main model until tested | It protects the author's text |
| `match`, `veil`, `sift`, chapter summary | A cheaper model, if tests agree | Narrow tasks with a clear answer |
| `scene`, `bible`, `compare` | Test first, then decide | Every other feature relies on them |

This would be a setting named something like "Model for background reading". It should use the author's main model until they agree to change it. Prices per million tokens on 27 December 2026:

| Model | Input | Reused | Output |
| --- | --- | --- | --- |
| Claude Opus 5.6 | $4.00 | $0.20 | $20.00 |
| Claude Sonnet 5.6 | $2.00 | $0.10 | $10.00 |
| Claude Haiku 5.5, up to 100,000 tokens a request | $0.10 | $0.01 | $0.50 |

Example: the four passes over a 100-chapter book send about 2.43 million simulated tokens, or about 3.9 million on Claude. Input alone would cost about $15.60 on Opus 5.6, $7.80 on Sonnet 5.6 and $0.39 on Haiku 5.5. Output costs extra and has not been measured.

Fallback should stay. Three additions: no more than a set number of attempts for background work, record each failed attempt, and don't send background work to a more expensive backup without asking.

---

## E. Character Talk

The most important rule does not change: **plain code decides what a character knows before any AI is called.** Saving tokens must never move that decision into a prompt.

| Rule | Protected by |
| --- | --- |
| In chapter 4 Aeloria knows she is from Araivel, though readers learn it in chapter 9 | The ledger keeps "known by her since" apart from "shown to readers in" |
| In chapter 4 she does not know she dies in chapter 6 | `mindAt` leaves out everything after the moment |
| She does not know other people's secrets | Only facts with her as someone who knows them are included |
| With Author Knowledge on she is still not all-knowing | It changes what the author sees, not what she knows |

Proposed parts of a talk request:

| Part | About | Reused? |
| --- | --- | --- |
| How to be a character | 526 tokens | Yes |
| Who she is at this moment: voice, past, wants, relationships, main beliefs, and lines she has said in a **fixed order** | 1,500 to 2,000 | Yes, for the same person and moment |
| Earlier messages | Grows | Yes |
| Memories this question brings up: facts and passages above a lowest relevance | 1,500 to 5,000 | No |
| The question | Small | No |

- The reusable part must be made by the same `mindAt` filter and belong to one person *and* one moment. Changing the moment builds a new one, so nothing from chapter 9 can remain in a talk at chapter 4.
- The lowest relevance must not remove what shapes her: childhood, losses and closest ties stay in the fixed part whatever the question is.
- If she knows nothing relevant, a short request is right. Today the space is filled with loosely related pages, which may invite the AI to use them.
- Sending less also lowers the chance of a secret slipping in by mistake.

---

## F. Measuring

Add to each record, without any story text:

| Group | Fields |
| --- | --- |
| Identity | Request, conversation, chapter, scene, job, part of a larger run |
| Cause | Asked by the author, or background |
| Result | Finished, stopped, failed or cut off, attempt number, whether it fell back |
| Tokens | Input, reused, stored for reuse, output, thinking where the provider reports it |
| Context | Tokens for instructions, stable story, scene, history, looked up. Pieces offered, sent and dropped |
| Time | Until the first word, and in total |
| Version | Of the instructions and the context rules |
| Price | From a dated price list, empty when unknown. Never a guess |

Record failed attempts, stopped answers, file import and embeddings too. When a provider reports no usage for a broken answer, save an estimate **marked as an estimate**.

Show the author: cost by feature this month, background separate from asked, and a cost estimate before each whole-book job. Replace "saved" with the reused share and the change against an earlier version of the context rules.

**Quality checks before any change to context or model.** Keep a fixed set of questions with known answers on the Aeloria test story and one longer book. It should cover early knowledge, later deaths, other people's secrets, small clues, contradictions, wording, and broad plot questions. Compare old and new on the same questions. Any leaked secret or future event stops the change. Running it uses a real key and costs money, so it needs the author's approval.

---

## G. Projections for 10 to 100 chapters

Five designs:

- **A.** Today.
- **B.** Better choice of context: improvements 6, 10, 11.
- **C.** B with layered summaries and shared structured knowledge: 4, 7, 8, 9.
- **D.** Today's context with better caching and updating in small steps: 2, 3, 4, 13, 14.
- **E.** Everything.

"Paid" is what the input costs on Opus or Sonnet 5.6, written as a number of normal-price tokens.

### Story discussion, input for each question

Mix assumed: 30% character, 30% fact, 25% chapter, 15% broad.

| Chapters | A sent | B sent | C and E sent | A paid | D paid | E paid | E against A, sent / paid |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 11,964 | 11,224 | 11,224 | 11,490 | 6,164 | 6,038 | -6% / -47% |
| 30 | 14,235 | 13,404 | 12,460 | 13,471 | 6,550 | 6,248 | -12% / -54% |
| 60 | 16,678 | 15,720 | 13,312 | 15,861 | 6,965 | 6,393 | -20% / -60% |
| 100 | 19,117 | 18,023 | 13,768 | 17,943 | 7,380 | 6,471 | -28% / -64% |

Assumptions: half of narrow questions don't need the open scene in full. Half of the note list can go. Broad questions keep every chapter summary. Others keep eight, plus part summaries. The stable part is reused 9 times in 10 while a sitting lasts. After a pause of over 5 minutes, the next question pays in full.

### Character Talk, input for each question, any book size

| | A | B, C | E |
| --- | --- | --- | --- |
| Sent | about 10,100 | about 7,400 | about 7,400 |
| Paid | about 10,100 | about 7,400 | about 4,500 |

Assumes the character part needs about 5,200 tokens on average instead of about 7,900.

### Line edit of one chapter, without the second check

| Chapters | A sent | C and E sent | A paid | D paid | E paid | E against A, sent / paid |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 22,345 | 18,218 | 20,177 | 15,887 | 13,374 | -18% / -34% |
| 30 | 25,957 | 20,927 | 22,624 | 17,528 | 14,605 | -19% / -35% |
| 60 | 27,609 | 22,166 | 24,588 | 18,881 | 15,620 | -20% / -36% |
| 100 | 29,088 | 23,275 | 24,798 | 19,296 | 15,931 | -20% / -36% |

Assumes a quarter of the surrounding context can go, and that the story part is the same for all parts of a chapter. Proofreading is already lean and should be left alone.

### First whole-book reading, all four passes

| Chapters | A sent | C sent | D paid | E paid | E paid against A |
| --- | --- | --- | --- | --- | --- |
| 10 | 185,770 | 90,532 | about 167,000 | about 64,000 | -66% |
| 30 | 632,539 | 309,834 | about 577,000 | about 229,000 | -64% |
| 60 | 1,368,558 | 632,437 | about 1,259,000 | about 471,000 | -66% |
| 100 | 2,432,683 | 1,054,162 | about 2,249,000 | about 786,000 | -68% |

B changes nothing here. C assumes that noticing joins the scene reading, and that continuity and review work from the ledger and read 15% and 10% of the pages again. Those two shares are the least certain numbers in this document.

### One scene changed, then a new continuity check

| Chapters | A sent | E sent | Change |
| --- | --- | --- | --- |
| 10 | 43,860 | about 14,000 | -68% |
| 30 | 118,648 | about 14,000 | -88% |
| 60 | 232,424 | about 14,000 | -94% |
| 100 | 384,252 | about 14,000 | -96% |

Assumes ten related scenes and three pages read again. A full check still costs what it does today. Without a check, updating one scene costs about the same as now, roughly 4,400 tokens.

### Output, speed and drawbacks

- **Output.** Live answers averaged 73 tokens in chat and 65 in talks. None of the designs shortens them, and none should. There is no live output for scene readings, continuity or review, so none is projected. Joining passes should remove some repeated output. Output costs 5 times as much as input on Claude, so whole-book costs must be measured before promising a total.
- **Speed.** Reused input and shorter requests should bring the first word sooner. The size of the gain was not measured. Scene readings still run one after another, because each needs what came before.

| Design | Main drawback |
| --- | --- |
| B | A relevant page may miss the lowest relevance |
| C | An error in the ledger reaches more features |
| D | Little gain for models without reuse, or with long pauses |
| E | The most work, and the most to test |

### One month on a 60-chapter book

100 story questions, 100 talk questions, 10 chapters line-edited, 20 scenes changed and 2 continuity checks. The first reading is not included. This mix is invented, because live use is too short to give one.

| | A | E | Change |
| --- | --- | --- | --- |
| Sent | about 3,530,000 | about 2,400,000 | -32% |
| Paid on Claude | about 3,420,000 | about 1,330,000 | -61% |

| Estimate | Fewer input tokens | Less paid for input on Claude | Based on |
| --- | --- | --- | --- |
| Conservative | 10% to 15% | 30% to 40% | Phases 1 and 2 only, with fewer reused starts than hoped |
| Realistic | 25% to 35% | 50% to 60% | The full plan, as modelled above |
| Ambitious | 40% to 50% | 65% to 75% | Tighter context everywhere. Only if quality checks allow it |

The conservative and ambitious rows are judgement around the modelled one. On models without reuse, the first column is the saving.

---

## H. Order of work

| Phase | Contents | Finished when |
| --- | --- | --- |
| **0. Measure** | Improvements 1 and 16, price list, quality question set | A week of real use is recorded by cause, and every call has a price or says it has none |
| **1. Safe fixes** | 2, 10, 13, plus attempt limits for background work | A test proves that chat marks its stable part, and live reuse goes up |
| **2. Character Talk** | 3 and 6 | All knowledge tests pass, and nothing leaks on the question set |
| **3. Read once** | 7, 8, then 4 with the full check kept | The incremental check finds what a full check finds on the test book, or the differences are known and accepted |
| **4. Cheaper models** | 5, one job at a time, by consent | Each job matches the main model on the question set |
| **5. Long books and the rest** | 9, 11, 12, 14, 15 | Only where phase 0 shows it matters |

Every phase can be switched off or undone alone. Phases 0 and 1 don't touch what the AI knows, apart from improvement 10, which gives it more pages.

### Risks

| Risk | Answer |
| --- | --- |
| A small clue is lost in a summary | Original passages stay part of every answer about events |
| A mistake in a reading spreads | Facts keep the quote they came from, and the author can correct them |
| A stable part holds something a character must not know | It belongs to one person and moment, comes from `mindAt`, and has tests |
| Old results after an edit | Stamps of plain text, instructions and model |
| Savings only on Claude | Smaller requests help all models. The report shows results by provider |
| Costs the author did not expect | Estimate and consent before whole-book work, as today |

---

## I. The twelve questions

1. **How efficient is it now?** Good for single questions, because budgets and search are in place. Weak for repeated questions and whole-book work.
2. **Which features use the most?** Live: story bible import, 61% of input. Simulated: scene readings, then review, over a whole book. For one request: broad story questions.
3. **What repeats the same information?** Every story question repeats instructions, summaries and notes. Four passes read the same pages. The continuity check repeats the whole book.
4. **How much manuscript is sent without need?** In chat, mainly the open scene, about 1,700 tokens or 9% to 17% of a narrow question. In talks, up to about 2,700 tokens of weakly related material. In continuity checks after a small edit, nearly all of it.
5. **What is the biggest waste?** Repeated whole-book reading in tokens. In daily use on Claude, chat and talk text that could be reused but is not.
6. **What saves the most?** For daily use, caching. For checks, reading only what changed. For price, a cheaper model for simple background jobs.
7. **How much less input is realistic?** 25% to 35% fewer tokens, and 50% to 60% less paid for input on Claude.
8. **How far can background cost fall?** About 50% to 57% fewer tokens for the first reading, and 68% to 96% for a new check after one change. A cheaper model lowers the price further.
9. **What affects quality least?** Measuring, caching, comparing plain text, and removing `/api/chat`.
10. **What could make it less intelligent?** Too high a lowest relevance, relying on summaries, a cheaper model for scene readings, and continuity checks without a full read.
11. **What is the ideal architecture?** One ledger, read once and updated in small steps. Plain code decides what is known. Summaries in layers, original passages for evidence, and requests ordered from stable to changing.
12. **What should be first?** Phases 0 and 1 together: complete records and the caching fix.

---

## Sources

- Live totals: `ai_usage`, read on 2026-12-27 as totals only. No story text was read.
- Simulated numbers: a temporary test that has been deleted. The repository's test suites were not run for this audit.
- [Claude prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) and [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing).
- [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) and [Gemini caching](https://ai.google.dev/gemini-api/docs/caching), from search results.
- [OpenAI prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching.md), from search results.
