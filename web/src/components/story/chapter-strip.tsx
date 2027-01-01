'use client'

import { useState } from 'react'
import { useGo } from '@/components/shell/useGo'
import { chaptersOf, cn } from '@/utils/text'
import type { Project } from '@/utils/types'

/** Shown at first. Someone in every chapter of a long book would fill a phone. */
const FEW = 20

/**
 * One tick per chapter. Filled ticks are the chapters something appears in. A finger can't hit a tick, so a touch
 * screen gets a numbered button for each of those chapters instead.
 */
export function ChapterStrip({
  project,
  on,
  label,
}: {
  project: Project
  on: number[]
  label: string
}) {
  const go = useGo(project.id)
  const [all, setAll] = useState(false)
  const chapters = chaptersOf(project)
  const set = new Set(on)
  // One stop for Tab, then arrow keys walk through the chapters it appears in.
  const walk = (e: React.KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-here]')]
    const at = stops.indexOf(document.activeElement as HTMLElement)
    stops[(at + step + stops.length) % stops.length]?.focus()
  }
  const there = chapters.flatMap((c, i) => (set.has(i + 1) ? [{ ...c, no: i + 1 }] : []))
  return (
    <div>
      <div role="group" aria-label={label} className="hidden flex-wrap gap-1.5 coarse:flex">
        {(all ? there : there.slice(0, FEW)).map(c => (
          <button
            key={c.id}
            type="button"
            aria-label={`Chapter ${c.no}, ${c.title}`}
            onClick={() => go(c.scenes[0].id)}
            className="tnum grid h-11 min-w-11 place-items-center rounded-lg bg-ink/[0.06] px-2 font-semibold"
          >
            {c.no}
          </button>
        ))}
        {!all && there.length > FEW && (
          <button type="button" onClick={() => setAll(true)} className="h-11 rounded-lg px-3 font-semibold text-ink-2">
            Show all {there.length}
          </button>
        )}
      </div>
      <div
        className="flex coarse:hidden h-9 items-stretch gap-[3px]"
        role="group"
        aria-label={label}
        onKeyDown={walk}
      >
        {chapters.map((c, i) => {
          const here = set.has(i + 1)
          return (
            <button
              key={c.id}
              type="button"
              title={`Chapter ${i + 1}, ${c.title}`}
              aria-label={`Chapter ${i + 1}, ${c.title}${here ? '' : ', not present'}`}
              data-here={here || undefined}
              tabIndex={i + 1 === Math.min(...on) ? 0 : -1}
              onClick={() => go(c.scenes[0].id)}
              className="group flex min-w-[3px] max-w-2.5 flex-1 items-end rounded-full"
            >
              <span
                className={cn(
                  'block w-full rounded-full transition-[height,background-color] duration-150',
                  here
                    ? 'h-6 bg-key group-hover:h-8 group-focus-visible:h-8'
                    : 'h-1.5 bg-line-strong/60 group-hover:bg-line-strong',
                )}
              />
            </button>
          )
        })}
      </div>
      <div
        className="tnum coarse:hidden mt-1 flex max-w-[calc(0.625rem*var(--n)+3px*var(--n))] justify-between text-xs text-ink-3"
        style={{ '--n': chapters.length } as React.CSSProperties}
      >
        <span>1</span>
        <span>{chapters.length}</span>
      </div>
    </div>
  )
}
