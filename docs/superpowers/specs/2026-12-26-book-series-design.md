# Books that belong together

**Why.** A writer who starts a sequel or a prequel should not have to explain the same people twice.

**What they get**

- Bringing in a file: when its names are also in one of their books, HalfWriter says which ones and asks whether the new
  book comes after it, before it, or isn't connected. Starting a story asks the same as one optional question, only when
  there is a book to connect to. Books can be connected and disconnected later.
- People, places and things from the earlier book join the new one when they are mentioned, on import and while writing.
- Each of them shows two layers: what the other book says, and what is new in this one. New details never change the
  other book. Where the two disagree, this book is right.
- A person who only shares a name can be separated. One who goes by a new name can be matched by hand.
- A prequel gets traits, way of talking and past. Everything else about them is still to come, and is kept secret.
- Book 3 sees book 1 through book 2.
- What was brought over stays when the other book is deleted.

**Not included.** Changing the other book from the new one. Reading along with an AI while the writer types.

**Approaches**

| How much of the other book may the co-writer read? | Trade-off |
| --- | --- |
| Its notes only | Cheaper, but chapter summaries are often empty |
| **Its notes, and its pages when talking, planning or checking** (picked) | Knows what happened. Those answers cost a little more |

**How**

- `Project.follows` names the other book and which way the story runs. `Entity.from` holds a copy of what the other book
  says, nearest book first. Both live in the story, so they sync with it and need no change to the database.
- `web/src/memory/earlier.ts` finds related books, matches people and refreshes the copies. No AI is involved. A story
  that is open runs it in the background, in small steps, so typing is never held up. New entries reuse the id from the
  other book, so two devices that do the same work end up with the same story.
- For a prequel, what the other book tells becomes hidden secrets in `remember`, so the existing warnings and the check
  after a rewrite cover it.
- The writer says where a story stands to every book of its series. Until they do, it stands to all of them as it does
  to the book it is connected to.

## Three books and more

**Why.** In a trilogy, the second book can be both a prequel and a sequel to the first, and the third can end it all. One
answer for the whole second book would either give the first book away or hide it.

**What they get**

- A third answer, "Both". The writer ticks the chapters set before the other book, on import, in the connect window or
  from a chapter's menu. All the others are set after it.
- The co-writer follows the open chapter. In a chapter set before, the other book is still to come, and so are this
  book's own later chapters. In the others, both are known.
- A story in a series shows every earlier book, each with its own answer, and a card for each on a person's page.

**Approaches**

| What gets marked as set before? | Trade-off |
| --- | --- |
| **Chapters** (picked) | Quick to mark. A flashback inside a chapter can't be marked |
| Scenes | Exact, but much more to mark |

**How.** `Chapter.past` holds the mark, and `Follows.rest` the answers for books further back. `web/src/store/series.ts`
turns both into "before" or "after" for one chapter.
