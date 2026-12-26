'use client'

import { ChevronDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { isPlain } from '@/bible/compare'
import { approve, goOn, reject, reopen, sectionsFor, stopImport } from '@/bible/run'
import { placeOf } from '@/bible/source'
import type { BibleImport, Category, Proposal } from '@/bible/types'
import { AiMark } from '@/components/ui/ai-mark'
import { Progress } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { Seal } from '@/components/ui/done'
import { useStore } from '@/store/hooks'
import type { ImportRun } from '@/store/importSlice'
import { cn, num } from '@/utils/text'
import type { Project } from '@/utils/types'
import { ProposalCard } from './card'
import { categories, kindOf, titleOf } from './words'

/** Cards on the page at first, and added at a time. */
const MOST = 25
const steps = ['Bring it in', 'Read', 'Compare', 'You decide', 'Saved'] as const

export function Steps({ at }: { at: number }) {
  return (
    <ol aria-label="Steps" className="mb-8 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
      {steps.map((s, i) => (
        <li key={s} aria-current={i === at ? 'step' : undefined} className={cn('tnum', i === at ? 'text-ink' : i < at ? 'text-good' : 'text-ink-3')}>
          {i + 1}. {s}
        </li>
      ))}
    </ol>
  )
}

const doing: Record<ImportRun['step'], string> = {
  read: 'Reading your story bible', match: 'Putting the pieces together', compare: 'Comparing it with your story',
}

/** What the co-writer is doing with it, or why it stopped. */
function Working({ doc, run }: { doc: BibleImport; run?: ImportRun }) {
  const part = run && { read: 0, match: 0.5, compare: 0.55 }[run.step]
  const whole = run ? part! + (run.total ? run.done / run.total : 0) * { read: 0.5, match: 0.05, compare: 0.45 }[run.step] : 0
  if (run?.busy)
    return (
      <section className="rounded-2xl bg-pencil-wash p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div role="status">
            <p className="flex items-center gap-2 text-lg font-semibold">{doing[run.step]} <AiMark made={run.ai} /></p>
            <p className="tnum text-ink-2">
              {run.step !== 'match' && run.total > 0 && `${num(run.done)} of ${num(run.total)} ${run.step === 'read' ? 'sections' : 'things'}`}
            </p>
          </div>
          <Button onClick={() => stopImport(doc.id)}>Stop</Button>
        </div>
        <Progress value={whole} label="How much is done" className="mt-4" />
        <p className="mt-4 text-ink-2">You can go on writing. This carries on while HalfWriter is open.</p>
      </section>
    )
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-draft-wash p-6">
      <div>
        <p className="text-lg font-semibold">It isn’t finished yet</p>
        <p role={run?.problem ? 'alert' : undefined}>{run?.problem ?? 'What is done so far is kept.'}</p>
      </div>
      <Button look="primary" onClick={() => void goOn(doc.id)}>Go on</Button>
    </section>
  )
}

type Filter = 'all' | 'answer' | Category

export function Review({ project, doc }: { project: Project; doc: BibleImport }) {
  const run = useStore(s => s.imports.runs[doc.id])
  const unsaved = useStore(s => s.imports.unsaved[doc.id])
  const [filter, setFilter] = useState<Filter>('all')
  const [most, setMost] = useState(MOST)
  const facts = useMemo(() => new Map(doc.work.facts.map(f => [f.id, f])), [doc.work.facts])
  const sections = useMemo(() => sectionsFor({ id: doc.id, source: doc.source }), [doc.id, doc.source])

  const asks = (p: Proposal) => p.verdict === 'conflict' || p.verdict === 'unsure' || Boolean(p.ask)
  const open = useMemo(() => {
    const rank = (p: Proposal) => (p.verdict === 'conflict' ? 0 : asks(p) ? 1 : 2)
    const place = (p: Proposal) => categories.findIndex(c => c.id === p.category)
    return doc.proposals
      .filter(p => p.state === 'waiting' && p.verdict !== 'same')
      .sort((a, b) => rank(a) - rank(b) || place(a) - place(b) || a.name.localeCompare(b.name))
  }, [doc.proposals])
  const same = doc.proposals.filter(p => p.verdict === 'same')
  const answered = doc.proposals.filter(p => p.state !== 'waiting')
  const failed = Object.entries(doc.work.read).filter(([, how]) => how === 'failed').map(([id]) => id)

  // The last one of a group was just answered, so there is nothing left to show under it.
  const left = open.filter(p => filter === 'all' || (filter === 'answer' ? asks(p) : p.category === filter))
  const at: Filter = left.length ? filter : 'all'
  const list = left.length ? left : open
  const plain = list.filter(p => isPlain(project, p)).map(p => p.id)
  const working = run?.busy || doc.status === 'working'
  const finished = !working && !open.length
  const pick = (next: Filter) => {
    setFilter(next)
    setMost(MOST)
  }
  const count = (of: (p: Proposal) => boolean) => open.filter(of).length
  const filters: { id: Filter; name: string; count: number }[] = [
    { id: 'all' as const, name: 'All', count: open.length },
    { id: 'answer' as const, name: 'Needs your answer', count: count(asks) },
    ...categories.map(c => ({ ...c, count: count(p => p.category === c.id) })),
  ].filter(f => f.count > 0)

  const report = [
    [count(p => p.verdict === 'new'), 'new'],
    [count(p => p.verdict === 'detail'), 'add detail'],
    [count(p => p.verdict === 'updated'), 'updated'],
    [count(p => p.verdict === 'conflict'), 'contradict your story'],
    [count(p => p.verdict === 'unsure'), 'not clear'],
    [same.length + (doc.work.skipped ?? 0), 'already there'],
  ] as const

  return (
    <>
      <Steps at={finished ? 5 : !working ? 3 : run?.step === 'read' || !run ? 1 : 2} />
      {unsaved && (
        <p role="alert" className="mb-6 rounded-lg bg-draft-wash px-5 py-4">
          I couldn’t save this import yet, so keep this page open. I’m trying again.
        </p>
      )}
      {working && <Working doc={doc} run={run} />}
      {finished && <Finished project={project} doc={doc} />}

      {!run?.busy && failed.length > 0 && (
        <section className="mt-6 rounded-2xl bg-draft-wash p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="font-semibold">
              {failed.length === 1 ? 'One section' : `${failed.length} sections`} couldn’t be read completely
            </p>
            <Button onClick={() => void goOn(doc.id, { again: true })}>Try again</Button>
          </div>
          <ul className="mt-2 list-inside list-disc text-ink-2">
            {failed.slice(0, 8).map(id => <li key={id}>{placeOf(sections.get(id))}</li>)}
            {failed.length > 8 && <li>and {failed.length - 8} more</li>}
          </ul>
        </section>
      )}

      {!run?.busy && open.length > 0 && (
        <>
          <ul className={cn('tnum flex flex-wrap gap-x-6 gap-y-1 text-md', (working || failed.length > 0) && 'mt-8')}>
            {report.filter(([n]) => n > 0).map(([n, what]) => (
              <li key={what}><span className="font-bold">{num(n)}</span> <span className="text-ink-2">{what}</span></li>
            ))}
          </ul>
          <div className="no-scroll -mx-5 mt-5 flex gap-1.5 overflow-x-auto px-5 py-1" role="group" aria-label="Show">
            {filters.map(f => (
              <button
                key={f.id}
                type="button"
                aria-pressed={f.id === at}
                onClick={() => pick(f.id)}
                className={cn(
                  'tnum h-9 shrink-0 rounded-full px-3.5 font-semibold text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink',
                  f.id === at && 'bg-key-wash text-ink hover:bg-key-wash',
                )}
              >
                {f.name} <span className="text-ink-3">{f.count}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button look="primary" disabled={!plain.length} onClick={() => approve(doc.id, plain)}>
              Approve {at === 'all' ? 'all' : 'these'} {plain.length > 0 && plain.length}
            </Button>
            <Button onClick={() => reject(doc.id, list.map(p => p.id))}>
              Reject {at === 'all' ? 'all' : 'these'} {list.length}
            </Button>
            {plain.length < list.length && (
              <p className="text-sm text-ink-3">
                {list.length - plain.length} {list.length - plain.length === 1 ? 'needs' : 'need'} a closer look, so approve {list.length - plain.length === 1 ? 'it' : 'those'} one by one.
              </p>
            )}
          </div>
          <ul className="mt-6 space-y-4">
            {list.slice(0, most).map(p => (
              <ProposalCard key={p.id} project={project} doc={doc.id} proposal={p} facts={facts} sections={sections} />
            ))}
          </ul>
          {list.length > most && (
            <Button className="mt-4" onClick={() => setMost(m => m + MOST)}>Show {Math.min(MOST, list.length - most)} more</Button>
          )}
        </>
      )}

      {!run?.busy && (
        <div className="mt-10">
          <More title="Your answers" list={answered} doc={doc} />
          <More title="Already in your story" list={same} doc={doc} />
        </div>
      )}
    </>
  )
}

/** Everything was answered. Says what became of it, and whether the story’s memory has caught up. */
function Finished({ project, doc }: { project: Project; doc: BibleImport }) {
  const indexing = useStore(s => s.memory.indexing[project.id])
  const approved = doc.proposals.filter(p => p.state === 'approved').length
  const rejected = doc.proposals.filter(p => p.state === 'rejected').length
  return (
    <section>
      <Seal className="mb-4" />
      <h2 className="text-2xl font-bold tracking-tight">
        {approved ? `${num(approved)} ${approved === 1 ? 'change is' : 'changes are'} in your story` : 'Your story stays as it is'}
      </h2>
      <p className="mt-2 max-w-[60ch] text-md text-ink-2">
        {approved
          ? `Your co-writer knows ${approved === 1 ? 'it' : 'them'} from now on. Each one remembers which part of “${doc.name}” it came from.`
          : doc.work.facts.length ? 'There is nothing in it left to add.' : 'I found nothing about your story in it.'}
        {rejected > 0 && ` You turned down ${num(rejected)}.`}
      </p>
      {indexing?.busy && (
        <p role="status" className="tnum mt-2 text-sm text-ink-3">Making it searchable by meaning, {num(indexing.done)} of {num(indexing.total)}</p>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <LinkButton look="primary" href={`/projects/${project.id}/bible`}>See your story</LinkButton>
        <LinkButton href={`/projects/${project.id}/import`}>Bring in another</LinkButton>
      </div>
    </section>
  )
}

function More({ title, list, doc }: { title: string; list: Proposal[]; doc: BibleImport }) {
  const [open, setOpen] = useState(false)
  if (!list.length) return null
  return (
    <section className="border-t border-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="flex w-full items-center justify-between py-4 text-left font-semibold">
        <span className="tnum">{title} <span className="text-ink-3">{list.length}</span></span>
        <ChevronDown className={cn('h-5 w-5 text-ink-3 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="pb-4">
          {list.map(p => (
            <li key={p.id} className="flex items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{titleOf(p)}</span> {titleOf(p) !== kindOf(p) && <span className="text-sm text-ink-3">{kindOf(p)}</span>}
                {!['entry', 'bond'].includes(p.kind) && <span className="block truncate text-sm text-ink-2">{String(p.after.text ?? p.before.text ?? '')}</span>}
              </span>
              {p.state !== 'waiting' && (
                <span className={cn('text-sm font-semibold', p.state === 'approved' ? 'text-good' : 'text-ink-3')}>
                  {p.state === 'approved' ? (p.edited ? 'Approved, edited by you' : 'Approved') : 'Rejected'}
                </span>
              )}
              {p.state === 'rejected' && <Button size="sm" look="quiet" onClick={() => reopen(doc.id, [p.id])}>Look again</Button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
