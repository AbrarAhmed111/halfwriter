'use client'

import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { aiGroups, otherAis, type AiId } from '@/utils/ais'
import { cn } from '@/utils/text'

/** The AIs that can still be connected, sorted by what a writer wants from one. */
export function AiChoices({
  without = [],
  only,
  children,
}: {
  /** Shown somewhere else already. */
  without?: AiId[]
  /** Leaves out every other AI. */
  only?: (id: AiId) => boolean
  children: (id: AiId) => ReactNode
}) {
  const [more, setMore] = useState(false)
  const left = (ids: AiId[]) => ids.filter(id => !without.includes(id) && (!only || only(id)))
  const others = left(otherAis)
  const list = (ids: AiId[]) => (
    <ul className="-mx-3">
      {ids.map(id => (
        <li key={id}>{children(id)}</li>
      ))}
    </ul>
  )
  return (
    <div className="space-y-5">
      {aiGroups.map(group => {
        const ids = left(group.ids)
        if (!ids.length) return null
        return (
          <section key={group.title}>
            <h3 className="font-semibold">{group.title}</h3>
            <p className="text-ink-2">{group.hint}</p>
            <div className="mt-1">{list(ids)}</div>
          </section>
        )
      })}
      {others.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore(m => !m)}
            className="flex items-center gap-1.5 rounded-full font-semibold text-ink-2 hover:text-ink coarse:min-h-10"
          >
            More AIs
            <ChevronDown className={cn('h-4 w-4 transition-transform', more && 'rotate-180')} />
          </button>
          {more && <div className="pop-in mt-1">{list(others)}</div>}
        </div>
      )}
    </div>
  )
}
