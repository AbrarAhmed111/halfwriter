'use client'

import Link from 'next/link'
import { clip } from '@/utils/cowriter'
import type { Project } from '@/utils/types'

/** Where a note can be read and changed, and what to call it. */
export function whereIs(project: Project, id: string): { name: string; path: string } | null {
  const entity = project.entities.find(e => e.id === id)
  if (entity) return { name: entity.name, path: `bible?entry=${id}` }
  const thread = project.threads.find(t => t.id === id)
  if (thread) return { name: thread.name, path: `threads?thread=${id}` }
  const event = project.events.find(e => e.id === id)
  if (event) return { name: event.title, path: 'timeline' }
  const line = [...(project.plans ?? []), ...project.intents, ...project.decisions].find(p => p.id === id)
  if (line) return { name: clip(line.text, 40), path: `plan#${id}` }
  const fact = project.facts.find(f => f.id === id)
  if (fact) return { name: clip(fact.text, 40), path: `bible?entry=${fact.entity}` }
  if (id === 'overview') return { name: 'The whole story', path: 'plan' }
  return id === 'style' ? { name: 'Your style', path: 'voice' } : null
}

/** The notes an answer rests on. */
export const Refs = ({ project, ids }: { project: Project; ids?: string[] }) =>
  ids?.map(id => {
    const at = whereIs(project, id)
    return (
      at && (
        <Link
          key={id}
          href={`/projects/${project.id}/${at.path}`}
          className="tap inline-flex h-7 max-w-[16rem] items-center rounded-full bg-ink/[0.06] px-3 text-sm font-semibold text-ink-2 transition-colors hover:bg-ink/10 hover:text-ink"
        >
          <span className="truncate">{at.name}</span>
        </Link>
      )
    )
  })
