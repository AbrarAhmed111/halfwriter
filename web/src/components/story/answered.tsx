'use client'

import { m } from 'framer-motion'
import type { ReactNode } from 'react'
import { Tick } from '@/components/ui/done'
import { useStore } from '@/store/hooks'

const ease = [0.22, 1, 0.36, 1] as const

/**
 * Folds away something the author has answered. If the answer was yes, it first
 * stays long enough to show it was saved. Goes inside AnimatePresence, which keeps
 * drawing it with its old props, so what became of the facts is read from the store.
 */
export function Answered({
  project,
  ids,
  order = 0,
  gap = 0,
  children,
}: {
  project: string
  ids: string[]
  /** Place in a list, so several saved together leave one after another. */
  order?: number
  /** Space the parent puts around it, in pixels, closed up as it goes. */
  gap?: number
  children: (saved: boolean) => ReactNode
}) {
  const saved = useStore(s =>
    Boolean(
      s.library.projects[project]?.facts.some(
        f => f.status === 'canon' && ids.includes(f.id),
      ),
    ),
  )
  return (
    <m.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto', marginBottom: 0 }}
      exit={{
        opacity: 0,
        height: 0,
        marginBottom: -gap,
        transition: {
          duration: 0.24,
          ease,
          delay: saved ? 0.6 + Math.min(order, 6) * 0.05 : 0,
        },
      }}
      transition={{ duration: 0.24, ease }}
      className="overflow-hidden"
    >
      {children(saved)}
    </m.div>
  )
}

/** Takes the place of the buttons once the answer is yes. */
export const Saved = () => (
  <span className="pop-in flex h-8 items-center gap-1.5 text-sm font-semibold text-good">
    <Tick /> Saved
  </span>
)
