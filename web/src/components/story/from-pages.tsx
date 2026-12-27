'use client'

import { useMemo } from 'react'
import { chapterOf } from '@/ledger/brief'
import { ledgerOf } from '@/ledger/ledger'
import { useReads } from '@/ledger/useReads'
import { shortName, wholeMind } from '@/living/known'
import type { Entity, Project } from '@/utils/types'
import { AskReading } from './ask-reading'
import { Source } from './source'
import { WhatTheyKnow } from './what-they-know'

/** What the notes and the pages together say that someone knows, as they are at the last moment on the page. */
export function KnowsFromPages({ project, person }: { project: Project; person: Entity }) {
  const reads = useReads(project.id)
  const { mind } = useMemo(() => wholeMind(project, reads, person), [project, reads, person])
  return (
    <section className="mt-10">
      <h2 className="mb-1 text-lg font-bold tracking-tight">What {shortName(person)} knows by now, and why</h2>
      <p className="mb-4 text-ink-2">From your notes and your pages. This is what they talk from. Correct what isn’t so.</p>
      <div className="mb-4"><AskReading project={project} /></div>
      <WhatTheyKnow project={project} person={person} mind={mind} />
    </section>
  )
}

/** How someone feels from scene to scene, in the order they live through it. */
export function FeelsFromPages({ project, person }: { project: Project; person: Entity }) {
  const reads = useReads(project.id)
  const { ledger, moods } = useMemo(() => {
    const ledger = ledgerOf(project, reads)
    return { ledger, moods: ledger.moods.filter(m => m.who === person.id).sort((a, b) => a.span.hi - b.span.hi) }
  }, [project, reads, person])
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name ?? 'someone'
  if (!moods.length) return <div className="mt-9"><AskReading project={project} /></div>
  return (
    <section className="mt-9">
      <h2 className="mb-1 text-lg font-bold tracking-tight">How {shortName(person)} feels along the way</h2>
      <p className="mb-2 text-ink-2">As your pages show it, in the order they live through it.</p>
      <ol className="divide-y divide-line">
        {moods.map(m => (
          <li key={m.id} className="flex flex-wrap items-start justify-between gap-x-5 gap-y-1 py-3">
            <span className="tnum w-28 shrink-0 text-sm text-ink-3">{((no?: number) => (no ? `Chapter ${no}` : no === 0 ? 'Before the story' : 'Earlier'))(chapterOf(ledger, m.span))}</span>
            <p className="min-w-0 flex-1 basis-56">
              {m.to && <span className="font-semibold">Towards {nameOf(m.to)}: </span>}{m.text}
              {m.because && <span className="block text-sm text-ink-3">Because {m.because}</span>}
            </p>
            <Source project={project} scene={m.scene} text={m.quote} />
          </li>
        ))}
      </ol>
    </section>
  )
}
