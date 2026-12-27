'use client'

import { ArrowUp, Square, X } from 'lucide-react'
import { useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { chaptersOf, cn } from '@/utils/text'
import type { Project } from '@/utils/types'

interface Match {
  id: string
  /** What is put in after the @. */
  name: string
  detail: string
}

/** An @ and what follows it, up to where the author is typing. A name may have a few words. */
const TYPED = /(?:^|[\s(“"])@([\p{L}\d’'-]*(?: [\p{L}\d’'-]+){0,3})$/u

/** People, places and chapters whose name begins with what was typed, or has a word that does. */
export function matches(project: Project, typed: string, most = 6): Match[] {
  const q = typed.trim().toLowerCase()
  const fits = (names: string[]) => {
    const all = names.map(n => n.toLowerCase())
    return all.some(n => n.startsWith(q)) ? 2 : all.some(n => n.split(/\s+/).some(w => w.startsWith(q))) ? 1 : 0
  }
  const people = project.entities.map(e => ({
    id: e.id, name: e.name, detail: e.role || (e.kind === 'character' ? 'Person' : e.kind === 'location' ? 'Place' : ''), fit: fits([e.name, ...e.aliases]) + (e.kind === 'character' ? 0.5 : 0),
  }))
  const chapters = chaptersOf(project).map((c, i) => ({ id: c.id, name: `Chapter ${i + 1}`, detail: c.title, fit: fits([`Chapter ${i + 1}`, `${i + 1}`, c.title]) }))
  return [...people, ...chapters]
    .filter(m => m.fit >= 1)
    // The sort keeps the story's own order among equals.
    .sort((a, b) => b.fit - a.fit)
    .slice(0, most)
}

/** Where a question is typed. An @ offers the people and chapters of the story. */
export function Composer({
  project,
  value,
  onChange,
  onSend,
  onStop,
  busy,
  label,
  placeholder,
  quoted,
  onUnquote,
  box,
  rows = 1,
  disabled,
  most,
  className,
}: {
  project: Project
  value: string
  onChange: (text: string) => void
  onSend: () => void
  onStop: () => void
  busy: boolean
  label: string
  placeholder: string
  quoted?: string
  onUnquote?: () => void
  box: RefObject<HTMLTextAreaElement>
  rows?: number
  /** Nothing can be asked right now. What is typed stays. */
  disabled?: boolean
  /** The longest a question may be. */
  most?: number
  className?: string
}) {
  const [typed, setTyped] = useState<string | null>(null)
  const [at, setAt] = useState(0)
  const list = useId()
  const found = useMemo(() => (typed === null ? [] : matches(project, typed)), [project, typed])
  const pick = Math.min(at, found.length - 1)
  /** Where the cursor goes once a picked name is in. */
  const next = useRef<number | null>(null)

  // The box grows with the question, up to about six lines.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = '0'
    el.style.height = `${Math.min(Math.max(el.scrollHeight, rows > 1 ? 64 : 40), 160)}px`
    if (next.current !== null) el.setSelectionRange(next.current, next.current)
    next.current = null
  }, [box, rows, value])

  const look = (el: HTMLTextAreaElement) => {
    const now = el.selectionStart === el.selectionEnd ? (el.value.slice(0, el.selectionStart).match(TYPED)?.[1] ?? null) : null
    if (now === typed) return
    setTyped(now)
    setAt(0)
  }
  const choose = (match: Match) => {
    const el = box.current!
    const end = el.selectionStart
    const start = end - typed!.length
    next.current = start + match.name.length + 1
    onChange(`${value.slice(0, start)}${match.name} ${value.slice(end).replace(/^ /, '')}`)
    setTyped(null)
    el.focus()
  }

  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        if (!busy && !disabled) onSend()
      }}
      // The room around the words belongs to them.
      onMouseDown={e => {
        if ((e.target as Element).closest('button, textarea, [role=listbox]')) return
        e.preventDefault()
        box.current?.focus()
      }}
      className={cn('relative cursor-text rounded-lg border border-line bg-raised p-1.5 transition-colors focus-within:border-pencil focus-within:ring-4 focus-within:ring-pencil/10', className)}
    >
      {found.length > 0 && (
        <ul id={list} role="listbox" aria-label="People and chapters" className="absolute inset-x-0 bottom-full z-10 mb-2 rounded-lg border border-line bg-raised p-1.5 shadow-pop">
          {found.map((m, i) => (
            <li
              key={m.id}
              id={`${list}-${i}`}
              role="option"
              aria-selected={i === pick}
              // A click would take the cursor out of the box first.
              onPointerDown={e => e.preventDefault()}
              onPointerMove={() => setAt(i)}
              onClick={() => choose(m)}
              className={cn('flex cursor-pointer items-baseline gap-2 rounded px-3 py-2', i === pick && 'bg-ink/[0.06]')}
            >
              <span className="max-w-[60%] shrink-0 truncate font-semibold">{m.name}</span>
              <span className="min-w-0 truncate text-sm text-ink-3">{m.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {quoted && (
        <div className="mb-1 flex items-start gap-2 rounded bg-desk-soft py-2 pl-3 pr-1.5 text-sm text-ink-2">
          <span className="line-clamp-2 flex-1">{quoted}</span>
          <button
            type="button"
            aria-label="Remove quoted text"
            onClick={onUnquote}
            className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink coarse:h-9 coarse:w-9"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <textarea
          ref={box}
          rows={rows}
          maxLength={most}
          value={value}
          onChange={e => {
            onChange(e.target.value)
            look(e.target)
          }}
          onSelect={e => look(e.currentTarget)}
          onBlur={() => setTyped(null)}
          onKeyDown={e => {
            // Enter also ends a word in Japanese and other languages typed with help.
            if (e.nativeEvent.isComposing) return
            if (found.length) {
              const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
              if (step) setAt((pick + step + found.length) % found.length)
              else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') choose(found[pick])
              else if (e.key === 'Escape') {
                setTyped(null)
                // On a phone this would close the whole panel.
                e.stopPropagation()
              } else return
              e.preventDefault()
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (!busy && !disabled) onSend()
            }
          }}
          role="combobox"
          aria-expanded={found.length > 0}
          aria-autocomplete="list"
          aria-controls={found.length ? list : undefined}
          aria-activedescendant={found.length ? `${list}-${pick}` : undefined}
          aria-label={label}
          placeholder={placeholder}
          className="no-scroll no-zoom h-10 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-[0.55rem] placeholder:text-ink-3 focus:outline-none"
        />
        {busy ? (
          <button key="stop" type="button" aria-label="Stop" title="Stop" onClick={onStop} className="pop-in grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-key text-key-ink transition-colors hover:bg-key/85">
            <Square className="h-3 w-3 fill-current" />
          </button>
        ) : (
          <button
            key="ask"
            type="submit"
            aria-label="Ask"
            title="Ask"
            disabled={disabled || !value.trim()}
            className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-pencil text-pencil-ink transition-[opacity,background-color] hover:bg-pencil/90 disabled:cursor-default disabled:opacity-30"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
        )}
      </div>
    </form>
  )
}
