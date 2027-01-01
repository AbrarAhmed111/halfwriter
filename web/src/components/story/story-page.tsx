'use client'

import { FileUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { Page } from '@/components/shell/page'
import { TabRow } from '@/components/shell/tab-row'
import { LinkButton } from '@/components/ui/button'
import type { Project } from '@/utils/types'

/** What the story knows, in four parts. Most of them hold a few pages of their own. */
const groups = [
  {
    label: 'People and world',
    pages: [
      { id: 'people', label: 'People', path: 'bible' },
      { id: 'world', label: 'World', path: 'bible?view=world' },
    ],
  },
  {
    label: 'Plan',
    pages: [
      { id: 'plan', label: 'Overview', title: 'Plan', path: 'plan' },
      { id: 'plot', label: 'Plot', path: 'threads' },
      { id: 'timeline', label: 'Timeline', path: 'timeline' },
    ],
  },
  { label: 'Brainstorm', pages: [{ id: 'talk', label: 'Brainstorm', path: 'talk' }] },
  {
    label: 'Style and memory',
    pages: [
      { id: 'style', label: 'Style', path: 'voice' },
      { id: 'memory', label: 'Memory', path: 'memory' },
    ],
  },
] as const

type TabId = (typeof groups)[number]['pages'][number]['id']

/** One page of what the story knows, with the way to the others above it. */
export function StoryPage({
  project,
  tab,
  actions,
  dock,
  children,
}: {
  project: Project
  tab: TabId
  actions?: ReactNode
  /** Stays at the bottom, like the box of a conversation. */
  dock?: ReactNode
  children: ReactNode
}) {
  const group = groups.find(g => g.pages.some(p => p.id === tab))!
  const page = group.pages.find(p => p.id === tab)!
  const to = (path: string) => `/projects/${project.id}/${path}`

  return (
    <Page
      title={'title' in page ? page.title : page.label}
      actions={
        <>
          {/* What a story bible holds lands here. */}
          {(tab === 'people' || tab === 'world') && (
            <LinkButton href={to('import')}>
              <FileUp className="h-[18px] w-[18px]" /> Import story bible
            </LinkButton>
          )}
          {actions}
        </>
      }
      className="max-w-4xl"
      dock={dock}
      tabs={
        <div className="mt-4">
          <TabRow
            label="About your story"
            current={group.label}
            tabs={groups.map(g => ({ id: g.label, label: g.label, href: to(g.pages[0].path) }))}
          />
          {group.pages.length > 1 && (
            <TabRow
              small
              label={group.label}
              current={tab}
              tabs={group.pages.map(p => ({ id: p.id, label: p.label, href: to(p.path) }))}
              className="mt-1"
            />
          )}
        </div>
      }
    >
      {children}
    </Page>
  )
}
