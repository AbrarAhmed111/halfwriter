'use client'

import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { cn } from '@/utils/text'

/** A check mark that draws itself. For something that has just gone right. */
export const Tick = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.25}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    className={cn('h-4 w-4 shrink-0', className)}
  >
    <path d="m4 12 5 5L20 6" pathLength={1} className="draw" />
  </svg>
)

/** The large check for a job that is completely finished. */
export const Seal = forwardRef<HTMLSpanElement, { className?: string }>(
  function Seal({ className }, ref) {
    return (
      <span
        ref={ref}
        aria-hidden
        className={cn(
          'relative grid h-16 w-16 place-items-center rounded-full text-good',
          className,
        )}
      >
        <span className="seal-ripple absolute inset-0 rounded-full border-2 border-good" />
        <span className="seal-bloom absolute inset-0 rounded-full bg-good-wash" />
        <Tick className="relative h-8 w-8 [&_.draw]:[animation-delay:180ms] [&_.draw]:[animation-duration:460ms]" />
      </span>
    )
  },
)

/** Trades a label for its finished form without the button changing width. */
export const Swap = ({
  done,
  from,
  to,
}: {
  done: boolean
  from: ReactNode
  to: ReactNode
}) => {
  const side = (on: boolean, away: string) =>
    cn(
      'col-start-1 row-start-1 inline-flex items-center justify-center gap-2 transition-[opacity,transform] ease-out',
      // The old label is gone before the new one lands, so they never overlap.
      on ? 'delay-100 duration-200' : `opacity-0 duration-100 ${away}`,
    )
  return (
    <span className="grid">
      <span aria-hidden={done} className={side(!done, 'translate-y-2')}>
        {from}
      </span>
      <span aria-hidden={!done} className={side(done, '-translate-y-2')}>
        {/* Mounted only when it is true, so the check draws each time. */}
        {done && to}
      </span>
    </span>
  )
}

/** A count that hops when it changes, and stays still when it first appears. */
export const Bump = ({
  value,
  className,
  children,
}: {
  value: number
  className?: string
  children: ReactNode
}) => {
  const first = useRef(value)
  return (
    <span key={value} className={cn(value !== first.current && 'hop', className)}>
      {children}
    </span>
  )
}

/** True for a moment after being set off. */
export function useFlash(ms = 1800): [boolean, () => void] {
  const [on, setOn] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  const flash = useCallback(() => {
    setOn(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOn(false), ms)
  }, [ms])
  return [on, flash]
}

/** Stays true for a moment after `here` turns false, so the last item can leave. */
export function useLinger(here: boolean, ms = 1100) {
  const [lately, setLately] = useState(here)
  useEffect(() => {
    if (here) {
      setLately(true)
      return
    }
    const timer = setTimeout(() => setLately(false), ms)
    return () => clearTimeout(timer)
  }, [here, ms])
  return here || lately
}
