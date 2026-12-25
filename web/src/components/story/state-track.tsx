'use client'

import { useState } from 'react'
import { cn } from '@/utils/text'
import type { StateTrack } from '@/utils/types'

const W = 560
const H = 116
const TOP = 26
const BASE = 88

/** How one thing about a character changes, stepped by chapter. */
export function StateTrackChart({
  track,
  chapters,
}: {
  track: StateTrack
  chapters: number
}) {
  const [active, setActive] = useState<number | null>(null)
  const last = Math.max(chapters, ...track.points.map(p => p.chapter))
  const x = (chapter: number) =>
    10 + ((chapter - 1) / Math.max(1, last - 1)) * (W - 90)
  const y = (level: number) => BASE - (level / 3) * (BASE - TOP)
  const { points } = track
  const path = points
    .map((p, i) =>
      i === 0
        ? `M${x(p.chapter)} ${y(p.level)}`
        : `H${x(p.chapter)} V${y(p.level)}`,
    )
    .join(' ')
  // Labels sit after their step, clear of the drop line. When the next step is
  // too close to leave room, the label goes in front instead.
  const cramped = (i: number) =>
    i > 0 &&
    i < points.length - 1 &&
    x(points[i + 1].chapter) - x(points[i].chapter) < 56
  const shown = active === null ? points[points.length - 1] : points[active]

  return (
    <figure>
      <figcaption className="tnum text-ink-2" aria-live="polite">
        Chapter {shown.chapter}: {shown.note}
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 w-full max-w-[40rem]"
        role="img"
        aria-label={`${track.label}. ${points.map(p => `Chapter ${p.chapter}, ${p.word}`).join('. ')}.`}
      >
        <line
          x1="10"
          x2={W - 80}
          y1={BASE + 8}
          y2={BASE + 8}
          className="stroke-line"
        />
        <path
          d={`${path} H${W - 80}`}
          fill="none"
          className="stroke-key"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {points.map((p, i) => {
          const on = shown === p
          return (
            <g
              key={p.chapter}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
            >
              <rect
                x={x(p.chapter) - 18}
                y="0"
                width="36"
                height={H}
                fill="transparent"
              />
              <circle
                cx={x(p.chapter)}
                cy={y(p.level)}
                r={on ? 6 : 4.5}
                className="fill-key stroke-paper transition-[r]"
                strokeWidth="2"
              />
              <text
                x={x(p.chapter) + (cramped(i) ? -8 : i === 0 ? -4 : 8)}
                y={y(p.level) + (cramped(i) ? 4 : -8)}
                textAnchor={cramped(i) ? 'end' : 'start'}
                className={cn(
                  'fill-ink-2 text-[12px]',
                  on && 'fill-ink font-semibold',
                )}
              >
                {p.word}
              </text>
              <text
                x={x(p.chapter)}
                y={H - 4}
                textAnchor="middle"
                className="tnum fill-ink-3 text-[11px]"
              >
                {p.chapter}
              </text>
            </g>
          )
        })}
      </svg>
    </figure>
  )
}
