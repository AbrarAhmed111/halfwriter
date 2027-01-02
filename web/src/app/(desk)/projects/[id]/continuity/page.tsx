'use client'

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Square,
} from 'lucide-react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { stands } from '@/check/conflicts'
import { canReadLess, checkStory, isSameProse, stopCheck, touched } from '@/check/run'
import { CheckTabs, useCheckView } from '@/components/review/tabs'
import { ConnectButton } from '@/components/settings/connect-button'
import { SampleButton } from '@/components/sample/button'
import { Page } from '@/components/shell/page'
import { AiMark } from '@/components/ui/ai-mark'
import { NoteLink } from '@/components/story/note-link'
import { Quoted, Source } from '@/components/story/source'
import { useIssue } from '@/components/story/useIssue'
import { Which, type Side } from '@/components/story/which'
import { Empty } from '@/components/ui/bits'
import { ClashExample, Example } from '@/components/ui/example'
import { burst } from '@/components/ui/burst'
import { Button, LinkButton } from '@/components/ui/button'
import { Seal } from '@/components/ui/done'
import { IconButton } from '@/components/ui/tip'
import { notifyDone, notifyOops } from '@/components/ui/toast'
import { Caret } from '@/components/write/cowriter-bar'
import { anyConnected } from '@/store/aisSlice'
import { useApp, useProject, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { ago, cn, escape, locate, projectWords } from '@/utils/text'
import type { Excerpt, Issue, IssueStatus, Project } from '@/utils/types'

const outcome: Record<Exclude<IssueStatus, 'open'>, string> = {
  ignored: 'Ignored',
  intentional: 'On purpose',
  'canon-updated': 'Notes updated',
  fixed: 'Fixed',
}

// None of these is needed to show the first tab, so they follow right after it.
const loadKnowledge = () => import('@/components/review/knowledge')
const loadOpinion = () => import('@/components/review/opinion')
const loadRepeats = () => import('@/components/review/repetition')
const loadPace = () => import('@/components/review/pacing')
const views = {
  knowledge: dynamic(loadKnowledge, { loading: Opening }),
  opinion: dynamic(loadOpinion, { loading: Opening }),
  repetition: dynamic(loadRepeats, { loading: Opening }),
  pacing: dynamic(loadPace, { loading: Opening }),
}

function Opening() {
  return <Page title="Check" className="max-w-4xl" tabs={<CheckTabs />}>{null}</Page>
}

export default function CheckPage() {
  const project = useProject()!
  const view = useCheckView()
  // Said in the address, so connecting an AI later doesn't change the page under the writer.
  useEffect(() => {
    const url = new URL(location.href)
    if (url.searchParams.get('view')) return
    url.searchParams.set('view', view)
    window.history.replaceState(null, '', url)
  }, [view])
  useEffect(() => {
    const timer = setTimeout(() => void Promise.all([loadKnowledge(), loadOpinion(), loadRepeats(), loadPace()]).catch(() => {}), 300)
    return () => clearTimeout(timer)
  }, [])
  if (view === 'contradictions') return <Contradictions />
  const View = views[view]
  return <View project={project} />
}

function Contradictions() {
  const app = useApp()
  const project = useProject()!
  const settle = useIssue(project)
  const asked = useSearchParams().get('issue')
  // Opens on the one that was asked for, and goes on from there.
  const [index, setIndex] = useState(() => Math.max(0, project.issues.filter(i => i.status === 'open').findIndex(i => i.id === asked)))
  const [showSorted, setShowSorted] = useState(false)
  const check = useStore(s => s.desk.checks[project.id])
  const connected = useStore(s => anyConnected(s.ais))
  const { checked } = project
  const changed = useMemo(() => Boolean(checked && !isSameProse(checked.stamp, project)), [checked, project])
  const less = useMemo(() => changed && canReadLess(project), [changed, project])
  const scenes = useMemo(() => (less ? touched(project).length : 0), [less, project])
  const written = projectWords(project) > 0

  const open = project.issues.filter(i => i.status === 'open')
  const sorted = project.issues.filter(i => i.status !== 'open')
  const at = Math.min(index, open.length - 1)
  const issue = open[at]

  // A note that was changed since no longer goes against the page.
  const over = open.filter(i => i.note && !stands(project, i)).map(i => i.id).join(' ')
  useEffect(() => {
    if (over) over.split(' ').forEach(id => app(library.issueSet({ project: project.id, id, status: 'fixed' })))
  }, [app, over, project.id])

  // Settling the last one is worth a moment. Arriving to a clean page isn’t.
  const seal = useRef<HTMLSpanElement>(null)
  const before = useRef(open.length)
  useEffect(() => {
    if (before.current && !open.length) burst(seal.current)
    before.current = open.length
  }, [open.length])

  const fix = (i: Issue) => {
    const place = locate(project, i.now.scene)
    const mark = escape(i.now.mark)
    if (!place || !place.scene.html.includes(mark)) {
      notifyOops('I can’t change those words from here. Open the chapter to fix it')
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
    write(before.replace(mark, () => escape(i.fix)))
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
          ? `HalfWriter found ${open.length} ${open.length === 1 ? 'thing that doesn’t' : 'things that don’t'} match. It can be wrong, so you decide what’s right.`
          : undefined
      }
      className="max-w-4xl"
      tabs={<CheckTabs />}
      actions={
        check ? (
          <Button onClick={() => stopCheck(project.id)}>
            <Square className="h-3 w-3 fill-current" /> Stop
          </Button>
        ) : (
          connected && written && (issue || checked) && (
            <Button onClick={() => checkStory(project.id, { changed: less })}>
              <RefreshCw className="h-4 w-4" /> {less ? 'Check what changed' : 'Check again'}
            </Button>
          )
        )
      }
    >
      {check && (
        <p role="status" className="mb-8 flex items-center gap-3 rounded-xl bg-pencil-wash px-5 py-4 font-medium">
          <Caret busy />
          {check.total > 1
            ? `Reading your story, part ${check.done + 1} of ${check.total}. You can keep writing.`
            : 'Reading your story. You can keep writing.'}
        </p>
      )}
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
      ) : check ? null : !written ? (
        <Empty
          title="Nothing to check yet"
          action={
            <LinkButton look="primary" href={`/projects/${project.id}/write`}>
              Start writing
            </LinkButton>
          }
        >
          Once there is something on the page, HalfWriter can look for things that don’t match.
        </Empty>
      ) : !connected ? (
        <Empty
          title="Connect an AI to check your story"
          action={
            <>
              <ConnectButton />
              <SampleButton page="continuity" />
            </>
          }
        >
          It reads your whole story and shows you what can’t both be true.
        </Empty>
      ) : !checked || changed ? (
        <Empty
          title={checked ? 'Your story has changed' : 'Look for things that don’t match'}
          action={
            <>
              <Button look="cowriter" onClick={() => checkStory(project.id, { changed: less })}>
                {less ? 'Check what changed' : 'Check my story'}
              </Button>
              {less && <Button look="quiet" onClick={() => checkStory(project.id)}>Read all of it again</Button>}
            </>
          }
        >
          {checked
            ? `Nothing is waiting from the check ${ago(checked.at)}, but the text is different now.${less ? ` ${scenes === 1 ? 'One scene is' : `${scenes} scenes are`} new or changed. Those are held against the pages and notes they may touch, which costs far less than reading everything.` : ''}`
            : 'HalfWriter reads every chapter and shows you what can’t both be true. All of your story is sent to the AI you connected.'}
        </Empty>
      ) : (
        <div className="py-10 text-center">
          <Seal ref={seal} className="mx-auto" />
          <Empty
            title={sorted.length ? 'All sorted' : 'Nothing stood out'}
            action={
              <LinkButton look="primary" href={`/projects/${project.id}/write`}>
                Keep writing
              </LinkButton>
            }
          >
            HalfWriter read the whole story {ago(checked.at)}. It can miss things.
            {checked.lost
              ? ` It also noticed ${checked.lost} ${checked.lost === 1 ? 'thing' : 'things'} I couldn’t find in your text. Check again to retry.`
              : ''}
          </Empty>
        </div>
      )}

      {!issue && !check && !checked && (
        <Example>
          <ClashExample />
        </Example>
      )}

      {sorted.length > 0 && (
        <section className="mt-14">
          <button
            type="button"
            aria-expanded={showSorted}
            onClick={() => setShowSorted(s => !s)}
            className="tap flex items-center gap-1.5 rounded-full font-semibold text-ink-2 hover:text-ink"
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
  const { note } = issue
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
        <AiMark made={issue.ai} className="ml-2 inline-flex align-middle" />
      </h2>
      <p className="mt-2 max-w-[62ch] text-md text-ink-2">{issue.why}</p>

      <p className="mt-7 font-semibold">Which one is right?</p>
      <Which
        className="mt-3"
        value={right}
        onPick={setRight}
        passages={{
          earlier: note
            ? {
                label: `Your notes are right: ${issue.earlier.mark}`,
                head: <NoteLink project={project} note={note} className="relative z-10" />,
                body: <Quoted excerpt={issue.earlier} className="text-lg leading-relaxed" />,
              }
            : passage(issue.earlier),
          now: passage(issue.now),
        }}
      />

      {right === 'now' && note && (
        <div className="pop-in mt-3 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-pencil-wash p-5">
          <p className="min-w-0 flex-1 basis-72 text-md">Then your notes should change. Once they do, this goes away by itself.</p>
          <NoteLink project={project} note={note} className="h-10 bg-raised px-4" />
        </div>
      )}
      {right && !(right === 'now' && note) && (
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
