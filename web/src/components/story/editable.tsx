'use client'

import { Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/utils/text'

/** Text that turns into a field where it stands. */
export function Editable({
  value,
  onSave,
  label,
  className,
  placeholder,
  autoFocus,
}: {
  value: string
  onSave: (value: string) => void
  label: string
  className?: string
  placeholder?: string
  /** For a field that the writer just asked for. */
  autoFocus?: boolean
}) {
  const [draft, setDraft] = useState(value)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => setDraft(value), [value])
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = '0'
    el.style.height = `${el.scrollHeight}px`
  }, [draft])
  return (
    <textarea
      ref={box}
      rows={1}
      autoFocus={autoFocus}
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      onChange={e => setDraft(e.target.value.replace(/\n/g, ' '))}
      onBlur={() => {
        const next = draft.trim()
        if (next !== value) onSave(next)
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
        if (e.key === 'Escape') {
          setDraft(value)
          requestAnimationFrame(() => box.current?.blur())
        }
      }}
      className={cn(
        '-mx-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-sm bg-transparent px-2 transition-colors placeholder:text-ink-3 hover:bg-desk-soft focus:bg-desk-soft focus:outline-none focus-visible:outline-none',
        className,
      )}
    />
  )
}

export function Chips({
  items,
  onChange,
  add,
}: {
  items: string[]
  onChange: (items: string[]) => void
  add: string
}) {
  const [text, setText] = useState<string | null>(null)
  const commit = () => {
    const next = text?.trim()
    if (next && !items.includes(next)) onChange([...items, next])
    setText(null)
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(item => (
        <span
          key={item}
          className="group flex h-9 items-center gap-1 rounded-full bg-ink/[0.05] pl-3.5 pr-1.5 font-medium"
        >
          {item}
          <button
            type="button"
            aria-label={`Remove ${item}`}
            onClick={() => onChange(items.filter(i => i !== item))}
            className="tap grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-ink/10 hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
      {text === null ? (
        <button
          type="button"
          onClick={() => setText('')}
          className="flex h-9 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3.5 font-medium text-ink-2 hover:border-ink-3 hover:text-ink"
        >
          <Plus className="h-3.5 w-3.5" /> {add}
        </button>
      ) : (
        <input
          autoFocus
          aria-label={add}
          value={text}
          onChange={e => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={e => {
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') setText(null)
          }}
          className="field h-9 w-44 rounded-full"
        />
      )}
    </div>
  )
}
