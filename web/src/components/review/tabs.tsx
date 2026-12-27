'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { useProject } from '@/store/hooks'
import { cn } from '@/utils/text'

const tabs = [
  { id: 'contradictions', label: 'Contradictions' },
  { id: 'knowledge', label: 'Who knows what' },
  { id: 'opinion', label: 'Opinion' },
  { id: 'repetition', label: 'Repetition' },
  { id: 'pacing', label: 'Pacing' },
] as const
type View = (typeof tabs)[number]['id']

export const viewOf = (params: { get: (name: string) => string | null }): View =>
  tabs.find(t => t.id === params.get('view'))?.id ?? 'contradictions'

/** The ways a whole story can be looked at. */
export function CheckTabs() {
  const project = useProject()!
  const view = viewOf(useSearchParams())
  const list = useRef<HTMLElement>(null)
  // Large text can push the last tabs off a phone. Bring the open one back.
  useEffect(() => {
    const open = list.current?.querySelector<HTMLElement>('[aria-current]')
    if (open && list.current) list.current.scrollLeft = open.offsetLeft - 80
  }, [view])
  return (
    <nav
      ref={list}
      aria-label="Ways to check your story"
      className="no-scroll relative -mx-5 mt-4 flex gap-0.5 overflow-x-auto px-2 py-1 sm:-mx-4 sm:gap-1 sm:px-0"
    >
      {tabs.map(t => (
        <Link
          key={t.id}
          href={`/projects/${project.id}/continuity${t.id === 'contradictions' ? '' : `?view=${t.id}`}`}
          aria-current={t.id === view ? 'page' : undefined}
          className={cn(
            'flex h-10 shrink-0 items-center rounded-full px-3 font-semibold text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink sm:px-4',
            t.id === view && 'bg-key-wash text-ink hover:bg-key-wash',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
