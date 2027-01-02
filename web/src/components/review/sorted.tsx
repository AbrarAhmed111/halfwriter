'use client'

import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cn } from '@/utils/text'

/** What the author has already decided about, folded away with a way back. */
export function Sorted({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (!count) return null
  return (
    <section className="mt-14">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="tap flex items-center gap-1.5 rounded-full font-semibold text-ink-2 hover:text-ink"
      >
        {title} ({count})
        <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && <ul className="mt-3">{children}</ul>}
    </section>
  )
}
