'use client'

import { ChartSpline } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { ConnectButton } from '@/components/settings/connect-button'
import { SampleButton } from '@/components/sample/button'
import { AskReading } from '@/components/story/ask-reading'
import { Moments, type Moment } from '@/components/story/moments'
import { Source } from '@/components/story/source'
import { StoryPage } from '@/components/story/story-page'
import { AiMark } from '@/components/ui/ai-mark'
import { Avatar } from '@/components/ui/avatar'
import { Empty, Segmented } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { eventsIn } from '@/ledger/brief'
import { useReads } from '@/ledger/useReads'
import { anyConnected } from '@/store/aisSlice'
import { useApp, useProject, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { dateOf, inStoryOrder, toldLate } from '@/utils/events'
import { chaptersOf, cn, writtenChapters } from '@/utils/text'
import type { Project, StoryEvent } from '@/utils/types'

const W = 1080
const H = 236
const PAD = 26
const TOP = 46
const BOTTOM = 190

export default function TimelinePage() {
  const project = useProject()!
  const reads = useReads(project.id)
  const connected = useStore(s => anyConnected(s.ais))
  const pages = useMemo(() => eventsIn(project, reads), [project, reads])
  const notes = useMemo(() => inStoryOrder(project.events), [project.events])
  const [picked, setPicked] = useState<'notes' | 'pages' | null>(null)
  const view = picked ?? (notes.length || !pages.length ? 'notes' : 'pages')
  const everything: Moment[] = view === 'notes' ? notes : pages
  /** Only what this person is part of. Empty stands for everyone. */
  const [who, setWho] = useState('')
  const cast = project.entities.filter(x => everything.some(e => e.who.includes(x.id)))
  const only = cast.some(c => c.id === who) ? who : ''
  const events = useMemo(() => (only ? everything.filter(e => e.who.includes(only)) : everything), [everything, only])
  const chapters = chaptersOf(project)
  const [active, setActive] = useState<string | null>(null)
  const [compare, setCompare] = useState(false)
  const rows = useRef<Record<string, HTMLLIElement | null>>({})

  // An event is out of order when a later one has already been told.
  const late = useMemo(() => {
    const all = toldLate(everything)
    return new Set(events.filter(e => all.has(e.id)).map(e => e.id))
  }, [everything, events])

  /** What shares a date stands together. In a story without dates, that is everything. */
  const seasons = useMemo(() => {
    const out: { key: string; label: string; from: number; events: typeof events }[] = []
    events.forEach((e, i) => {
      const last = out[out.length - 1]
      const label = e.when ?? dateOf(e)
      // Something undated belongs to what it stands after.
      if (last && (last.label === label || !label)) last.events.push(e)
      else out.push({ key: `${i}-${label}`, label, from: i, events: [e] })
    })
    return out
  }, [events])

  if (!notes.length && !pages.length)
    return (
      <StoryPage project={project} tab="timeline">
        {writtenChapters(project) > 0 ? (
          <>
            <Empty
              title="Your pages haven’t been read for this yet"
              action={!connected && <><ConnectButton /><SampleButton page="timeline" /></>}
            >
              {connected
                ? 'Your AI can read each scene once and line up what happens, in the order it happens. Or tell HalfWriter the big moments.'
                : 'Connect an AI, and it can read each scene once and line up what happens, in the order it happens.'}
            </Empty>
            <AskReading project={project} again />
          </>
        ) : (
          <Empty
            title="Nothing has happened yet"
            action={
              <LinkButton look="primary" href={`/projects/${project.id}/write`}>
                Start writing
              </LinkButton>
            }
          >
            Once there are pages, your AI can read them and line up what happens here.
          </Empty>
        )}
      </StoryPage>
    )

  const total = Math.max(2, chapters.length, ...events.map(e => e.chapter))
  const xStory = (i: number) => PAD + (i / Math.max(1, events.length - 1)) * (W - PAD * 2)
  const xTold = (chapter: number) =>
    PAD + ((chapter - 1) / (total - 1)) * (W - PAD * 2)
  const show = (id: string) => {
    setActive(id)
    rows.current[id]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  const chosen = events.find(e => e.id === active)

  return (
    <StoryPage
      project={project}
      tab="timeline"
      actions={
        <Button aria-expanded={compare} onClick={() => setCompare(c => !c)}>
          <ChartSpline className="h-[18px] w-[18px]" />
          {compare ? 'Hide chapter order' : 'Compare with chapter order'}
        </Button>
      }
    >
      <div className="mb-8 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
        {pages.length > 0 && (
          <Segmented
            label="Which events" value={view} onChange={v => { setPicked(v); setActive(null) }}
            options={[{ id: 'notes', label: 'Big moments' }, { id: 'pages', label: 'Everything on your pages' }]}
          />
        )}
        {cast.length > 1 && (
          <select
            aria-label="Whose events"
            value={only}
            onChange={e => {
              setWho(e.target.value)
              setActive(null)
            }}
            className="field w-auto max-w-full"
          >
            <option value="">Everyone</option>
            {cast.map(c => (
              <option key={c.id} value={c.id}>
                Only {c.name}
              </option>
            ))}
          </select>
        )}
        </div>
        <AskReading project={project} />
      </div>
      {!events.length && <p className="text-ink-2">None in your notes yet.</p>}
      <Moments project={project} events={events} seasons={seasons} cast={cast} late={late} active={active} onPick={setActive} onShow={show} />
      {compare && events.length > 0 && (
        <figure tabIndex={0} aria-label="When it happens, beside the chapter that tells it" className="pop-in -mx-5 mb-12 overflow-x-auto px-5 sm:mx-0 sm:px-0">
          <p className="mb-4 max-w-xl text-md text-ink-2">
            Top: when it happens in your story. Bottom: the chapter where
            readers find out. Lines that cross are told out of order.
          </p>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full min-w-[46rem]"
            role="img"
            aria-label={`${events.length} events. ${late.size} are told out of order.`}
          >
            {seasons.map((s, i) => (
              <g key={s.key}>
                <text
                  x={xStory(s.from) - 4}
                  y="14"
                  className="fill-ink text-[13px] font-medium"
                >
                  {view === 'notes' && s.label}
                </text>
                {i > 0 && (
                  <line
                    x1={xStory(s.from) - 12}
                    x2={xStory(s.from) - 12}
                    y1="4"
                    y2={TOP + 10}
                    className="stroke-line"
                  />
                )}
              </g>
            ))}
            <line
              x1={PAD}
              x2={W - PAD}
              y1={TOP}
              y2={TOP}
              className="stroke-line-strong"
            />
            <line
              x1={PAD}
              x2={W - PAD}
              y1={BOTTOM}
              y2={BOTTOM}
              className="stroke-line-strong"
            />
            {Array.from({ length: total }, (_, i) => i + 1).map(n => (
              <g key={n}>
                <line
                  x1={xTold(n)}
                  x2={xTold(n)}
                  y1={BOTTOM}
                  y2={BOTTOM + 4}
                  className="stroke-line-strong"
                />
                {(n === 1 || n % 5 === 0 || n === total) && (
                  <text
                    x={xTold(n)}
                    y={BOTTOM + 20}
                    textAnchor="middle"
                    className="tnum fill-ink-3 text-[12px]"
                  >
                    {n}
                  </text>
                )}
              </g>
            ))}
            <text x={PAD} y={H - 4} className="fill-ink-3 text-[12px]">
              Chapters
            </text>
            {[...events.keys()]
              .sort(
                (a, b) =>
                  Number(events[a].id === active) -
                  Number(events[b].id === active),
              )
              .map(i => {
                const e = events[i]
                const a = xStory(i)
                const b = xTold(e.chapter)
                const on = e.id === active
                const mid = (TOP + BOTTOM) / 2
                const d = `M${a} ${TOP} C${a} ${mid}, ${b} ${mid}, ${b} ${BOTTOM}`
                return (
                  <g
                    key={e.id}
                    onPointerEnter={() => setActive(e.id)}
                    onClick={() => show(e.id)}
                    className="cursor-pointer"
                  >
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="14"
                    />
                    <path
                      d={d}
                      fill="none"
                      strokeWidth={on ? 2.5 : late.has(e.id) ? 2 : 1.25}
                      className={cn(
                        'transition-[stroke] duration-150',
                        on
                          ? 'stroke-pencil'
                          : late.has(e.id)
                            ? 'stroke-ink-2'
                            : 'stroke-line-strong',
                      )}
                    />
                    {[
                      [a, TOP],
                      [b, BOTTOM],
                    ].map(([x, y]) => (
                      <circle
                        key={y}
                        cx={x}
                        cy={y}
                        r={on ? 6 : 4.5}
                        strokeWidth="2"
                        className={cn(
                          'stroke-paper',
                          on ? 'fill-pencil' : 'fill-ink-2',
                        )}
                      />
                    ))}
                  </g>
                )
              })}
          </svg>
          <figcaption
            className="mt-2 min-h-[1.45rem] text-ink-2"
            aria-live="polite"
          >
            {chosen ? (
              <>
                <span className="font-semibold text-ink">{chosen.title}.</span>{' '}
                {dateOf(chosen) && `Happens in ${dateOf(chosen)}. `}Told in chapter {chosen.chapter}
                {late.has(chosen.id) ? ', out of order.' : '.'}
              </>
            ) : (
              `${late.size} of ${events.length} events are told out of order.`
            )}
          </figcaption>
        </figure>
      )}

      <div className="space-y-9">
        {seasons.map(s => (
          <section key={s.key}>
            {s.label && <h2 className="mb-3 text-lg font-bold tracking-tight">{s.label}</h2>}
            <ol>
              {s.events.map((e, i) => (
                <li
                  key={e.id}
                  ref={el => {
                    rows.current[e.id] = el
                  }}
                  onPointerEnter={() => compare && setActive(e.id)}
                  className={cn(
                    'relative flex flex-wrap items-start gap-x-5 gap-y-2 rounded-lg pb-7 pl-9 pr-3 transition-colors',
                    e.id === active && 'bg-desk-soft',
                  )}
                >
                  {/* The line runs from one marker to the next, and stops at the last. */}
                  {i < s.events.length - 1 && (
                    <span aria-hidden className="absolute bottom-[-0.4rem] left-[11px] top-[1.15rem] w-0.5 bg-line" />
                  )}
                  <span
                    aria-hidden
                    className={cn(
                      'absolute left-1.5 top-[0.4rem] h-3 w-3 rounded-full ring-4 ring-paper',
                      late.has(e.id) ? 'border-[3px] border-key bg-paper' : 'bg-key',
                    )}
                  />
                  <div className="min-w-0 flex-1 basis-48">
                    {view === 'notes' && e.day && <p className="tnum text-ink-2">{e.day}</p>}
                    <p className="text-md font-semibold">
                      {e.title}
                      <AiMark made={e.ai} className="ml-2 align-[-0.15em]" />
                    </p>
                    {e.detail && <p className="text-ink-2">{e.detail}</p>}
                    {view === 'notes' && notes.length > 1 && <Cause project={project} event={e} events={notes} />}
                    {late.has(e.id) && <p className="text-ink-2">Readers find out later than it happens</p>}
                  </div>
                  <span className="flex -space-x-2">
                    {e.who.map(w => {
                      const who = project.entities.find(x => x.id === w)
                      return (
                        who && (
                          <span
                            key={w}
                            title={who.name}
                            className="rounded-full ring-2 ring-paper"
                          >
                            <Avatar entity={who} size="sm" />
                            <span className="sr-only">{who.name}</span>
                          </span>
                        )
                      )
                    })}
                  </span>
                  <span className="w-full sm:w-24 sm:text-right">
                    {(e.scene || chapters[e.chapter - 1]) && (
                      <Source
                        project={project}
                        scene={e.scene ?? chapters[e.chapter - 1].scenes[0].id}
                        text={e.quote}
                      />
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </StoryPage>
  )
}

/** What led to an event. Said by the author, so the co-writer can follow causes and not only dates. */
function Cause({ project, event, events }: { project: Project; event: StoryEvent; events: StoryEvent[] }) {
  const app = useApp()
  return (
    <label className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-3">
      Because of
      <select
        aria-label={`What led to “${event.title}”`}
        className="max-w-[16rem] cursor-pointer truncate rounded border border-transparent bg-transparent py-0.5 font-medium text-ink-2 hover:border-line coarse:h-10"
        value={event.because ?? ''}
        onChange={e => app(library.eventBecause({ project: project.id, id: event.id, because: e.target.value || undefined }))}
      >
        <option value="">nothing noted</option>
        {events.filter(o => o.id !== event.id).map(o => <option key={o.id} value={o.id}>{o.title}</option>)}
      </select>
    </label>
  )
}
