'use client'

import { Check } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { notifyDone } from '@/components/ui/toast'
import { keepNote } from '@/memory/notes'
import { useApp } from '@/store/hooks'
import type { Note, Project, Standing } from '@/utils/types'
import { Editable } from './editable'

const names: Record<Note['kind'], string> = {
  event: 'Something happens',
  death: 'A death',
  twist: 'A twist',
  secret: 'A secret',
  foreshadowing: 'A hint to plant',
  outline: 'What a chapter does',
  decision: 'A decision',
  person: 'About a person',
  place: 'About a place',
  rule: 'How this world works',
}

/** Something a conversation came up with. It becomes part of the story only when the author says so. */
export function NoteCard({ project, note, onSettle }: { project: Project; note: Note; onSettle: (note: Note) => void }) {
  const app = useApp()
  const keep = (status: Standing, says: string) => {
    const undo = keepNote(app, project, note, status)
    onSettle({ ...note, status, settled: 'kept' })
    notifyDone(says, () => {
      undo()
      onSettle(note)
    })
  }
  const [saved] = useState({
    confirmed: 'Saved to your story',
    proposed: 'Kept as an idea',
    rejected: 'Ruled out. It won’t come up again',
  })

  if (note.settled)
    return (
      <p className="flex items-center gap-2 text-sm text-ink-3">
        {note.settled === 'kept' && <Check className="h-4 w-4 shrink-0 text-good" />}
        <span className="min-w-0 truncate">
          {note.settled === 'kept' ? saved[note.status] : 'Not saved'}: {note.text}
        </span>
      </p>
    )
  return (
    <section aria-label="Remember this?" className="rounded-xl border border-line bg-raised p-4">
      <p className="tnum text-sm font-semibold text-pencil">
        {[
          names[note.kind],
          note.chapter && `chapter ${note.chapter}`,
          note.reveal !== undefined && (note.reveal ? `secret until chapter ${note.reveal}` : 'never told to readers'),
          note.knows.length > 0 && `known by ${note.knows.join(', ')}`,
        ].filter(Boolean).join(', ')}
      </p>
      <Editable label="What to remember" value={note.text} onSave={text => text && onSettle({ ...note, text })} className="mt-1 text-md" />
      {note.why && <p className="mt-1 text-sm text-ink-3">{note.why}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button size="sm" look={note.status === 'confirmed' ? 'primary' : 'outline'} onClick={() => keep('confirmed', saved.confirmed)}>
          Yes, that’s decided
        </Button>
        <Button size="sm" look={note.status === 'proposed' ? 'primary' : 'outline'} onClick={() => keep('proposed', saved.proposed)}>
          Keep as an idea
        </Button>
        <Button size="sm" look={note.status === 'rejected' ? 'primary' : 'outline'} onClick={() => keep('rejected', saved.rejected)}>
          Rule it out
        </Button>
        <Button size="sm" look="quiet" onClick={() => onSettle({ ...note, settled: 'dropped' })}>
          Don’t save
        </Button>
      </div>
    </section>
  )
}
