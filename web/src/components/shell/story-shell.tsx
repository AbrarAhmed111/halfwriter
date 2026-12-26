'use client'

import { useParams, usePathname } from 'next/navigation'
import { ReactNode, useEffect, useMemo } from 'react'
import { Logo } from '@/components/shell/logo'
import { Milestones } from '@/components/shell/milestones'
import { useWarm } from '@/components/shell/nav'
import { Sidebar } from '@/components/shell/sidebar'
import { Carries } from '@/components/story/connect'
import { Button, LinkButton } from '@/components/ui/button'
import { Empty } from '@/components/ui/bits'
import { seedProjects } from '@/data'
import { useApp, useProject, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { cn, locate } from '@/utils/text'

/** Each page of a story, and what its browser tab is called. */
const pages: Record<string, string> = {
  write: '',
  bible: 'People and world',
  plan: 'Plan',
  talk: 'Talk',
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
  const { id } = useParams<{ id: string }>()
  useWarm(Object.keys(pages).map(page => `/projects/${id}/${page}`))
  const focus = useStore(s => s.desk.focus)

  // The tab names the chapter or the page, so several open tabs can be told apart.
  const here = usePathname().split('/')[3]
  const title = project?.title
  const chapter = project && locate(project, project.current)?.chapter.title
  useEffect(() => {
    const name = pages[here] || chapter
    document.title = title ? [name, title].filter(Boolean).join(' | ') : 'Story not found | HalfWriter'
  }, [here, title, chapter])

  // An account starts without the examples, but links to them still have to lead somewhere.
  const app = useApp()
  const example = useMemo(() => (project ? undefined : seedProjects()[id]), [project, id])

  if (!project)
    return (
      <main className="flex min-h-dvh flex-col bg-desk px-6 py-7 sm:px-12">
        <Logo />
        <div className="m-auto">
          <Empty
            title={example ? 'This is an example story' : 'We can’t find this story'}
            action={
              <>
                {example && (
                  <Button look="primary" onClick={() => app(library.projectPut(example))}>
                    Add it to my stories
                  </Button>
                )}
                <LinkButton href="/projects" look={example ? 'quiet' : 'primary'}>
                  See your stories
                </LinkButton>
              </>
            }
          >
            {example
              ? 'Add it to look around and try things out. You can delete it any time.'
              : 'It may have been deleted, or belong to another account.'}
          </Empty>
        </div>
      </main>
    )

  return (
    <div className="flex h-dvh overflow-hidden bg-desk">
      <button
        type="button"
        onClick={() => document.getElementById('page')?.focus()}
        className="sr-only z-[80] rounded-full bg-key px-5 font-semibold text-key-ink focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:h-11"
      >
        Skip to the page
      </button>
      <Milestones key={project.id} project={project} />
      {project.follows && <Carries key={`${project.id}-books`} id={project.id} follows={project.follows} />}
      {!focus && <Sidebar project={project} />}
      <div className={cn('min-w-0 flex-1', !focus && 'lg:py-2 lg:pr-2')}>
        <div
          id="page"
          tabIndex={-1}
          className={cn(
            'relative h-full overflow-hidden bg-paper outline-none',
            !focus && 'lg:rounded-xl lg:shadow-sheet',
          )}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
