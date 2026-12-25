'use client'

import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { pickWithArrows } from '@/components/ui/bits'
import { cn } from '@/utils/text'

export type Side = 'earlier' | 'now'
const sides = ['earlier', 'now'] as const

/** Two passages that can’t both be true, one beside the other, for the writer to pick from. */
export const Which = ({
  value,
  onPick,
  passages,
  className,
  card = 'bg-desk-soft p-5 sm:p-6',
}: {
  value: Side | null
  onPick: (side: Side) => void
  passages: Record<Side, { label: string; head: ReactNode; body: ReactNode }>
  className?: string
  card?: string
}) => (
  <div
    role="radiogroup"
    aria-label="Which one is right?"
    onKeyDown={e => pickWithArrows<Side | null>(e, sides, value, side => side && onPick(side))}
    className={cn('grid gap-3 md:grid-cols-2', className)}
  >
    {sides.map((side, i) => {
      const on = value === side
      const { label, head, body } = passages[side]
      return (
        <div
          key={side}
          className={cn(
            'relative flex flex-col rounded-xl border-2 border-transparent transition-colors duration-200',
            card,
            on ? 'border-key bg-paper' : 'hover:border-line-strong',
          )}
        >
          <div className="mb-3 flex items-center justify-between">
            {head}
            <span
              aria-hidden
              className={cn(
                'grid h-6 w-6 place-items-center rounded-full border-2 border-line-strong transition-colors',
                on && 'border-key bg-key text-key-ink',
              )}
            >
              {on && <Check className="pop-in h-3.5 w-3.5 stroke-[3]" />}
            </span>
          </div>
          {body}
          <button
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={label}
            tabIndex={on || (!value && !i) ? 0 : -1}
            onClick={() => onPick(side)}
            className="absolute inset-0 rounded-xl"
          />
        </div>
      )
    })}
  </div>
)
