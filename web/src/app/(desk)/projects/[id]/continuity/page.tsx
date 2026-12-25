'use client'

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Page } from '@/components/shell/page'
import { Quoted, Source } from '@/components/story/source'
import { useIssue } from '@/components/story/useIssue'
import { Which, type Side } from '@/components/story/which'
import { Empty } from '@/components/ui/bits'
import { burst } from '@/components/ui/burst'
import { Button, LinkButton } from '@/components/ui/button'
import { Seal } from '@/components/ui/done'
import { IconButton } from '@/components/ui/tip'
import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { Caret } from '@/components/write/cowriter-bar'
import { readScene } from '@/components/write/reader'
import { desk } from '@/store/deskSlice'
import { useApp, useProject, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { wait } from '@/utils/cowriter'
import { cn, locate } from '@/utils/text'
import type { Excerpt, Issue, IssueStatus, Project } from '@/utils/types'

const outcome: Record<Exclude<IssueStatus, 'open'>, string> = {
  ignored: 'Ignored',
  intentional: 'On purpose',
  'canon-updated': 'Notes updated',
  fixed: 'Fixed',
}

export default function CheckPage() {
  const app = useApp()
  const project = useProject()!
  const settle = useIssue(project)
  const [index, setIndex] = useState(0)
  const [showSorted, setShowSorted] = useState(false)
  const checking = useStore(s => s.desk.engine === 'reading')

  const open = project.issues.filter(i => i.status === 'open')
  const sorted = project.issues.filter(i => i.status !== 'open')
  const at = Math.min(index, open.length - 1)
  const issue = open[at]

  // Settling the last one is worth a moment. Arriving to a clean page isn’t.
  const seal = useRef<HTMLSpanElement>(null)
  const before = useRef(open.length)
  useEffect(() => {
    if (before.current && !open.length) burst(seal.current)
    before.current = open.length
  }, [open.length])

  const checkAll = async () => {
    app(desk.engineSet('reading'))
    await wait(500)
    const fixed = new Set(
      project.issues.flatMap(i => readScene(project, i.now.scene).fixed),
    )
    fixed.forEach(id =>
      app(library.issueSet({ project: project.id, id, status: 'fixed' })),
    )
    app(desk.engineSet('ready'))
    const left = open.length - fixed.size
    if (left)
      notify(
        `Read your whole story. ${left} ${left === 1 ? 'thing doesn’t' : 'things don’t'} match`,
      )
    else notifyDone('Read your whole story. Everything matches')
  }

  const fix = (i: Issue) => {
    const place = locate(project, i.now.scene)
    if (!place || !place.scene.html.includes(i.now.mark)) {
      notifyOops('Those words have changed. Open the chapter to fix it')
      return
    }
    const before = place.scene.html
    const write = (html: string) =>
      app(
        library.sceneWritten({ project: project.id, scene: i.now.scene, html }),
      )
    app(
      library.snapshotTaken({
        project: project.id,
        scene: i.now.scene,
        by: 'you',
        label: 'Before a fix from Check',
        html: before,
      }),
    )
    write(before.replace(i.now.mark, i.fix))
    app(library.issueSet({ project: project.id, id: i.id, status: 'fixed' }))
    notifyDone(`Chapter ${place.chapterNo} is changed`, () => {
      write(before)
      app(library.issueSet({ project: project.id, id: i.id, status: 'open' }))
    })
  }

  return (
    <Page
      title="Check"
      lead={
        issue
          ? `I read your whole story and found ${open.length} ${open.length === 1 ? 'thing that doesn’t' : 'things that don’t'} match. You decide what’s right.`
          : undefined
      }
      className="max-w-4xl"
      actions={
        <Button onClick={checkAll} disabled={checking}>
          <RefreshCw className={cn('h-4 w-4', checking && 'animate-spin')} />
          {checking ? 'Reading' : 'Check again'}
        </Button>
      }
    >
      {issue ? (
        <>
          <div className="mb-3 flex items-center gap-1">
            <p
              className="tnum mr-auto font-semibold text-ink-2"
              aria-live="polite"
            >
              {at + 1} of {open.length}
            </p>
            <IconButton
              label="Previous"
              disabled={at === 0}
              onClick={() => setIndex(at - 1)}
            >
              <ChevronLeft />
            </IconButton>
            <IconButton
              label="Next"
              disabled={at === open.length - 1}
              onClick={() => setIndex(at + 1)}
            >
              <ChevronRight />
            </IconButton>
          </div>
          {/* Keyed, so each question arrives fresh with nothing chosen. */}
          <div key={issue.id} className="pop-in">
            <Question
              project={project}
              issue={issue}
              onFix={() => fix(issue)}
              onSettle={s => settle(issue, s)}
            />
          </div>
        </>
      ) : (
        <div className="py-10 text-center">
          <Seal ref={seal} className="mx-auto" />
          <Empty
            title="Everything matches"
            action={
              <LinkButton look="primary" href={`/projects/${project.id}/write`}>
                Keep writing
              </LinkButton>
            }
          >
            While you write, I watch for names, places and facts that don’t fit
            with earlier chapters. Anything odd will show up here.
          </Empty>
        </div>
      )}

      {sorted.length > 0 && (
        <section className="mt-14">
          <button
            type="button"
            aria-expanded={showSorted}
            onClick={() => setShowSorted(s => !s)}
            className="flex items-center gap-1.5 rounded-full font-semibold text-ink-2 hover:text-ink"
          >
            Already sorted ({sorted.length})
            <ChevronDown
              className={cn(
                'h-4 w-4 transition-transform',
                showSorted && 'rotate-180',
              )}
            />
          </button>
          {showSorted && (
            <ul className="mt-3">
              {sorted.map(i => (
                <li
                  key={i.id}
                  className="flex items-center gap-4 border-b border-line py-3"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{i.title}</span>
                    <span className="block text-sm text-ink-3">
                      {i.status !== 'open' && outcome[i.status]}
                    </span>
                  </span>
                  <Button size="sm" onClick={() => settle(i, 'open')}>
                    Bring back
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </Page>
  )
}

/** Two passages that can’t both be true. Picking one shows what would change. */
function Question({
  project,
  issue,
  onFix,
  onSettle,
}: {
  project: Project
  issue: Issue
  onFix: () => void
  onSettle: (status: IssueStatus) => void
}) {
  const [right, setRight] = useState<Side | null>(null)
  const later = locate(project, issue.now.scene)?.chapterNo
  const passage = (excerpt: Excerpt) => ({
    label: `Chapter ${locate(project, excerpt.scene)?.chapterNo ?? ''} is right: ${excerpt.mark}`,
    head: (
      <Source
        project={project}
        scene={excerpt.scene}
        text={excerpt.mark}
        className="relative z-10"
      />
    ),
    body: <Quoted excerpt={excerpt} className="text-lg leading-relaxed" />,
  })

  return (
    <article>
      <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
        {issue.title}
      </h2>
      <p className="mt-2 max-w-[62ch] text-md text-ink-2">{issue.why}</p>

      <p className="mt-7 font-semibold">Which one is right?</p>
      <Which
        className="mt-3"
        value={right}
        onPick={setRight}
        passages={{ earlier: passage(issue.earlier), now: passage(issue.now) }}
      />

      {right && (
        <div className="pop-in mt-3 flex flex-wrap items-center gap-x-6 gap-y-4 rounded-xl bg-pencil-wash p-5">
          <div className="flex min-w-0 flex-1 basis-72 gap-4">
            <Caret className="mt-[3px]" />
            <p className="text-md">
              {right === 'earlier'
                ? `Then I can change chapter ${later} to say: `
                : 'Then I’ll remember this from now on: '}
              <span className="in-pencil font-semibold">
                {right === 'earlier' ? issue.fix : issue.canon}
              </span>
            </p>
          </div>
          <Button
            look="cowriter"
            onClick={() =>
              right === 'earlier' ? onFix() : onSettle('canon-updated')
            }
          >
            {right === 'earlier' ? 'Change it' : 'Remember it'}
          </Button>
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={() => onSettle('intentional')}>
          Both, it’s on purpose
        </Button>
        <Button look="quiet" onClick={() => onSettle('ignored')}>
          Ignore this
        </Button>
      </div>
    </article>
  )
}
