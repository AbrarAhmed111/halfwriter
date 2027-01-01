'use client'

import { FileUp } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, type ReactNode } from 'react'
import { Page } from '@/components/shell/page'
import { LinkButton } from '@/components/ui/button'
import { cn } from '@/utils/text'
import type { Project } from '@/utils/types'

const tabs = [
  { id: 'people', label: 'People', path: 'bible' },
  { id: 'world', label: 'World', path: 'bible?view=world' },
  { id: 'plan', label: 'Plan', path: 'plan' },
  { id: 'talk', label: 'Brainstorm', path: 'talk' },
  { id: 'timeline', label: 'Timeline', path: 'timeline' },
  { id: 'plot', label: 'Plot', path: 'threads' },
  { id: 'style', label: 'Style', path: 'voice' },
  { id: 'memory', label: 'Memory', path: 'memory' },
] as const

/** Everything the story knows about itself, behind one heading and a row of tabs. */
export function StoryPage({
  project,
  tab,
  actions,
  dock,
  children,
}: {
  project: Project
  tab: (typeof tabs)[number]['id']
  actions?: ReactNode
  /** Stays at the bottom, like the box of a conversation. */
  dock?: ReactNode
  children: ReactNode
}) {
  // Large text can still push the last tabs off a phone. Bring the open one back.
  const list = useRef<HTMLElement>(null)
  useEffect(() => {
    const open = list.current?.querySelector<HTMLElement>('[aria-current]')
    if (open && list.current) list.current.scrollLeft = open.offsetLeft - 80
  }, [tab])

  return (
    <Page
      title="Story"
      actions={
        <>
          <LinkButton href={`/projects/${project.id}/import`}>
            <FileUp className="h-[18px] w-[18px]" /> Import story bible
          </LinkButton>
          {actions}
        </>
      }
      className="max-w-4xl"
      dock={dock}
      tabs={
        <nav
          ref={list}
          aria-label="About your story"
          className="no-scroll relative -mx-5 mt-4 flex gap-0.5 overflow-x-auto px-2 py-1 sm:-mx-4 sm:gap-1 sm:px-0"
        >
          {tabs.map(t => (
            <Link
              key={t.id}
              href={`/projects/${project.id}/${t.path}`}
              aria-current={t.id === tab ? 'page' : undefined}
              className={cn(
                'flex h-10 shrink-0 items-center rounded-full px-3 font-semibold text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink sm:px-4',
                t.id === tab && 'bg-key-wash text-ink hover:bg-key-wash',
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      }
    >
      {children}
    </Page>
  )
}
