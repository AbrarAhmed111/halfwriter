'use client'

import { ChartSpline } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Source } from '@/components/story/source'
import { StoryPage } from '@/components/story/story-page'
import { AiMark } from '@/components/ui/ai-mark'
import { Avatar } from '@/components/ui/avatar'
import { Empty } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { useProject } from '@/store/hooks'
import { chaptersOf, cn } from '@/utils/text'
import type { StoryEvent } from '@/utils/types'

const W = 1080
const H = 236
const PAD = 26
const TOP = 46
const BOTTOM = 190

export default function TimelinePage() {
  const project = useProject()!
  const { events } = project
  const chapters = chaptersOf(project)
  const [active, setActive] = useState<string | null>(null)
  const [compare, setCompare] = useState(false)
  const rows = useRef<Record<string, HTMLLIElement | null>>({})

  // An event is out of order when a later one has already been told.
  const late = useMemo(() => {
    const set = new Set<string>()
    events.forEach((e, i) => {
      if (events.slice(i + 1).some(later => later.chapter < e.chapter))
        set.add(e.id)
    })
    return set
  }, [events])

  const seasons = useMemo(() => {
    const out: {
      key: string
      year: number
      season: string
      from: number
      events: StoryEvent[]
    }[] = []
    events.forEach((e, i) => {
      const last = out[out.length - 1]
      if (last && last.year === e.year && last.season === e.season)
        last.events.push(e)
      else
        out.push({
          key: `${e.year}-${e.season}`,
          year: e.year,
          season: e.season,
          from: i,
          events: [e],
        })
    })
    return out
  }, [events])

  if (!events.length)
    return (
      <StoryPage project={project} tab="timeline">
        <Empty
          title="Nothing has happened yet"
          action={
            <LinkButton look="primary" href={`/projects/${project.id}/write`}>
              Start writing
            </LinkButton>
          }
        >
          As you write, the big moments of your story line up here in the order
          they happen.
        </Empty>
      </StoryPage>
    )

  const total = Math.max(31, chapters.length)
  const xStory = (i: number) => PAD + (i / (events.length - 1)) * (W - PAD * 2)
  const xTold = (chapter: number) =>
    PAD + ((chapter - 1) / (total - 1)) * (W - PAD * 2)
  const pick = (id: string) => {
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
      {compare && (
        <figure className="pop-in -mx-5 mb-12 overflow-x-auto px-5 sm:mx-0 sm:px-0">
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
                  {s.season}
                  {(i === 0 || seasons[i - 1].year !== s.year) && ` ${s.year}`}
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
                    onClick={() => pick(e.id)}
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
                Happens in {chosen.season.toLowerCase()} {chosen.year}, told in
                chapter {chosen.chapter}
                {late.has(chosen.id) ? ', out of order.' : '.'}
              </>
            ) : (
              `${late.size} of ${events.length} events are told out of order.`
            )}
          </figcaption>
        </figure>
      )}

      <div className="space-y-9">
        {seasons.map((s, i) => (
          <section key={s.key}>
            <h2 className="mb-1 text-lg font-bold tracking-tight">
              {s.season} {(i === 0 || seasons[i - 1].year !== s.year) && s.year}
            </h2>
            <ol className="-mx-3">
              {s.events.map(e => (
                <li
                  key={e.id}
                  ref={el => {
                    rows.current[e.id] = el
                  }}
                  onPointerEnter={() => compare && setActive(e.id)}
                  className={cn(
                    'flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg p-3 transition-colors',
                    compare && e.id === active && 'bg-desk-soft',
                  )}
                >
                  <span className="tnum w-28 shrink-0 text-sm text-ink-3 max-sm:w-full">
                    {e.day}
                  </span>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="text-md font-semibold">
                      {e.title}
                      <AiMark made={e.ai} className="ml-2 align-[-0.15em]" />
                    </p>
                    <p className="text-ink-2">{e.detail}</p>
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
                    {chapters[e.chapter - 1] && (
                      <Source
                        project={project}
                        scene={chapters[e.chapter - 1].scenes[0].id}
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
