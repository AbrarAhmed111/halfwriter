'use client'

import { FileText } from 'lucide-react'
import { cn } from '@/utils/text'
import type { Project } from '@/utils/types'

/** Which part of a story bible told this, when one did. */
export function Origins({ project, id, className }: { project: Project; id: string; className?: string }) {
  const list = project.origins?.[id]
  if (!list?.length) return null
  const [last] = list.slice(-1)
  return (
    <details className={cn('text-sm text-ink-3', className)}>
      <summary className="inline-flex cursor-pointer items-center gap-1.5 rounded hover:text-ink">
        <FileText className="h-4 w-4 shrink-0" /> From “{last.doc}”
      </summary>
      <ul className="mt-2 space-y-1.5 border-l-2 border-line pl-3">
        {list.map((o, i) => (
          <li key={i}>
            <span className="font-semibold">{o.section}</span>
            {o.doc !== last.doc && ` in “${o.doc}”`}
            {o.quote && <span className="block text-ink-2">“{o.quote}”</span>}
          </li>
        ))}
      </ul>
    </details>
  )
}
