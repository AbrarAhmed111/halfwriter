'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { firstName } from '@/utils/text'
import type { Entity, Layer, Project } from '@/utils/types'

/** What the other books say about someone, kept apart from what is new in this one. */
export function Layers({ entity }: { entity: Entity }) {
  const projects = useStore(s => s.library.projects)
  // In the order of the series.
  return entity.from && [...entity.from].reverse().map(l => (
    <LayerCard key={`${l.book}/${l.id}`} layer={l} person={entity.kind === 'character'} open={Boolean(projects[l.book]?.entities.some(e => e.id === l.id))} />
  ))
}

function LayerCard({ layer: l, person, open }: { layer: Layer; person: boolean; open: boolean }) {
  const first = person ? firstName(l.name) : l.name
  const lines = [
    l.traits.length > 0 && ['', l.traits.join(', ')],
    l.past && ['Before that', l.past],
    l.wants && ['What they want', l.wants],
    l.speech && ['How they talk', l.speech],
  ].filter(Boolean) as [string, string][]
  const known = [...l.bonds.map(b => `${first} ${b}`), ...l.known]
  return (
    <section className="mt-6 rounded-xl bg-desk-soft p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="font-bold tracking-tight">
          {l.way === 'before' ? 'Later, in' : 'From'} “{l.title}”
        </h2>
        {open && (
          <Link href={`/projects/${l.book}/bible?entry=${l.id}`} className="text-sm font-semibold text-pencil hover:underline">
            Open there
          </Link>
        )}
      </div>
      {l.way !== 'after' && (
        <p className="mt-1 text-sm text-ink-3">
          Your co-writer won’t give away what happens there{l.way === 'both' && ' in chapters set before it'}.
        </p>
      )}
      {(l.role || l.summary) && (
        <p className="mt-2 text-md">
          {l.role && <span className="font-semibold">{l.role}{l.summary && '. '}</span>}
          {l.summary}
        </p>
      )}
      {lines.map(([label, text]) => (
        <p key={label} className="mt-2 text-ink-2">
          {label && <span className="font-semibold">{label}: </span>}
          {text}
        </p>
      ))}
      {known.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-ink-2">
          {known.map(k => (
            <li key={k}>{k}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Matches someone by hand, for when they go by another name now. */
export function MatchByHand({ project, entity }: { project: Project; entity: Entity }) {
  const app = useApp()
  const [busy, setBusy] = useState(false)
  const book = useStore(s => (project.follows ? s.library.projects[project.follows.book] : undefined))
  if (!book || entity.from) return null
  const taken = project.entities.flatMap(e => (e.from ?? []).filter(l => l.book === book.id).map(l => l.id))
  const person = entity.kind === 'character'
  const list = book.entities.filter(e => (e.kind === 'character') === person && !taken.includes(e.id))
  if (!list.length) return null
  return (
    <label className="mt-6 flex flex-wrap items-center gap-3 text-ink-2">
      {person ? 'Are they' : 'Is it'} also in “{book.title}”?
      <select
        className="field w-52"
        value=""
        disabled={busy}
        onChange={async e => {
          const other = list.find(o => o.id === e.target.value)
          if (!other) return
          setBusy(true)
          const { layersOf } = await import('@/memory/earlier')
          app(library.entityPut({ project: project.id, entity: { ...entity, from: layersOf(book, other, project.follows!) } }))
          setBusy(false)
        }}
      >
        <option value="">{person ? 'Pick who they are' : 'Pick which one'}</option>
        {list.map(o => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  )
}
