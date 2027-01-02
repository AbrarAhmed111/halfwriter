'use client'

import { ChevronDown } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { AddClue, ClueLinks } from '@/components/review/clues'
import { FindQuestions } from '@/components/review/find-questions'
import { Origins } from '@/components/story/origins'
import { Source } from '@/components/story/source'
import { StoryPage } from '@/components/story/story-page'
import { AiMark } from '@/components/ui/ai-mark'
import { Empty, Toggle } from '@/components/ui/bits'
import { burst } from '@/components/ui/burst'
import { Button, LinkButton } from '@/components/ui/button'
import { Tick } from '@/components/ui/done'
import { notify, notifyDone } from '@/components/ui/toast'
import { Caret } from '@/components/write/cowriter-bar'
import { chaptersWith, isOpenClue, lastChapter } from '@/review/clues'
import { useApp, useProject } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { chaptersOf, cn, writtenChapters } from '@/utils/text'
import type { Project, Thread } from '@/utils/types'

/** Chapters without a mention before a question counts as forgotten. */
const QUIET = 8

export default function PlotPage() {
  const project = useProject()!
  const picked = useSearchParams().get('thread')
  const { threads } = project
  const now = writtenChapters(project)
  // The question that has just moved to another group, so the eye can find it.
  const [moved, setMoved] = useState('')

  if (!threads.length)
    return (
      <StoryPage project={project} tab="plot">
        <Empty
          title={now ? 'No open questions noted yet' : 'No open questions yet'}
          action={
            <>
              {now ? (
                <FindQuestions project={project} />
              ) : (
                <LinkButton look="primary" href={`/projects/${project.id}/write`}>
                  Start writing
                </LinkButton>
              )}
              <AddClue project={project} />
            </>
          }
        >
          {now
            ? 'Good stories make readers wonder. An AI can read your pages and list what they leave open. All of your story is sent to it.'
            : 'Good stories make readers wonder. The questions yours raises will collect here, so you never forget to answer one.'}
        </Empty>
      </StoryPage>
    )

  // One from a story bible may not have come up on the page yet. It can't be forgotten before that.
  // One left open on purpose can't be forgotten either.
  const gap = (t: Thread) => {
    const last = lastChapter(project, t)
    return last && !t.unclear ? now - last : 0
  }
  const clue = (t: Thread) => isOpenClue(t) && !t.unclear
  const open = threads.filter(t => t.status !== 'resolved')
  const groups = [
    { title: 'Planted, and still open', list: open.filter(clue) },
    {
      title: 'You may have forgotten',
      list: open.filter(t => !clue(t) && gap(t) >= QUIET),
    },
    { title: 'Readers are wondering', list: open.filter(t => !clue(t) && gap(t) < QUIET) },
    { title: 'Answered', list: threads.filter(t => t.status === 'resolved') },
  ]

  return (
    <StoryPage project={project} tab="plot">
      {groups.map(
        g =>
          g.list.length > 0 && (
            <section key={g.title} className="mb-11">
              <h2 className="mb-3 text-lg font-bold tracking-tight">
                {g.title}
              </h2>
              <ul className="space-y-2">
                {g.list.map(t => (
                  <Question
                    key={t.id}
                    project={project}
                    thread={t}
                    now={now}
                    quiet={
                      t.status !== 'resolved' && gap(t) >= QUIET ? gap(t) : 0
                    }
                    start={t.id === picked}
                    moved={t.id === moved}
                    onMove={() => setMoved(t.id)}
                  />
                ))}
              </ul>
            </section>
          ),
      )}
      <AddClue project={project} />
    </StoryPage>
  )
}

function Question({
  project,
  thread,
  now,
  quiet,
  start,
  moved,
  onMove,
}: {
  project: Project
  thread: Thread
  now: number
  quiet: number
  start: boolean
  moved: boolean
  onMove: () => void
}) {
  const app = useApp()
  const [open, setOpen] = useState(start)
  const row = useRef<HTMLLIElement>(null)
  const chapters = chaptersOf(project)
  const done = thread.status === 'resolved'
  const touched = chaptersWith(project, thread)

  useEffect(() => {
    if (start) row.current?.scrollIntoView({ block: 'center' })
  }, [start])

  return (
    <li
      ref={row}
      className={cn(
        'rounded-lg bg-desk-soft',
        open && 'bg-raised shadow-pop',
        moved && 'rise',
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className={cn(
          'flex w-full items-center gap-4 rounded-lg px-5 py-4 text-left',
          moved && done && 'settle',
        )}
      >
        {done && <Tick className="h-5 w-5 text-good" />}
        <span className="min-w-0 flex-1">
          <span className={cn('block text-md font-semibold', done && 'text-ink-2')}>
            {thread.name}
            <AiMark made={thread.ai} className="ml-2 align-[-0.15em]" />
          </span>
          <span className="mt-0.5 block text-ink-2">{thread.question}</span>
          {thread.unclear && !done && <span className="mt-1 block text-sm font-semibold text-ink-3">Meant to be unclear</span>}
          {quiet > 0 && (
            <span className="tnum mt-1 block text-sm font-semibold text-draft">
              Not mentioned for {quiet} chapters
            </span>
          )}
        </span>
        <span aria-hidden className="flex h-5 w-40 items-center gap-[2px] max-sm:hidden">
          {Array.from({ length: now }, (_, i) => (
            <span
              key={i}
              className={cn(
                'flex-1 rounded-full',
                touched.has(i + 1)
                  ? done
                    ? 'h-4 bg-ink-3'
                    : 'h-4 bg-ink'
                  : 'h-1 bg-line-strong/60',
              )}
            />
          ))}
        </span>
        <ChevronDown
          className={cn(
            'h-5 w-5 shrink-0 text-ink-3 transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && (
        <div className="px-5 pb-5">
          <ol className="space-y-1">
            {thread.beats.map(b => (
              <li
                key={b.chapter}
                className="flex items-center justify-between gap-4 border-t border-line py-2"
              >
                <span>{b.text}</span>
                {chapters[b.chapter - 1] && (
                  <Source
                    project={project}
                    scene={chapters[b.chapter - 1].scenes[0].id}
                  />
                )}
              </li>
            ))}
          </ol>
          {(thread.note || (thread.payoff && !done)) && (
            <div className="mt-2 flex gap-3 rounded bg-pencil-wash px-4 py-3">
              <Caret className="mt-[3px]" />
              <p>
                {thread.note}
                {thread.payoff &&
                  !done &&
                  ` You plan to answer it in chapter ${thread.payoff}.`}
              </p>
            </div>
          )}
          <ClueLinks project={project} thread={thread} />
          <Origins project={project} id={thread.id} className="mt-3" />
          {!done && (
            <div className="mt-4 flex items-center justify-between gap-4 border-t border-line pt-4">
              <div>
                <p className="font-semibold">Meant to be unclear</p>
                <p className="text-sm text-ink-2">HalfWriter won’t try to answer it or call it a mistake.</p>
              </div>
              <Toggle label="Meant to be unclear" on={Boolean(thread.unclear)} onChange={on => app(library.threadUnclear({ project: project.id, id: thread.id, on }))} />
            </div>
          )}
          <Button
            className="mt-4"
            onClick={e => {
              const set = (status: Thread['status']) =>
                app(
                  library.threadSet({
                    project: project.id,
                    id: thread.id,
                    status,
                  }),
                )
              const back = () => set(thread.status)
              if (!done) burst(e.currentTarget, 'small')
              onMove()
              set(done ? 'active' : 'resolved')
              if (done) notify('Opened again', back)
              else notifyDone('Marked as answered', back)
            }}
          >
            {done ? 'Open it again' : 'Mark as answered'}
          </Button>
        </div>
      )}
    </li>
  )
}
