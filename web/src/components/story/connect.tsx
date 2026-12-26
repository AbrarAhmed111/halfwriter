'use client'

import { useEffect, useRef, useState } from 'react'
import { Segmented } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/overlay'
import { notifyDone } from '@/components/ui/toast'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { cn } from '@/utils/text'
import type { Follows, Project, Way } from '@/utils/types'

const ways: { id: Way; label: string }[] = [
  { id: 'after', label: 'It comes after' },
  { id: 'before', label: 'It comes before' },
]

export const followsOf = (book: Pick<Project, 'id' | 'title'>, way: Way): Follows => ({ book: book.id, title: book.title, way })

/** How a book stands to the one it belongs with, in a few words. */
export const standingOf = ({ way, title }: Follows) => `${way === 'after' ? 'Comes after' : 'Comes before'} “${title}”`

const listed = (names: string[]) => {
  const some = names.slice(0, 3)
  const last = names.length > 3 ? `${names.length - 3} more` : some.pop()
  return some.length ? `${some.join(', ')} and ${last}` : last
}

/** Picks a book to connect to, and which of the two comes first. */
export function BookPick({
  books,
  value,
  onChange,
  label,
}: {
  books: Pick<Project, 'id' | 'title'>[]
  value?: Follows
  onChange: (value?: Follows) => void
  label: string
}) {
  // The other book may be gone. It still has to be there to be let go of.
  const all = value && !books.some(b => b.id === value.book) ? [...books, { id: value.book, title: value.title }] : books
  return (
    <div>
      <label className="block font-medium">
        {label}
        <select
          className="field mt-2 w-full"
          value={value?.book ?? ''}
          onChange={e => {
            const book = all.find(b => b.id === e.target.value)
            onChange(book && followsOf(book, value?.way ?? 'after'))
          }}
        >
          <option value="">No, it stands alone</option>
          {all.map(b => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </select>
      </label>
      {value && (
        <Segmented
          label="Which comes first?"
          className="mt-3"
          value={value.way}
          onChange={way => onChange({ ...value, way })}
          options={ways}
        />
      )}
    </div>
  )
}

/** Asks about a book whose people turned up in a new one. Nothing is assumed until the writer answers. */
export function SameWorld({
  title,
  names,
  value,
  onChange,
}: {
  title: string
  names: string[]
  /** Undefined until answered. */
  value?: Way | 'none'
  onChange: (value: Way | 'none') => void
}) {
  return (
    <section className="rise mt-6 rounded-xl bg-pencil-wash p-5">
      <h2 className="text-lg font-bold tracking-tight">Is this the same world as “{title}”?</h2>
      <p className="mt-1 text-ink-2">
        {listed(names)} {names.length > 1 ? 'are' : 'is'} in both. If the books belong together, I’ll bring along what I
        already know.
      </p>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={`How does it stand to ${title}?`}>
        {[...ways, { id: 'none' as const, label: 'Not connected' }].map(w => (
          <button
            key={w.id}
            type="button"
            aria-pressed={value === w.id}
            onClick={() => onChange(w.id)}
            className={cn(
              'h-10 rounded-full bg-raised px-4 font-semibold transition-colors hover:bg-pencil-line/60 coarse:h-11',
              value === w.id && 'bg-pencil text-pencil-ink hover:bg-pencil',
            )}
          >
            {w.label}
          </button>
        ))}
      </div>
    </section>
  )
}

/** Connects a story to another one after the fact, or lets go of it. */
export function Connect({ project, onClose }: { project: Project | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(project)} onClose={onClose} title="Is it part of a series?">
      {project && <ConnectForm key={project.id} project={project} onClose={onClose} />}
    </Dialog>
  )
}

function ConnectForm({ project, onClose }: { project: Project; onClose: () => void }) {
  const app = useApp()
  const projects = useStore(s => s.library.projects)
  const [value, setValue] = useState(project.follows)
  const [books, setBooks] = useState<Project[]>()
  useEffect(() => {
    let here = true
    import('@/memory/earlier').then(({ connectable }) => here && setBooks(connectable(projects, project)))
    return () => void (here = false)
  }, [projects, project])

  if (books && !books.length && !project.follows)
    return <p className="text-md text-ink-2">There is no other book to connect it to yet.</p>
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        onClose()
        const was = project.follows
        if (value?.book === was?.book && value?.way === was?.way) return
        app(library.linked({ project: project.id, follows: value }))
        notifyDone(value ? standingOf(value) : `Let go of “${was!.title}”`, () =>
          app(library.linked({ project: project.id, follows: was })),
        )
      }}
    >
      <BookPick label={`Does “${project.title}” continue another book?`} books={books ?? []} value={value} onChange={setValue} />
      <p className="mt-4 text-sm text-ink-3">
        People, places and things from that book join this one when you mention them. The other book never changes.
      </p>
      <div className="mt-6 flex justify-end gap-2">
        <Button look="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button look="primary" type="submit" disabled={!books}>
          Save
        </Button>
      </div>
    </form>
  )
}

/** Long enough for a sentence to be finished. */
const PAUSE = 1_500

/** Keeps an open story level with the books it belongs with, in the background. */
export function Carries({ id, follows }: { id: string; follows: Follows }) {
  const app = useApp()
  const projects = useStore(s => s.library.projects)
  const link = `${follows.book} ${follows.way}`
  const looked = useRef('')
  useEffect(() => {
    let here = true
    const look = async () => {
      const { carry, readAhead } = await import('@/memory/earlier')
      const now = store.getState().library.projects
      if (!here || !now[id]) return
      await readAhead(now[id], now)
      if (!here) return
      looked.current = link
      // Read again, because writing went on meanwhile.
      const all = store.getState().library.projects
      const found = all[id] && carry(all[id], all)
      if (found) app(library.carried({ project: id, ...found }))
    }
    const timer = setTimeout(
      () => look().catch(error => console.error('The other books could not be read:', error)),
      looked.current === link ? PAUSE : 0,
    )
    return () => {
      here = false
      clearTimeout(timer)
    }
  }, [app, id, link, projects])
  return null
}
