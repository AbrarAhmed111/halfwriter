'use client'

import { FileUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { Page } from '@/components/shell/page'
import { PagePick, TabRow } from '@/components/shell/tab-row'
import { LinkButton } from '@/components/ui/button'
import { usePrefs } from '@/store/hooks'
import { cn } from '@/utils/text'
import type { Project } from '@/utils/types'
import { cowriterPages, storyPages, type StoryTab } from './story-pages'

/** One page of what the story knows. The menu beside it leads to the others, and where it is out of sight, the heading does. */
export function StoryPage({
  project,
  tab,
  actions,
  dock,
  children,
}: {
  project: Project
  tab: StoryTab
  actions?: ReactNode
  /** Stays at the bottom, like the box of a conversation. */
  dock?: ReactNode
  children: ReactNode
}) {
  const { sidebar } = usePrefs()
  const ours = cowriterPages.some(p => p.id === tab)
  const pages = ours ? cowriterPages : storyPages
  const page = pages.find(p => p.id === tab)!
  const to = (path: string) => `/projects/${project.id}/${path}`
  const tabs = pages.map(p => ({ id: p.id, label: p.label, href: to(p.path) }))

  return (
    <Page
      title={page.title ?? page.label}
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
        ours ? (
          <TabRow label="HalfWriter" current={tab} tabs={tabs} className="mt-4" />
        ) : (
          <PagePick label="About your story" current={tab} tabs={tabs} className={cn('mt-4', sidebar && 'lg:hidden')} />
        )
      }
    >
      {children}
    </Page>
  )
}
