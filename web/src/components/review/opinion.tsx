'use client'

import { Square } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { Page } from '@/components/shell/page'
import { Quoted, Source } from '@/components/story/source'
import { AiMark } from '@/components/ui/ai-mark'
import { Empty, Segmented, Switch } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { KindTag } from '@/components/ui/kind-tag'
import { notify, notifyDone } from '@/components/ui/toast'
import { Caret } from '@/components/write/cowriter-bar'
import { newClue } from '@/review/clues'
import { progressKey, reviewBook, setFinished, stands, stopReview, turnsLeft, unreadIn } from '@/review/run'
import type { Area, Finding, Standing } from '@/review/types'
import { anyConnected } from '@/store/aisSlice'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { ago, firstName, locate, projectWords, scenesOf, toParagraphs } from '@/utils/text'
import type { Project } from '@/utils/types'
import { Sorted } from './sorted'
import { CheckTabs } from './tabs'
import { useThread } from './useThread'

const areas: { id: Area; label: string }[] = [
  { id: 'voice', label: 'Voices' },
  { id: 'dialogue', label: 'Dialogue' },
  { id: 'plot', label: 'Plot' },
  { id: 'telling', label: 'Show or tell' },
  { id: 'pacing', label: 'Pacing' },
]
const nameOf = (area: Area) => areas.find(a => a.id === area)!.label
const outcome: Record<Exclude<Standing, 'open'>, string> = { meant: 'On purpose', ignored: 'Ignored', gone: 'Followed as a clue' }

export default function Opinion({ project }: { project: Project }) {
  const app = useApp()
  const connected = useStore(s => anyConnected(s.ais))
  const reading = useStore(s => s.desk.checks[progressKey(project.id)])
  const ais = useStore(s => s.ais)
  const prefs = useStore(s => s.desk.prefs)
  const [area, setArea] = useState<Area | 'all'>('all')
  const { review } = project
  const written = projectWords(project) > 0
  const unread = useMemo(() => unreadIn(project), [project])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- How much is sent at once depends on the AI.
  const requests = useMemo(() => (unread.length ? turnsLeft(project).length : 0), [project, unread, ais, prefs])

  const order = useMemo(() => new Map(scenesOf(project).map((s, i) => [s.id, i])), [project])
  const { open, moved, sorted } = useMemo(() => {
    const all = review?.findings ?? []
    const waiting = all.filter(f => f.status === 'open')
    const open = waiting.filter(f => stands(project, f)).sort((a, b) => order.get(a.at.scene)! - order.get(b.at.scene)!)
    return { open, moved: waiting.length - open.length, sorted: all.filter(f => f.status !== 'open') }
  }, [review?.findings, project, order])
  const shown = area === 'all' ? open : open.filter(f => f.area === area)

  // Read at the time, because more may have been found meanwhile.
  const put = (id: string, status: Standing) =>
    app((dispatch, getState) => {
      const findings = getState().library.projects[project.id]?.review?.findings ?? []
      dispatch(library.reviewSet({ project: project.id, change: { findings: findings.map(f => (f.id === id ? { ...f, status } : f)) } }))
    })
  const settle = (f: Finding, status: 'meant' | 'ignored') => {
    put(f.id, status)
    const back = () => put(f.id, 'open')
    if (status === 'meant') notifyDone('Got it, that’s on purpose', back)
    else notify('Okay, I won’t bring it up again', back)
  }

  const howMuch = `${unread.length === 1 ? 'One scene' : `${unread.length} scenes`}, about ${requests} ${requests === 1 ? 'request' : 'requests'} to your AI`
  const finished = (
    <Switch
      on={Boolean(review?.finished)}
      onChange={on => setFinished(project, on)}
      label="This book has its ending"
      hint="Then your co-writer also says what was left open. Until then, it takes for granted that you’ll get to it."
    />
  )

  return (
    <Page
      title="Check"
      lead={open.length ? 'What an editor would say about your book. It can be wrong, and nothing here changes your story.' : undefined}
      className="max-w-4xl"
      tabs={<CheckTabs />}
      actions={
        reading ? (
          <Button onClick={() => stopReview(project.id)}><Square className="h-3 w-3 fill-current" /> Stop</Button>
        ) : connected && review?.at && !unread.length ? (
          <Button onClick={() => void reviewBook(project.id, { everything: true })}>Read it all again</Button>
        ) : undefined
      }
    >
      {reading && (
        <p role="status" className="mb-8 flex items-center gap-3 rounded-xl bg-pencil-wash px-5 py-4 font-medium">
          <Caret busy />
          {reading.total > 1 ? `Reading your book, part ${reading.done + 1} of ${reading.total}. You can keep writing.` : 'Reading your book. You can keep writing.'}
        </p>
      )}
      {!written ? (
        <Empty title="Nothing to read yet" action={<LinkButton look="primary" href={`/projects/${project.id}/write`}>Start writing</LinkButton>}>
          Once there is something on the page, your co-writer can tell you how it reads.
        </Empty>
      ) : !connected && !review?.at ? (
        <Empty title="Connect an AI to hear what it thinks" action={<LinkButton look="primary" href="/settings">Open Settings</LinkButton>}>
          It reads your book as an editor would: voices, dialogue, plot, pacing, and where you tell instead of show.
        </Empty>
      ) : !review?.at && !open.length ? (
        !reading && (
          <>
            <Empty title="Have your book read by an editor" action={<Button look="cowriter" onClick={() => void reviewBook(project.id)}>Read my book</Button>}>
              Your co-writer reads every chapter in order, and tells you what works and what may not. All of your story is sent to the AI you connected.
              <span className="tnum mt-3 block text-base text-ink-3">{howMuch}</span>
            </Empty>
            <div className="mx-auto max-w-lg">{finished}</div>
          </>
        )
      ) : (
        <>
          {!reading && unread.length > 0 && (
            <div className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl bg-desk-soft px-5 py-4">
              <p className="min-w-0 flex-1 basis-64">
                <span className="font-semibold">Some of your book hasn’t been read as it is now.</span>
                <span className="tnum block text-ink-2">{howMuch}. The rest is remembered.</span>
              </p>
              {connected
                ? <Button look="cowriter" onClick={() => void reviewBook(project.id)}>Read what’s new</Button>
                : <LinkButton href="/settings">Connect an AI</LinkButton>}
            </div>
          )}
          {open.length > 0 && (
            <div className="no-scroll -mx-5 mb-2 overflow-x-auto px-5">
              <Segmented
                label="What it is about"
                className="w-max"
                value={area}
                onChange={setArea}
                options={[{ id: 'all' as const, label: `All ${open.length}` }, ...areas.map(a => ({ ...a, label: `${a.label} ${open.filter(f => f.area === a.id).length}` }))]}
              />
            </div>
          )}
          {shown.length > 0 ? (
            <ul className="divide-y divide-line">
              {shown.map(f => <Card key={f.id} project={project} finding={f} onSettle={s => settle(f, s)} onFollow={() => put(f.id, 'gone')} onBack={() => put(f.id, 'open')} />)}
            </ul>
          ) : open.length ? (
            <p className="mt-8 text-ink-2">Nothing about this.</p>
          ) : (
            !reading && !unread.length && <Empty title={sorted.length ? 'All sorted' : 'Nothing to say'}>Your co-writer read the whole book {ago(review!.at!)}. It can miss things.</Empty>
          )}
          {!reading && (Boolean(review?.lost) || moved > 0) && (
            <p className="mt-6 text-sm text-ink-3">
              {[
                review?.lost && `${review.lost} more ${review.lost === 1 ? 'thing was' : 'things were'} left out, because the words quoted aren’t in your text.`,
                moved > 0 && `${moved} ${moved === 1 ? 'was' : 'were'} about words you’ve changed since.`,
              ].filter(Boolean).join(' ')}
            </p>
          )}
          <div className="mt-10 max-w-lg">{finished}</div>
          <Sorted title="Already sorted" count={sorted.length}>
            {sorted.map(f => (
              <li key={f.id} className="flex items-center gap-4 border-b border-line py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{f.text}</span>
                  <span className="block text-sm text-ink-3">{f.status !== 'open' && outcome[f.status]}</span>
                </span>
                <Button size="sm" onClick={() => put(f.id, 'open')}>Bring back</Button>
              </li>
            ))}
          </Sorted>
        </>
      )}
    </Page>
  )
}

function Card({ project, finding, onSettle, onFollow, onBack }: {
  project: Project
  finding: Finding
  onSettle: (status: 'meant' | 'ignored') => void
  onFollow: () => void
  onBack: () => void
}) {
  const router = useRouter()
  const putThread = useThread(project.id)
  const { at, against, area, kind, idea, loose } = finding
  const who = project.entities.find(e => e.id === finding.who)
  const edit = () => {
    const paragraphs = toParagraphs(locate(project, at.scene)?.scene.html ?? '')
    // The passage as it was found first, in case the same words come twice.
    const exact = paragraphs.findIndex(p => p.includes(at.mark) && p.includes(at.before.replace(/^…/, '') + at.mark))
    const n = exact < 0 ? paragraphs.findIndex(p => p.includes(at.mark)) : exact
    router.push(`/projects/${project.id}/edit?scene=${encodeURIComponent(at.scene)}&from=${n}&to=${n}`)
  }
  const follow = () => {
    const undo = putThread(newClue(at.mark.slice(0, 80), { scene: at.scene, quote: at.mark }, finding.text))
    onFollow()
    notifyDone('You’ll find it under Story, Plot', () => (undo(), onBack()))
  }
  return (
    <li className="py-6">
      <p className="flex flex-wrap items-center gap-3 font-semibold">
        {nameOf(area)}{who && `: ${firstName(who.name)}`} <KindTag kind={kind} />
        {loose && <span className="font-normal text-ink-3">Left open</span>}
        <AiMark made={finding.ai} />
        <Source project={project} scene={at.scene} text={at.mark} className="ml-auto" />
      </p>
      <Quoted excerpt={at} className="mt-3 border-l-2 border-line-strong pl-4 text-ink-2" />
      {against && (
        <div className="mt-3 border-l-2 border-line pl-4">
          <p className="mb-1 flex items-center gap-3 text-sm font-semibold text-ink-3">Compared with <Source project={project} scene={against.scene} text={against.mark} /></p>
          <Quoted excerpt={against} className="text-ink-2" />
        </div>
      )}
      <p className="mt-3 max-w-[70ch] text-md">{finding.text}</p>
      {idea && <p className="mt-2 max-w-[70ch] text-ink-2"><span className="font-semibold">To think about:</span> {idea}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {kind !== 'good' && <Button size="sm" onClick={edit}>Edit this part</Button>}
        {loose && <Button size="sm" onClick={follow}>Follow as a clue</Button>}
        {kind !== 'good' && <Button size="sm" onClick={() => onSettle('meant')}>It’s on purpose</Button>}
        <Button size="sm" look="quiet" onClick={() => onSettle('ignored')}>{kind === 'good' ? 'Put away' : 'Ignore this'}</Button>
      </div>
    </li>
  )
}
