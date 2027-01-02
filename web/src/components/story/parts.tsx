'use client'

import { Plus, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/utils/text'
import type { Standing } from '@/utils/types'

/** A heading with what belongs under it. */
export const Block = ({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: ReactNode
}) => (
  <section className="mb-14">
    <h2 className="text-xl font-bold tracking-tight">{title}</h2>
    {hint && <p className="mt-1 text-md text-ink-2">{hint}</p>}
    <div className="mt-5">{children}</div>
  </section>
)

/** A line in a list, with a way to take it out. */
export const Item = ({
  label,
  onRemove,
  children,
}: {
  label: string
  onRemove: () => void
  children: ReactNode
}) => (
  <li className="group flex items-center gap-3 border-b border-line py-3">
    {children}
    <button
      type="button"
      aria-label={`Remove ${label}`}
      onClick={onRemove}
      className="tap grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
    >
      <X className="h-[18px] w-[18px]" />
    </button>
  </li>
)

export function AddLine({
  placeholder,
  onAdd,
}: {
  placeholder: string
  onAdd: (text: string) => void
}) {
  const [text, setText] = useState('')
  return (
    <form
      className="mt-4 flex flex-wrap gap-2"
      onSubmit={e => {
        e.preventDefault()
        if (!text.trim()) return
        onAdd(text.trim())
        setText('')
      }}
    >
      <input
        className="field min-w-0 flex-1 basis-56"
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      <Button type="submit" disabled={!text.trim()} className="h-11">
        <Plus className="h-[18px] w-[18px]" />
        Add
      </Button>
    </form>
  )
}

const looks: Record<Standing, [string, string]> = {
  confirmed: ['Decided', 'bg-good-wash text-good'],
  proposed: ['Just an idea', 'bg-pencil-wash text-pencil'],
  rejected: ['Ruled out', 'bg-ink/[0.07] text-ink-3'],
}

/** How sure the author is, as a button that changes it. */
export const Standings = ({
  value = 'confirmed',
  onChange,
  label,
}: {
  value?: Standing
  onChange: (value: Standing) => void
  label: string
}) => (
  <select
    aria-label={`How sure are you about: ${label}`}
    value={value}
    onChange={e => onChange(e.target.value as Standing)}
    className={cn('h-7 shrink-0 cursor-pointer rounded-full border-0 px-2.5 text-xs font-semibold coarse:h-10 coarse:px-3.5', looks[value][1])}
  >
    {(Object.keys(looks) as Standing[]).map(s => (
      <option key={s} value={s} className="bg-raised text-ink">
        {looks[s][0]}
      </option>
    ))}
  </select>
)
