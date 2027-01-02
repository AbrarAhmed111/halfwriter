'use client'

import { useParams, usePathname } from 'next/navigation'
import { ReactNode, useEffect, useState } from 'react'
import { Logo } from '@/components/shell/logo'
import { Milestones } from '@/components/shell/milestones'
import { useWarm } from '@/components/shell/nav'
import { Skeleton } from '@/components/shell/skeleton'
import { Sidebar } from '@/components/shell/sidebar'
import { Carries } from '@/components/story/connect'
import { KeepReads } from '@/components/story/keep-reads'
import { KeepSummaries } from '@/components/story/keep-summaries'
import { Button, LinkButton } from '@/components/ui/button'
import { Empty } from '@/components/ui/bits'
import { useApp, useProject, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { openSample } from '@/sample/open'
import { SAMPLE } from '@/utils/storage'
import { cn, locate } from '@/utils/text'

/** Each page of a story, and what its browser tab is called. */
const pages: Record<string, string> = {
  home: 'Home',
  write: '',
  bible: 'People and world',
  plan: 'Plan',
  talk: 'HalfWriter',
  meet: 'Talk to a character',
  edit: 'Edit',
  memory: 'Memory',
  import: 'Import story bible',
  timeline: 'Timeline',
  threads: 'Plot',
  voice: 'Style',
  continuity: 'Check',
  history: 'Older versions',
  export: 'Download',
}

/** The frame around every page of one story. */
export function StoryShell({ children }: { children: ReactNode }) {
  const project = useProject()
  const app = useApp()
  const { id } = useParams<{ id: string }>()
  useWarm(Object.keys(pages).map(page => `/projects/${id}/${page}`))
  const focus = useStore(s => s.desk.focus)

  // The tab names the chapter or the page, so several open tabs can be told apart.
  const here = usePathname().split('/')[3]
  const title = project?.title
  const chapter = project && locate(project, project.current)?.chapter.title
  useEffect(() => {
    const name = pages[here] || chapter
    document.title = title ? [name, title].filter(Boolean).join(' | ') : id === SAMPLE ? 'Sample story | HalfWriter' : 'Story not found | HalfWriter'
  }, [here, title, chapter, id])

  // The front page links straight to the sample story, which a new visitor doesn't have yet.
  const missing = !project && id === SAMPLE
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!missing) return
    openSample().catch(error => {
      console.error('The sample story could not be opened:', error)
      setFailed(true)
    })
  }, [missing])
  if (missing && !failed) return <Skeleton story />

  if (!project)
    return (
      <main className="flex min-h-dvh flex-col bg-desk px-6 py-7 sm:px-12">
        <Logo />
        <div className="m-auto">
          <Empty
            title={missing ? 'We couldn’t open the sample story' : 'We can’t find this story'}
            action={
              <LinkButton href="/projects" look="primary">
                See your stories
              </LinkButton>
            }
          >
            {missing ? 'Check your connection, then load this page again.' : 'It may have been deleted, or belong to another account.'}
          </Empty>
        </div>
      </main>
    )

  if (project.binned)
    return (
      <main className="flex min-h-dvh flex-col bg-desk px-6 py-7 sm:px-12">
        <Logo />
        <div className="m-auto">
          <Empty
            title={`You deleted “${project.title}”`}
            action={
              <Button look="primary" onClick={() => app(library.projectBinned({ id: project.id }))}>
                Take it back
              </Button>
            }
          >
            It waits in your deleted stories for a while.
          </Empty>
        </div>
      </main>
    )

  return (
    <div className="flex h-[calc(100dvh-var(--notice,0px))] overflow-hidden bg-desk">
      <button
        type="button"
        onClick={() => document.getElementById('page')?.focus()}
        className="sr-only z-[80] rounded-full bg-key px-5 font-semibold text-key-ink focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:h-11"
      >
        Skip to the page
      </button>
      <Milestones key={project.id} project={project} />
      {project.follows && <Carries key={`${project.id}-books`} id={project.id} follows={project.follows} />}
      {project.summaries === 'auto' && <KeepSummaries key={`${project.id}-summaries`} id={project.id} />}
      {project.reading === 'auto' && <KeepReads key={`${project.id}-reads`} id={project.id} />}
      {!focus && <Sidebar project={project} />}
      <div className={cn('min-w-0 flex-1', !focus && 'lg:py-2 lg:pr-2')}>
        <div
          id="page"
          tabIndex={-1}
          // Clipped, not hidden: a hidden box can still be scrolled, and following a chat to its end pushed the whole page up.
          className={cn(
            'relative h-full overflow-clip bg-paper outline-none',
            !focus && 'lg:rounded-xl lg:shadow-sheet',
          )}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
