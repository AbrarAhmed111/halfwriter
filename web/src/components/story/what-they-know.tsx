'use client'

import { useState } from 'react'
import { useGo } from '@/components/shell/useGo'
import { Segmented } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { notify } from '@/components/ui/toast'
import type { Mind } from '@/ledger/mind'
import { shortName, whyOf } from '@/living/known'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { uid } from '@/utils/text'
import type { Entity, Project, Ruling } from '@/utils/types'

const FIRST = 12

/** Puts the author's word into the story's record, with a way to take it back. */
export function useRule(project: Project) {
  const app = useApp()
  return (said: Omit<Ruling, 'id'>, note: string) => {
    const before = project.rulings?.find(r => r.item === said.item && r.who === said.who)
    const ruling = { ...said, id: uid('ruling') }
    app(library.ruled({ project: project.id, ruling }))
    notify(note, () => app(before ? library.ruled({ project: project.id, ruling: before }) : library.ruledBack({ project: project.id, id: ruling.id })))
  }
}

/** What someone knows at a moment and why, what they don't, and what only the author can say. */
export function WhatTheyKnow({ project, person, mind, own }: {
  project: Project
  person: Entity
  mind: Mind
  /** In a setup of the author's own, things can be let in or kept out for this talk alone. */
  own?: { allow: (id: string) => void; hide: (id: string) => void }
}) {
  const go = useGo(project.id)
  const rule = useRule(project)
  const [view, setView] = useState<'knows' | 'not'>('knows')
  const [find, setFind] = useState('')
  const [all, setAll] = useState(false)
  const name = shortName(person)
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name ?? 'someone'
  const has = (text: string) => text.toLowerCase().includes(find.trim().toLowerCase())
  const lines = view === 'knows'
    ? [...mind.known].reverse().filter(k => has(k.text)).map(k => ({ id: k.id, text: k.text, more: whyOf(k, nameOf, person.id), scene: k.scene, quote: k.quote, unsure: k.unsure }))
    : mind.dark.filter(d => has(d.text)).map(d => ({
        id: d.id, text: d.text, scene: d.scene, quote: undefined, unsure: false,
        more: { later: 'Not at this moment', unaware: 'Kept from them', others: 'Only others know', unclear: 'Nothing says whether they know' }[d.why],
      }))
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label={`What ${name} knows`} value={view} onChange={v => { setView(v); setAll(false) }}
          options={[{ id: 'knows', label: `Knows (${mind.known.length})` }, { id: 'not', label: `Doesn’t know (${mind.dark.length})` }]}
        />
        <input className="field min-w-0 flex-1 basis-40" value={find} onChange={e => setFind(e.target.value)} placeholder="Search" aria-label="Search what they know" />
      </div>
      {!lines.length && <p className="mt-4 text-sm text-ink-3">{find ? 'Nothing with those words.' : 'Nothing noted yet.'}</p>}
      <ul className="mt-3 divide-y divide-line">
        {lines.slice(0, all ? undefined : FIRST).map(l => (
          <li key={l.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
            <div className="min-w-0 flex-1 basis-64">
              <p>{l.text}</p>
              <p className="text-ink-3">
                {l.more}{l.unsure && '. Worked out by an AI, not said on the page'}
                {l.scene && <> · <button type="button" className="font-semibold text-ink-2 hover:text-ink" onClick={() => go(l.scene!, l.quote)}>Show the page</button></>}
              </p>
            </div>
            {own ? (
              <Button size="sm" look="quiet" onClick={() => (view === 'knows' ? own.hide(l.id) : own.allow(l.id))}>{view === 'knows' ? 'Keep it from them' : 'Let them know'}</Button>
            ) : view === 'knows' ? (
              <Button size="sm" look="quiet" onClick={() => rule({ item: l.id, text: l.text, says: 'unaware', who: person.id }, `${name} doesn’t know that now`)}>They don’t know this</Button>
            ) : (
              <Button size="sm" look="quiet" onClick={() => rule({ item: l.id, text: l.text, says: 'knows', who: person.id }, `${name} knows that now`)}>They know this</Button>
            )}
          </li>
        ))}
      </ul>
      {lines.length > FIRST && !all && <Button size="sm" look="quiet" className="mt-2" onClick={() => setAll(true)}>Show all {lines.length}</Button>}
    </div>
  )
}
