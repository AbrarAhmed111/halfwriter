'use client'

import { FileText, MessageCircle } from 'lucide-react'
import Link from 'next/link'
import { labelOf, shown } from '@/components/bible/labels'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { CHAT } from '@/store/memorySlice'
import { cn } from '@/utils/text'
import type { Origin, Project, Replaced } from '@/utils/types'

const dayOf = (at?: number) => (at ? new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '')
const nameOf = (o: Origin) => (o.talk ? `your conversation${o.at ? ` on ${dayOf(o.at)}` : ''}` : `“${o.doc}”`)

/** What told this: a part of a story bible, or something the author said in a conversation. */
export function Origins({ project, id, className }: { project: Project; id: string; className?: string }) {
  const app = useApp()
  const list = project.origins?.[id]
  if (!list?.length) return null
  const [last] = list.slice(-1)
  const Icon = last.talk ? MessageCircle : FileText
  return (
    <details className={cn('text-sm text-ink-3', className)}>
      <summary className="inline-flex cursor-pointer items-center gap-1.5 rounded hover:text-ink">
        <Icon className="h-4 w-4 shrink-0" /> From {nameOf(last)}
      </summary>
      <ul className="mt-2 space-y-2 border-l-2 border-line pl-3">
        {list.map((o, i) => (
          <li key={i}>
            {o.section && <span className="font-semibold">{o.section}</span>}
            {o.talk ? (
              <Link href={`/projects/${project.id}/${o.talk === CHAT ? 'write' : `talk?open=${o.talk}`}`} className="font-semibold hover:text-ink hover:underline">
                {nameOf(o).replace(/^y/, 'Y')}
              </Link>
            ) : o.doc !== last.doc && ` in ${nameOf(o)}`}
            {o.quote && <span className="block text-ink-2">“{o.quote}”</span>}
            {o.was && Object.entries(o.was).map(([field, was]) => (
              <span key={field} className="block">Before that{field !== 'text' && `, ${labelOf(field, 'entry').toLowerCase()}`}: <del>{shown(field, was)}</del></span>
            ))}
            {o.was && (
              <label className="mt-1 flex flex-wrap items-center gap-2">
                Why it’s different now
                <select
                  className="field h-9 w-auto py-0 text-sm" value={o.why ?? ''}
                  onChange={e => app(library.replacedWhy({ project: project.id, record: id, index: i, why: (e.target.value || undefined) as Replaced | undefined }))}
                >
                  <option value="">Not said</option>
                  <option value="changed">It changed in the story</option>
                  <option value="lied">Someone lied or was wrong</option>
                  <option value="corrected">I corrected my notes</option>
                </select>
              </label>
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}
