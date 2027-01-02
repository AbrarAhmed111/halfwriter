'use client'

import { ArrowRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Avatar, useHues } from '@/components/ui/avatar'
import { cn, firstName } from '@/utils/text'
import { tieRing, type Tie } from '@/utils/ties'
import type { Entity } from '@/utils/types'

const W = 640
const H = 440
/** Room around a picture, so an arrow ends before it. */
const CLEAR = 36
/** With more lines than this, what they say would cover the picture. It shows for one person at a time. */
const SAID = 6

/** From one to the other, bent a little to its own side so the way back has a line of its own. */
function path(a: { x: number; y: number }, b: { x: number; y: number }) {
  const [ax, ay, bx, by] = [a.x * W, a.y * H, b.x * W, b.y * H]
  const long = Math.hypot(bx - ax, by - ay) || 1
  const bend = Math.min(28, long / 7)
  const cx = (ax + bx) / 2 - ((by - ay) / long) * bend
  const cy = (ay + by) / 2 + ((bx - ax) / long) * bend
  const toward = (x: number, y: number) => {
    const d = Math.hypot(cx - x, cy - y) || 1
    return [x + ((cx - x) / d) * CLEAR, y + ((cy - y) / d) * CLEAR]
  }
  const [sx, sy] = toward(ax, ay)
  const [ex, ey] = toward(bx, by)
  return {
    d: `M${sx} ${sy} Q${cx} ${cy} ${ex} ${ey}`,
    tip: `translate(${ex} ${ey}) rotate(${(Math.atan2(ey - cy, ex - cx) * 180) / Math.PI})`,
    x: (sx + 2 * cx + ex) / 4 / W,
    y: (sy + 2 * cy + ey) / 4 / H,
  }
}

const at = ({ x, y }: { x: number; y: number }) => ({ left: `${x * 100}%`, top: `${y * 100}%` })

/** Who is what to whom. Picking someone leaves only their own ties. */
export function TieMap({ ties, alone, onOpen }: {
  ties: Tie[]
  /** People who aren't tied to anyone yet. */
  alone: Entity[]
  onOpen: (id: string) => void
}) {
  const hue = useHues()
  const [who, setWho] = useState<string | null>(null)
  const { nodes, more } = useMemo(() => tieRing(ties), [ties])
  const place = new Map(nodes.map(n => [n.entity.id, n]))
  const picked = who && place.has(who) ? place.get(who)!.entity : null
  const of = (t: Tie) => !picked || t.from.id === picked.id || t.to.id === picked.id
  const shown = ties.filter(of)
  const near = new Set(shown.flatMap(t => [t.from.id, t.to.id]))
  const drawn = ties.flatMap(t => {
    const a = place.get(t.from.id)
    const b = place.get(t.to.id)
    return a && b ? [{ ...t, ...path(a, b), on: of(t) }] : []
  })
  const say = picked ? true : ties.length <= SAID

  return (
    <div>
      <div role="group" aria-label="Pick someone to see only their ties" className="relative mx-auto w-full max-w-[44rem]" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden className="absolute inset-0 h-full w-full">
          {drawn.map((t, i) => (
            <g
              key={i}
              className={cn('transition-opacity duration-150', !t.on && 'opacity-10')}
              style={{ color: `hsl(${hue(t.from.name)} 45% var(--tint-ink))` }}
            >
              <path d={t.d} pathLength={1} className="draw" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
              <path d="M-9 -5.5 L1 0 L-9 5.5 Z" transform={t.tip} fill="currentColor" />
            </g>
          ))}
        </svg>
        {say && drawn.filter(t => t.on).map((t, i) => (
          <span
            key={i}
            aria-hidden
            className="pointer-events-none absolute max-w-[9rem] -translate-x-1/2 -translate-y-1/2 truncate rounded-full bg-paper px-2 text-sm text-ink-2 max-sm:hidden"
            style={at(t)}
          >
            {t.verb}
          </span>
        ))}
        {nodes.map(({ entity, x, y }) => {
          const on = entity.id === picked?.id
          return (
            <button
              key={entity.id}
              type="button"
              aria-pressed={on}
              onClick={() => setWho(on ? null : entity.id)}
              className={cn('group absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-150', !near.has(entity.id) && 'opacity-30 hover:opacity-100')}
              style={at({ x, y })}
            >
              <span className={cn('block rounded-full ring-offset-2 ring-offset-paper transition-transform duration-150 group-hover:scale-105 max-sm:scale-75', on && 'ring-2 ring-key')}>
                <Avatar entity={entity} />
              </span>
              {/* On the outside of the ring, clear of the lines. */}
              <span
                className={cn(
                  'absolute left-1/2 max-w-[8rem] -translate-x-1/2 truncate text-sm font-semibold',
                  y < 0.5 ? 'bottom-full mb-1' : 'top-full mt-1',
                  nodes.length > 8 && !on && 'max-sm:sr-only',
                )}
              >
                {firstName(entity.name)}
              </span>
            </button>
          )
        })}
      </div>

      <div className="mt-8 flex min-h-10 flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight" aria-live="polite">
          {picked ? `${firstName(picked.name)}’s ties` : 'Who is what to whom'}
        </h2>
        {picked && (
          <span className="flex gap-4 font-semibold">
            <button type="button" onClick={() => setWho(null)} className="tap text-ink-2 hover:text-ink hover:underline">Show everyone</button>
            <button type="button" onClick={() => onOpen(picked.id)} className="tap text-ink-2 hover:text-ink hover:underline">Open {firstName(picked.name)}</button>
          </span>
        )}
      </div>
      <ul className="mt-2">
        {shown.map((t, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-3">
            <Avatar entity={t.from} size="sm" />
            <span className="min-w-0 flex-1 break-words">
              <b className="font-semibold">{firstName(t.from.name)}</b> {t.verb} <b className="font-semibold">{firstName(t.to.name)}</b>
            </span>
            {t.since && <span className="tnum text-sm text-ink-3">{/^Chapter/.test(t.since) ? `Since ${t.since.toLowerCase()}` : t.since}</span>}
          </li>
        ))}
      </ul>
      {more > 0 && <p className="mt-4 text-sm text-ink-3">The picture shows the {nodes.length} with the most ties. The list has everyone.</p>}
      {alone.length > 0 && !picked && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold tracking-tight">Not tied to anyone yet</h2>
          <ul className="flex flex-wrap gap-2">
            {alone.map(e => (
              <li key={e.id}>
                <button type="button" onClick={() => onOpen(e.id)} className="group flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 font-medium hover:border-line-strong hover:bg-desk-soft coarse:min-h-11">
                  <Avatar entity={e} size="sm" /> {e.name}
                  <ArrowRight aria-hidden className="h-4 w-4 text-ink-3" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
