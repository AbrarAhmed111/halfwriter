'use client'

import { useMemo, type KeyboardEvent } from 'react'
import { Source } from '@/components/story/source'
import { Avatar, useHues } from '@/components/ui/avatar'
import { dateOf, lanesOf } from '@/utils/events'
import { cn, firstName } from '@/utils/text'
import type { Entity, Project, StoryEvent } from '@/utils/types'

const LANES = 6

export type Moment = StoryEvent & { scene?: string; quote?: string; when?: string }

/** The story as a picture: a line for each person, which meets the others in the moments they share. */
export function Moments({
  project,
  events,
  seasons,
  cast,
  late,
  active,
  onPick,
  onShow,
}: {
  project: Project
  /** In the order they happen. */
  events: Moment[]
  seasons: { key: string; label: string; from: number; events: Moment[] }[]
  cast: Entity[]
  /** Those that readers find out about later than they happen. */
  late: Set<string>
  active: string | null
  onPick: (id: string) => void
  /** Goes to it in the list. */
  onShow: (id: string) => void
}) {
  const hue = useHues()
  const lanes = useMemo(() => lanesOf(events, cast, LANES), [events, cast])
  const line = (person: Entity) => `hsl(${hue(person.name)} 50% var(--tint-ink))`
  if (events.length < 2 || !lanes.length) return null

  const at = Math.max(0, events.findIndex(e => e.id === active))
  const chosen = events.find(e => e.id === active)
  const scene = chosen && (chosen.scene ?? project.parts.flatMap(p => p.chapters)[chosen.chapter - 1]?.scenes[0]?.id)
  const move = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    const next = step && events[at + step]
    if (!next) return
    e.preventDefault()
    onPick(next.id)
    e.currentTarget.querySelectorAll<HTMLElement>('button')[at + step].focus()
  }

  return (
    <figure className="mb-12">
      <div className="no-scroll -mx-5 overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0">
        <div
          role="group"
          aria-label="Moments, in the order they happen"
          onKeyDown={move}
          className="relative grid w-full min-w-max [--names:3rem] sm:[--names:8.5rem]"
          style={{ gridTemplateColumns: `var(--names) repeat(${events.length}, minmax(3.25rem, 1fr))` }}
        >
          {seasons.map(s => (
            <p
              key={s.key}
              title={s.label}
              className="row-start-1 h-7 truncate border-l border-line px-2 text-sm font-semibold text-ink-2"
              style={{ gridColumn: `${s.from + 2} / span ${s.events.length}` }}
            >
              {s.label}
            </p>
          ))}
          <div className="sticky left-0 z-10 col-start-1 row-start-2 bg-paper">
            {lanes.map(({ person }) => (
              <p key={person.id} title={person.name} className="flex h-12 items-center gap-2.5 pr-2 font-semibold">
                <Avatar entity={person} size="sm" />
                <span className="truncate max-sm:sr-only">{firstName(person.name)}</span>
              </p>
            ))}
            <p className="flex h-7 items-center text-xs text-ink-3">Chapter</p>
          </div>
          {events.map((e, i) => {
            const here = lanes.flatMap((l, n) => (e.who.includes(l.person.id) ? [n] : []))
            return (
              <button
                key={e.id}
                type="button"
                title={e.title}
                aria-label={`${e.title}, chapter ${e.chapter}`}
                aria-pressed={e.id === active}
                tabIndex={i === at ? 0 : -1}
                onClick={() => onPick(e.id)}
                className={cn(
                  'group relative row-start-2 rounded-lg transition-colors hover:bg-desk-soft',
                  e.id === active && 'bg-ink/[0.07] hover:bg-ink/[0.07]',
                )}
                style={{ gridColumn: i + 2 }}
              >
                {/* Ties together those who share the moment. */}
                {here.length > 1 && (
                  <span
                    aria-hidden
                    className="absolute left-1/2 w-1 -translate-x-1/2 rounded-full bg-line-strong"
                    style={{ top: `${here[0] * 3 + 1.5}rem`, height: `${(here.at(-1)! - here[0]) * 3}rem` }}
                  />
                )}
                {lanes.map(({ person, at: when }) => {
                  const on = e.who.includes(person.id)
                  const first = when[0]
                  const last = when.at(-1)!
                  return (
                    <span key={person.id} aria-hidden className="relative grid h-12 place-items-center">
                      {i >= first && i <= last && first !== last && (
                        <span
                          className={cn('absolute h-[3px] opacity-35', i === first ? 'left-1/2 right-0' : i === last ? 'left-0 right-1/2' : 'inset-x-0')}
                          style={{ background: line(person) }}
                        />
                      )}
                      {on && (
                        <span
                          className="relative h-4 w-4 rounded-full border-[3px] ring-[3px] ring-paper transition-transform duration-150 group-hover:scale-125"
                          style={{ borderColor: line(person), background: late.has(e.id) ? 'rgb(var(--paper))' : line(person) }}
                        />
                      )}
                    </span>
                  )
                })}
                <span aria-hidden className={cn('tnum grid h-7 place-items-center text-xs', e.id === active ? 'font-bold text-ink' : 'text-ink-3')}>
                  {e.chapter}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <figcaption className="mt-3 min-h-12 text-ink-2" aria-live="polite">
        {chosen ? (
          <>
            <span className="font-semibold text-ink">{chosen.title}.</span> {chosen.detail && `${chosen.detail} `}
            {dateOf(chosen) && `Happens in ${dateOf(chosen)}. `}
            {late.has(chosen.id) && 'Readers find out later. '}
            <span className="inline-flex gap-4">
              {scene && <Source project={project} scene={scene} text={chosen.quote} />}
              <button type="button" onClick={() => onShow(chosen.id)} className="tap font-semibold text-ink-2 hover:text-ink hover:underline">
                Show in the list
              </button>
            </span>
          </>
        ) : (
          <>
            Pick a moment to see what happens.
            {late.size > 0 && ' An open ring means readers find out later.'}
            {cast.length > lanes.length && ` These are the ${lanes.length} people in the most moments.`}
          </>
        )}
      </figcaption>
    </figure>
  )
}
