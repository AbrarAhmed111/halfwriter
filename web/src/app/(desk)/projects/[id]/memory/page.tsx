'use client'

import { Search } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { LastRead } from '@/components/story/last-read'
import { Block } from '@/components/story/parts'
import { whereIs } from '@/components/story/refs'
import { Source } from '@/components/story/source'
import { StoryPage } from '@/components/story/story-page'
import { Progress, Switch } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { notifyDone, notifyOops } from '@/components/ui/toast'
import { remember, rememberTalk, type Chunk, type ChunkKind } from '@/memory/chunks'
import { embedderFor } from '@/memory/embedders'
import { findWords, ready } from '@/memory/search'
import { summarise, wantSummary } from '@/memory/summaries'
import { useApp, usePrefs, useProject, useStore } from '@/store/hooks'
import { desk } from '@/store/deskSlice'
import { library } from '@/store/librarySlice'
import { aiOf } from '@/utils/ais'
import type { Run } from '@/store/memorySlice'
import { cn, num } from '@/utils/text'
import type { Project, Talk } from '@/utils/types'
import { WriterError } from '@/utils/writer'

const none: never[] = []
const noTalks: Talk[] = []
const MOST = 40

const groups: { id: string; label: string; kinds: ChunkKind[] }[] = [
  { id: 'all', label: 'Everything', kinds: [] },
  { id: 'text', label: 'Your chapters', kinds: ['prose', 'summary'] },
  { id: 'people', label: 'People', kinds: ['person', 'bond'] },
  { id: 'world', label: 'World', kinds: ['place', 'thing', 'group', 'rule', 'fact'] },
  { id: 'plot', label: 'Plot and plan', kinds: ['event', 'plan', 'secret', 'question', 'decision', 'overview'] },
  { id: 'talks', label: 'Conversations', kinds: ['talk'] },
]
const names: Record<ChunkKind, string> = {
  prose: 'From the page', summary: 'Chapter summary', person: 'Person', place: 'Place', thing: 'Thing', group: 'Group',
  rule: 'Rule of this world', fact: 'Worth remembering', bond: 'Relationship', event: 'Event', plan: 'Planned',
  secret: 'Secret', question: 'Open question', decision: 'Decision', style: 'Your style', overview: 'The whole story',
  talk: 'Conversation',
}

/** Everything the story remembers, and what the co-writer took from it. */
export default function MemoryPage() {
  const project = useProject()!
  const talks = useStore(s => s.memory.talks[project.id] ?? noTalks)
  const runs = useStore(s => s.memory.runs[project.id] ?? (none as Run[]))
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('all')

  // A long book takes a moment the first time. The page opens at once and fills in when it is ready.
  const [read, setRead] = useState<Project | null>(null)
  useEffect(() => {
    let here = true
    ready(project).then(() => here && setRead(project))
    return () => void (here = false)
  }, [project])
  const chunks = useMemo(
    () => (read ? [...remember(read).chunks, ...talks.flatMap(t => rememberTalk(t, read.entities))] : []),
    [read, talks],
  )
  const shown = useMemo(() => {
    const kinds = groups.find(g => g.id === group)!.kinds
    const mine = kinds.length ? chunks.filter(c => kinds.includes(c.kind)) : chunks
    return query.trim() ? findWords(mine, query, 200).map(f => f.chunk) : group === 'all' ? [] : mine
  }, [chunks, group, query])

  return (
    <StoryPage project={project} tab="memory">
      <label className="flex items-center gap-3 rounded-xl border border-line bg-raised px-4 focus-within:border-pencil focus-within:ring-4 focus-within:ring-pencil/10">
        <Search className="h-5 w-5 shrink-0 text-ink-3" />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label="Search everything your story remembers"
          placeholder="Search everything your story remembers"
          className="h-12 min-w-0 flex-1 bg-transparent text-md placeholder:text-ink-3 focus:outline-none"
        />
      </label>
      <div className="no-scroll -mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5 py-1">
        {groups.map(g => (
          <button
            key={g.id}
            type="button"
            aria-pressed={g.id === group}
            onClick={() => setGroup(g.id)}
            className={cn(
              'h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold text-ink-2 hover:bg-ink/[0.05] hover:text-ink',
              g.id === group && 'bg-key-wash text-ink hover:bg-key-wash',
            )}
          >
            {g.label}
          </button>
        ))}
      </div>
      {(query.trim() || group !== 'all') && (
        <ul className="mb-12 mt-2" aria-live="polite">
          {shown.slice(0, MOST).map(c => (
            <Found key={c.id} chunk={c} />
          ))}
          {!shown.length && <li className="py-6 text-ink-2">{read ? 'Nothing about that yet.' : 'Reading your story…'}</li>}
          {shown.length > MOST && (
            <li className="py-3 text-sm text-ink-3">And {num(shown.length - MOST)} more. Search for something to narrow it down.</li>
          )}
        </ul>
      )}

      {!query.trim() && group === 'all' && <Matters project={project} onOpen={setGroup} />}

      <div className="mt-10">
        <Upkeep count={chunks.length} />
        <details className="group mb-14">
          <summary className="cursor-pointer rounded font-semibold text-ink-2 hover:text-ink">Details: what was read for each answer, and what it used</summary>
          <div className="mt-6">
        <Block title="What your co-writer read" hint="What it was given for each answer, and why. It never gets more than it needs.">
          {runs.map((r, i) => (
            <LastRead key={r.at} run={r} start={i === 0} />
          ))}
          {!runs.length && <p className="text-ink-2">Nothing since you opened this story. Ask it something, and it shows up here.</p>}
          <Totals runs={runs} />
        </Block>
          </div>
        </details>
      </div>
    </StoryPage>
  )
}

/** What an answer leans on most, and what is missing from it. */
function Matters({ project, onOpen }: { project: Project; onOpen: (group: string) => void }) {
  const base = `/projects/${project.id}`
  const settled = project.decisions.filter(d => d.status !== 'proposed' && d.status !== 'rejected').length
  const people = project.entities.filter(e => e.kind === 'character')
  const bare = people.filter(e => !e.summary && !e.role && !e.past).length
  const secrets = (project.plans ?? []).filter(p => p.kind === 'secret' && p.status !== 'rejected').length + project.intents.length
  const open = project.threads.filter(t => t.status !== 'resolved').length
  const rows = [
    { n: people.length, one: 'person', many: 'people', note: bare ? `${bare} without a description` : '', href: `${base}/bible` },
    { n: settled, one: 'thing you decided', many: 'things you decided', note: 'They win over everything else', href: `${base}/plan` },
    { n: secrets, one: 'secret to keep', many: 'secrets to keep', note: 'Never let out early', href: `${base}/plan` },
    { n: open, one: 'open question', many: 'open questions', note: '', href: `${base}/threads` },
  ].filter(r => r.n)
  if (!rows.length) return null
  return (
    <section aria-labelledby="matters" className="mt-8">
      <h2 id="matters" className="text-xl font-bold tracking-tight">What it holds on to</h2>
      <ul className="mt-3 divide-y divide-line">
        {rows.map(r => (
          <li key={r.many}>
            <Link href={r.href} className="flex flex-wrap items-baseline justify-between gap-x-6 py-3 hover:text-pencil">
              <span className="tnum text-md font-semibold">{num(r.n)} {r.n === 1 ? r.one : r.many}</span>
              {r.note && <span className="text-sm text-ink-3">{r.note}</span>}
            </Link>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => onOpen('plot')} className="mt-2 text-sm font-semibold text-ink-2 hover:text-ink">Read all of it</button>
    </section>
  )
}

function Found({ chunk: c }: { chunk: Chunk }) {
  const project = useProject()!
  const [open, setOpen] = useState(false)
  const at = c.kind === 'talk' ? { name: 'Open', path: `talk?open=${c.source}` } : whereIs(project, c.source)
  const long = c.body.length > 220
  return (
    <li className="border-b border-line py-3">
      <p className="tnum flex flex-wrap items-center gap-x-2 text-sm font-semibold text-ink-3">
        {names[c.kind]}
        {c.title && c.kind !== 'talk' && <span className="text-ink">{c.title}</span>}
        {c.status === 'proposed' && <span className="text-pencil">Just an idea</span>}
        {c.status === 'rejected' && <span>Ruled out</span>}
        {c.reveal !== undefined && <span className="text-draft">{c.reveal ? `Hidden until chapter ${c.reveal}` : 'Never told to readers'}</span>}
      </p>
      <p className={cn('mt-1 max-w-[70ch] whitespace-pre-wrap', !open && long && 'line-clamp-3')}>{c.body}</p>
      <p className="mt-1.5 flex items-center gap-2">
        {c.scene && <Source project={project} scene={c.scene} text={c.kind === 'prose' ? c.body.split('\n')[0].slice(0, 60) : undefined} />}
        {at && c.kind !== 'prose' && (
          <Link href={`/projects/${project.id}/${at.path}`} className="text-sm font-semibold text-ink-2 hover:text-ink">
            {c.kind === 'talk' ? 'Open the conversation' : 'See and change it'}
          </Link>
        )}
        {long && (
          <button type="button" onClick={() => setOpen(o => !o)} className="text-sm font-semibold text-ink-2 hover:text-ink">
            {open ? 'Show less' : 'Show all'}
          </button>
        )}
      </p>
    </li>
  )
}

/** Whether far chapters have their summaries, and whether the story can be searched by meaning. */
function Upkeep({ count }: { count: number }) {
  const project = useProject()!
  const app = useApp()
  const prefs = usePrefs()
  const owner = useStore(s => s.memory.owner)
  const indexing = useStore(s => s.memory.indexing[project.id])
  const mine = useStore(s => s.ais)
  const meaner = embedderFor(mine, prefs)
  const wanting = useMemo(() => wantSummary(project).length, [project])
  const [left, setLeft] = useState(0)
  const run = useRef<AbortController | null>(null)
  useEffect(() => () => run.current?.abort(), [])

  const sum = async () => {
    const control = (run.current = new AbortController())
    setLeft(wanting)
    try {
      await summarise(project.id, setLeft, control.signal)
      if (!control.signal.aborted) notifyDone('Your chapter summaries are up to date')
    } catch (error) {
      notifyOops(error instanceof WriterError ? error.message : 'Something went wrong. Try again.')
    }
    setLeft(0)
  }

  return (
    <Block title="How well it remembers" hint={count ? `Your story is kept in ${num(count)} small pieces, so your co-writer can find the right one.` : 'Reading your story…'}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-[52ch]">
            <p className="font-semibold">Chapter summaries</p>
            <p className="text-ink-2">
              {wanting
                ? `${wanting === 1 ? '1 chapter needs' : `${wanting} chapters need`} a new summary. They are how your co-writer keeps the whole book in mind. Your AI reads each of those chapters once.`
                : 'Up to date.'}
            </p>
          </div>
          {wanting > 0 && (
            <Button busy={left > 0} onClick={sum}>
              {left > 0 ? `${left} to go` : 'Bring up to date'}
            </Button>
          )}
        </div>
        <Switch
          label="Keep them up to date by itself"
          hint="Your AI reads a chapter again some time after you change it, which uses your tokens. A summary you wrote yourself is never replaced."
          on={project.summaries === 'auto'}
          onChange={on => app(library.projectEdited({ project: project.id, change: { summaries: on ? 'auto' : 'off' } }))}
        />
        <div>
          <p className="font-semibold">Finding things said in other words</p>
          {!owner || !prefs.meaning ? (
            <p className="max-w-[60ch] text-ink-2">
              {owner ? (
                <>
                  Off. Your co-writer finds things by their words and by who is in them.{' '}
                  {meaner
                    ? `${aiOf(meaner).name} can also find what is said in other words. It reads each piece of your story once, and that uses your tokens.`
                    : <>No AI you connected can search by meaning. See <Link href="/settings" className="font-semibold underline underline-offset-2">Settings</Link>.</>}
                </>
              ) : (
                'Sign in to search by meaning too. Until then, your co-writer finds things by their words and by who is in them.'
              )}
            </p>
          ) : indexing ? (
            <>
              <p className="tnum mb-2 text-ink-2" role="status">
                {indexing.problem ??
                  (indexing.done < indexing.total
                    ? `${num(indexing.done)} of ${num(indexing.total)} pieces are ready.`
                    : 'All of your story is ready.')}
              </p>
              <Progress value={indexing.total ? indexing.done / indexing.total : 1} label="Pieces ready" />
            </>
          ) : (
            <p className="text-ink-2">On. It catches up shortly after you stop writing.</p>
          )}
          {owner && !prefs.meaning && meaner && (
            <Button
              size="sm" className="mt-3"
              onClick={() => {
                app(desk.prefsSet({ meaning: true }))
                void import('@/memory/keeper').then(k => k.tend(true))
              }}
            >
              Turn it on
            </Button>
          )}
          {owner && prefs.meaning && indexing?.problem && (
            <Button size="sm" className="mt-3" onClick={() => void import('@/memory/keeper').then(k => k.tend(true))}>
              Try again
            </Button>
          )}
        </div>
      </div>
    </Block>
  )
}

/** Everything spent on this story so far, for a writer with an account. Only this visit for one without. */
function Totals({ runs }: { runs: Run[] }) {
  const project = useProject()!
  const owner = useStore(s => s.memory.owner)
  const [kept, setKept] = useState<Pick<Run, 'input' | 'output' | 'cached' | 'saved' | 'cost'>[]>()
  useEffect(() => {
    let left = false
    if (owner)
      import('@/memory/cloud')
        .then(c => c.memoryCloud(owner).usage(project.id))
        .then(rows => !left && setKept(rows))
        .catch(error => console.error('Usage could not be read:', error))
    return () => {
      left = true
    }
  }, [owner, project.id, runs.length])
  const all = kept && kept.length >= runs.length ? kept : runs
  if (!all.length) return null
  const sum = (key: 'input' | 'output' | 'cached' | 'saved') => all.reduce((n, r) => n + r[key], 0)
  const cost = all.reduce((n, r) => n + (r.cost ?? 0), 0)
  const unpriced = all.filter(r => r.cost === null).length
  const facts: [string, string][] = [
    ['Answers', num(all.length)],
    ['Tokens read', num(sum('input'))],
    ['Reused at a lower price', num(sum('cached'))],
    ['Tokens written', num(sum('output'))],
    ['Tokens not sent', num(sum('saved'))],
    ...(unpriced < all.length ? ([['Cost, about', `$${cost.toFixed(2)}`]] as [string, string][]) : []),
  ]
  return (
    <>
      <dl className="mt-8 grid grid-cols-2 gap-5 sm:grid-cols-3">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt className="text-sm text-ink-3">{name}</dt>
            <dd className="tnum text-xl font-bold tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-ink-3">
        “Not sent” compares with giving the AI your whole story every time.
        {unpriced > 0 && ` We don’t know the price of the AI behind ${unpriced === 1 ? '1 answer' : `${num(unpriced)} answers`}.`}
      </p>
    </>
  )
}
