'use client'

import { useGo } from '@/components/shell/useGo'
import { chaptersOf, cn } from '@/utils/text'
import type { Project } from '@/utils/types'

/** One tick per chapter. Filled ticks are the chapters something appears in. */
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
  return (
    <div>
      <div
        className="flex h-9 items-stretch gap-[3px]"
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
        className="tnum mt-1 flex max-w-[calc(0.625rem*var(--n)+3px*var(--n))] justify-between text-xs text-ink-3"
        style={{ '--n': chapters.length } as React.CSSProperties}
      >
        <span>1</span>
        <span>{chapters.length}</span>
      </div>
    </div>
  )
}
