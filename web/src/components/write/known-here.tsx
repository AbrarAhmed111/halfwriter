'use client'

import { ChevronDown, Lock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useReads } from '@/ledger/useReads'
import { shortName, wholeMind } from '@/living/known'
import { cn } from '@/utils/text'
import type { Entity, Project } from '@/utils/types'

const MOST = 6

/** What the people in the open scene know that matters here, and what they must not say. As of the end of this scene. */
export function KnownHere({ project, scene, people }: { project: Project; scene: string; people: Entity[] }) {
  const [open, setOpen] = useState<string>()
  return (
    <ul className="space-y-1">
      {people.map(p => (
        <li key={p.id}>
          <button
            type="button"
            aria-expanded={open === p.id}
            onClick={() => setOpen(open === p.id ? undefined : p.id)}
            className="flex w-full items-center gap-1.5 rounded py-1 text-left font-semibold coarse:py-3 text-ink-2 hover:text-ink"
          >
            <ChevronDown aria-hidden className={cn('h-4 w-4 transition-transform', open !== p.id && '-rotate-90')} /> {shortName(p)}
          </button>
          {open === p.id && <Mind project={project} scene={scene} person={p} />}
        </li>
      ))}
    </ul>
  )
}

function Mind({ project, scene, person }: { project: Project; scene: string; person: Entity }) {
  const reads = useReads(project.id)
  const { mind } = useMemo(() => wholeMind(project, reads, person, { at: { scene, edge: 'end' } }), [project, reads, person, scene])
  // The latest to come and what they hide weigh most while writing.
  const known = [...mind.known].sort((a, b) => Number(b.hides ?? false) - Number(a.hides ?? false) || b.at - a.at).slice(0, MOST)
  const dark = [...new Map(mind.dark.filter(d => d.why !== 'later' || d.id.startsWith('note:')).map(d => [d.text, d])).values()].slice(0, MOST)
  if (!known.length && !dark.length) return <p className="pb-2 pl-6 text-sm text-ink-3">Nothing is noted about that yet.</p>
  return (
    <div className="space-y-3 pb-3 pl-6 text-sm">
      {known.length > 0 && (
        <div>
          <p className="font-semibold">Knows</p>
          <ul className="mt-1 space-y-1 text-ink-2">{known.map(k => <li key={k.id}>{k.text}{k.hides && <span className="text-ink-3"> (keeps it to themselves)</span>}</li>)}</ul>
        </div>
      )}
      {dark.length > 0 && (
        <div>
          <p className="flex items-center gap-1.5 font-semibold"><Lock aria-hidden className="h-3.5 w-3.5 text-ink-3" /> Can’t know here</p>
          <ul className="mt-1 space-y-1 text-ink-2">{dark.map(d => <li key={d.id}>{d.text}</li>)}</ul>
        </div>
      )}
    </div>
  )
}
