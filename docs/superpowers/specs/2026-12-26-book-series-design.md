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
- When the order of two books can't be known (a prequel of a sequel), the other book counts as still to come.
