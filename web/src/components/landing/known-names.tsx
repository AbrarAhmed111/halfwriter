'use client'

import { Fragment, useState } from 'react'
import { Avatar } from '@/components/ui/avatar'
import { cn } from '@/utils/text'

const known = {
  Marcus: {
    kind: 'character',
    role: 'Last captain of the wardens',
    rows: [
      'Emily stopped trusting him in chapter 12.',
      'He still reports to the Regent.',
      'We last saw him by the well.',
    ],
  },
  Emily: {
    kind: 'character',
    role: 'Copyist in the royal map room',
    rows: [
      'She is angry, and being careful with it.',
      'She doesn’t know that Daniel is alive.',
      'She carries the journal and the silver ring.',
    ],
  },
  'the tavern': {
    kind: 'location',
    role: 'A day’s walk below the castle',
    rows: [
      'We first came here in chapter 12.',
      'It has one good table.',
      'Iris drinks here twice a week.',
    ],
  },
} as const

type Name = keyof typeof known
const passage: (string | { name: Name })[] = [
  { name: 'Marcus' },
  ' came into ',
  { name: 'the tavern' },
  ' and found ',
  { name: 'Emily' },
  ' waiting by the fire, with both cups in front of her, empty.',
]

export function KnownNames() {
  const [active, setActive] = useState<Name>('Marcus')
  const card = known[active]
  return (
    <div className="grid items-center gap-x-16 gap-y-10 lg:grid-cols-[1fr_22rem]">
      <p className="text-2xl font-medium leading-[1.55] tracking-tight sm:text-3xl sm:leading-[1.5]">
        {passage.map((part, i) =>
          typeof part === 'string' ? (
            <Fragment key={i}>{part}</Fragment>
          ) : (
            <button
              key={i}
              type="button"
              aria-pressed={active === part.name}
              onPointerEnter={() => setActive(part.name)}
              onFocus={() => setActive(part.name)}
              onClick={() => setActive(part.name)}
              className={cn(
                'rounded-sm bg-ink/[0.06] px-2 py-0.5 text-left font-bold leading-[1.15] transition-colors duration-200',
                active === part.name && 'bg-key text-key-ink',
              )}
            >
              {part.name}
            </button>
          ),
        )}
      </p>
      <div className="rounded-2xl bg-paper p-6 shadow-pop" aria-live="polite">
        <div key={active} className="pop-in">
          <div className="flex items-center gap-4">
            <Avatar entity={{ kind: card.kind, name: active }} size="lg" />
            <div>
              <p className="text-xl font-bold tracking-tight first-letter:uppercase">{active}</p>
              <p className="text-ink-3">{card.role}</p>
            </div>
          </div>
          <ul className="mt-5 space-y-2.5 text-md">
            {card.rows.map(row => (
              <li key={row}>{row}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
