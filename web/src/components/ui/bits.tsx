'use client'

import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/utils/text'
import type { FactStatus } from '@/utils/types'

export const mac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform)

/** Keys to press, named the way the keyboard in front of the writer names them. */
export const Keys = ({ keys, inverse }: { keys: string; inverse?: boolean }) => (
  <span className="inline-flex gap-1" aria-hidden>
    {keys.split(' ').map(k => (
      <kbd
        key={k}
        className={cn(
          'rounded-[6px] px-1.5 font-sans text-[0.6875rem] font-semibold leading-[1.15rem]',
          inverse
            ? 'bg-paper/20 text-paper'
            : 'bg-ink/[0.07] text-ink-2',
        )}
      >
        {mac && k === 'Ctrl' ? '⌘' : k}
      </kbd>
    ))}
  </span>
)

/** Arrow keys for a group of radio buttons. The next one is picked and takes the focus. */
export function pickWithArrows<T>(
  e: KeyboardEvent<HTMLElement>,
  ids: readonly T[],
  value: T,
  onChange: (id: T) => void,
) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!step || (e.target as HTMLElement).getAttribute('role') !== 'radio') return
  e.preventDefault()
  const next = (ids.indexOf(value) + step + ids.length) % ids.length
  onChange(ids[next])
  e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')[next]?.focus()
}

/** One choice from a short list. Arrow keys move between options. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T
  onChange: (value: T) => void
  options: { id: T; label: ReactNode; title?: string }[]
  label: string
  className?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={e => pickWithArrows(e, options.map(o => o.id), value, onChange)}
      className={cn('flex rounded-full bg-ink/[0.06] p-1', className)}
    >
      {options.map(o => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          tabIndex={o.id === value ? 0 : -1}
          onClick={() => onChange(o.id)}
          className={cn(
            'h-8 flex-1 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold text-ink-2 transition-colors hover:text-ink coarse:h-9',
            o.id === value &&
              'bg-raised text-ink shadow-[0_1px_3px_rgb(var(--shade)/0.14)] dark:bg-ink/[0.16]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({
  on,
  onChange,
  label,
  hint,
}: {
  on: boolean
  onChange: (on: boolean) => void
  label: string
  hint?: string
}) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-6">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span id={`${id}-name`} className="block font-medium">{label}</span>
        {hint && <span id={`${id}-hint`} className="mt-0.5 block text-ink-2">{hint}</span>}
      </label>
      <Toggle id={id} named={`${id}-name`} described={hint && `${id}-hint`} on={on} onChange={onChange} />
    </div>
  )
}

export const Toggle = ({
  on,
  onChange,
  id,
  label,
  named,
  described,
}: {
  on: boolean
  onChange: (on: boolean) => void
  id?: string
  label?: string
  /** The ids of the text beside it that names and explains it. */
  named?: string
  described?: string
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    aria-labelledby={named}
    aria-describedby={described}
    onClick={() => onChange(!on)}
    className={cn(
      'tap relative h-[26px] w-11 shrink-0 rounded-full transition-colors duration-200',
      on ? 'bg-pencil' : 'bg-line-strong',
    )}
  >
    <span
      className={cn(
        'absolute left-[3px] top-[3px] h-5 w-5 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-transform duration-200 ease-out',
        on && 'translate-x-[18px]',
      )}
    />
  </button>
)

const factLook: Record<FactStatus, [string, string]> = {
  canon: ['Saved', 'bg-good-wash text-good'],
  proposed: ['New', 'bg-pencil-wash text-pencil'],
  draft: ['Not sure yet', 'bg-ink/[0.07] text-ink-2'],
  conflict: ['Doesn’t match', 'bg-draft-wash text-draft'],
  retconned: ['No longer true', 'bg-ink/[0.07] text-ink-3'],
}

export const StatusTag = ({ status }: { status: FactStatus }) => (
  <span
    className={cn(
      'inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold',
      factLook[status][1],
    )}
  >
    {factLook[status][0]}
  </span>
)

export const Progress = ({
  value,
  label,
  className,
}: {
  value: number
  label: string
  className?: string
}) => (
  <div
    role="progressbar"
    aria-label={label}
    aria-valuenow={Math.round(value * 100)}
    aria-valuemin={0}
    aria-valuemax={100}
    className={cn(
      'relative h-1.5 overflow-hidden rounded-full bg-ink/[0.08]',
      className,
    )}
  >
    <div
      className={cn(
        'h-full origin-left rounded-full transition-[transform,background-color] duration-500 ease-out',
        value >= 1 ? 'bg-good' : 'bg-key',
      )}
      style={{ transform: `scaleX(${Math.min(1, Math.max(0, value))})` }}
    />
    {value >= 1 && <div className="glint absolute inset-0" />}
  </div>
)

export const Empty = ({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) => (
  <div className="mx-auto max-w-sm px-6 py-20 text-center">
    <p className="text-xl font-bold tracking-tight">{title}</p>
    <p className="mt-2 text-md text-ink-2">{children}</p>
    {action && <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div>}
  </div>
)
