'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Segmented } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/overlay'
import { notifyDone } from '@/components/ui/toast'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { connectable, goesBothWays, relatedBooks, seriesOf, wayTo } from '@/store/series'
import store from '@/store/store'
import { alike } from '@/store/sync'
import { chaptersOf, cn } from '@/utils/text'
import type { Chapter, Follows, Project, Stand } from '@/utils/types'

const ways: { id: Stand; label: string }[] = [
  { id: 'after', label: 'It comes after' },
  { id: 'before', label: 'It comes before' },
  { id: 'both', label: 'Both' },
]

export const followsOf = (book: Pick<Project, 'id' | 'title'>, way: Stand): Follows => ({ book: book.id, title: book.title, way })

const says: Record<Stand, string> = { after: 'Comes after', before: 'Comes before', both: 'Goes before and after' }
/** How a book stands to the one it belongs with, in a few words. */
export const standingOf = ({ way, title }: Follows) => `${says[way]} “${title}”`

const listed = (names: string[]) => {
  const some = names.slice(0, 3)
  const last = names.length > 3 ? `${names.length - 3} more` : some.pop()
  return some.length ? `${some.join(', ')} and ${last}` : last
}

type Named = Pick<Chapter, 'id' | 'title'>

/** Where a story stands to every book of a series, and which of its chapters go back before them. */
export function Standings({
  books,
  value,
  onChange,
  chapters = [],
  past,
  onPast,
  asked,
}: {
  books: Record<string, Project>
  value: Follows
  onChange: (value: Follows) => void
  chapters?: Named[]
  /** Chapters set before the other book. */
  past?: string[]
  onPast?: (past: string[]) => void
  /** The nearest book was asked about already. */
  asked?: boolean
}) {
  const further = relatedBooks({ id: '', follows: value }, books).slice(1).map(r => r.book).reverse()
  const rows: Pick<Project, 'id' | 'title'>[] = [...further, ...(asked ? [] : [{ id: value.book, title: value.title }])]
  return (
    <>
      {rows.map(b => (
        <div key={b.id} className="mt-4">
          {rows.length + Number(Boolean(asked)) > 1 && <p className="mb-1.5 font-medium">{b.title}</p>}
          <Segmented
            label={`How does this story stand to ${b.title}?`}
            value={wayTo(value, b.id)}
            onChange={way =>
              onChange(b.id === value.book ? { ...value, way } : { ...value, rest: { ...value.rest, [b.id]: way } })
            }
            options={ways}
          />
        </div>
      ))}
      {goesBothWays(value) &&
        (chapters.length && past && onPast ? (
          <fieldset className="mt-5">
            <legend className="font-medium">Which chapters are set before it?</legend>
            <ul className="-mx-2 mt-1 max-h-56 overflow-y-auto">
              {chapters.map((c, i) => (
                <li key={c.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 hover:bg-ink/[0.05]">
                    <input
                      type="checkbox"
                      checked={past.includes(c.id)}
                      onChange={() => onPast(past.includes(c.id) ? past.filter(id => id !== c.id) : [...past, c.id])}
                      className="h-5 w-5 shrink-0 accent-[rgb(var(--pencil))]"
                    />
                    <span className="tnum w-5 shrink-0 text-sm text-ink-3">{i + 1}</span>
                    <span className="truncate">{c.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : (
          <p className="mt-3 text-sm text-ink-3">
            As you write, mark the chapters set before it from the menu next to each chapter.
          </p>
        ))}
    </>
  )
}

/** Picks a book or a series to connect to, and how the story stands to it. */
export function BookPick({
  project,
  value,
  onChange,
  label,
  chapters,
  past,
  onPast,
}: {
  /** The story being connected, once there is one. */
  project?: Project
  value?: Follows
  onChange: (value?: Follows) => void
  label: string
  chapters?: Named[]
  past?: string[]
  onPast?: (past: string[]) => void
}) {
  const projects = useStore(s => s.library.projects)
  const books = connectable(projects, project)
  const all = books.map(b => ({ id: b.id, title: b.title, name: seriesOf(b, projects).map(s => s.title).join(', ') }))
  // The other book may be gone. It still has to be there to be let go of.
  if (value && !all.some(b => b.id === value.book)) all.push({ id: value.book, title: value.title, name: value.title })
  return (
    <div>
      <label className="block font-medium">
        {label}
        <select
          className="field mt-2 w-full"
          value={value?.book ?? ''}
          onChange={e => {
            const book = all.find(b => b.id === e.target.value)
            onChange(book && followsOf(book, 'after'))
          }}
        >
          <option value="">No, it stands alone</option>
          {all.map(b => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      {value && <Standings {...{ books: projects, value, onChange, chapters, past, onPast }} />}
    </div>
  )
}

/** Asks about a book whose people turned up in a new one. Nothing is assumed until the writer answers. */
export function SameWorld({
  title,
  names,
  value,
  onChange,
  children,
}: {
  title: string
  names: string[]
  /** Undefined until answered. */
  value?: Stand | 'none'
  onChange: (value: Stand | 'none') => void
  children?: ReactNode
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
      {children}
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
  const chapters = chaptersOf(project)
  const was = { follows: project.follows, past: chapters.filter(c => c.past).map(c => c.id) }
  const [past, setPast] = useState(was.past)

  if (!project.follows && !connectable(projects, project).length) {
    const next = Object.values(projects).find(b => b.follows?.book === project.id)
    return (
      <p className="text-md text-ink-2">
        {next ? `“${next.title}” is already connected to this book.` : 'There is no other book to connect it to yet.'}
      </p>
    )
  }
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        onClose()
        const now = { follows: value, past }
        if (alike(now, was)) return
        app(library.linked({ project: project.id, ...now }))
        notifyDone(value ? standingOf(value) : `Let go of “${was.follows!.title}”`, () =>
          app(library.linked({ project: project.id, ...was })),
        )
      }}
    >
      <BookPick label={`Does “${project.title}” belong with another book?`} {...{ project, value, chapters, past }} onChange={setValue} onPast={setPast} />
      <p className="mt-4 text-sm text-ink-3">
        People, places and things from that book join this one when you mention them. The other book never changes.
      </p>
      <div className="mt-6 flex justify-end gap-2">
        <Button look="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button look="primary" type="submit">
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
  const link = JSON.stringify([follows.book, follows.way, follows.rest])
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
