'use client'

import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Floating, type Anchor } from '@/components/ui/overlay'

const check = 'h-4 w-4 shrink-0 accent-[rgb(var(--key))]'

/** Picks one chapter, several or all. The list stays open, so more than one can be ticked. */
export function ChapterPick({ chapters, picked, onPick }: {
  chapters: { no: number; title: string }[]
  /** Chapter numbers in order. */
  picked: number[]
  /** Null stands for all of them, also those written later. */
  onPick: (picked: number[] | null) => void
}) {
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const all = picked.length === chapters.length
  const open = Boolean(anchor)

  useEffect(() => {
    if (!open) return
    list.current?.querySelector('input')?.focus()
    const down = (e: PointerEvent) => {
      const on = e.target as Node
      if (!list.current?.contains(on) && !opener.current?.contains(on)) setAnchor(null)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setAnchor(null)
      opener.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('keydown', key, true)
    }
  }, [open])

  const set = (nos: number[]) => onPick(nos.length === chapters.length ? null : [...nos].sort((a, b) => a - b))
  const one = chapters.find(c => c.no === picked[0])
  const label = all
    ? 'All chapters'
    : picked.length > 1 ? `${picked.length} chapters: ${picked.join(', ')}` : one ? `Chapter ${one.no}: ${one.title}` : 'Pick a chapter'

  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Chapters they know: ${label}`}
        className="field mt-1 flex w-full items-center justify-between gap-2 text-left font-normal text-ink"
        onClick={e => {
          const { left, right, top, bottom } = e.currentTarget.getBoundingClientRect()
          setAnchor(anchor ? null : { left, right, top, bottom })
        }}
      >
        <span className="truncate">{label}</span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-ink-3" />
      </button>
      {anchor && (
        <Floating anchor={anchor} label="Chapters they know">
          <div ref={list} className="max-h-[min(24rem,60vh)] w-[min(24rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain p-1.5">
            <label className="flex cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-2 font-semibold hover:bg-desk-soft coarse:py-3">
              <input type="checkbox" className={check} checked={all} onChange={() => onPick(all ? [] : null)} />
              All chapters
            </label>
            <div className="mx-2.5 my-1.5 h-px bg-line" />
            {chapters.map(c => (
              <div key={c.no} className="flex items-center gap-1 rounded-[10px] pr-1.5 hover:bg-desk-soft">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-2.5 py-2 coarse:py-3">
                  <input
                    type="checkbox"
                    className={check}
                    checked={picked.includes(c.no)}
                    onChange={() => set(picked.includes(c.no) ? picked.filter(n => n !== c.no) : [...picked, c.no])}
                  />
                  <span className="truncate">Chapter {c.no}: {c.title}</span>
                </label>
                {c.no > 1 && (
                  <button
                    type="button"
                    aria-label={`Pick chapters 1 to ${c.no}`}
                    className="shrink-0 rounded-md px-2 py-1 text-sm font-medium text-ink-3 hover:text-ink"
                    onClick={() => set(chapters.filter(o => o.no <= c.no).map(o => o.no))}
                  >
                    Up to here
                  </button>
                )}
              </div>
            ))}
          </div>
        </Floating>
      )}
    </>
  )
}
