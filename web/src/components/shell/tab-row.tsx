'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/utils/text'

export interface Tab {
  id: string
  label: string
  href: string
}

const FADE = '2.25rem'

/** A row of pages that belong together. Where more of them wait off screen, that side fades out. */
export function TabRow({
  tabs,
  current,
  label,
  small,
  className,
}: {
  tabs: Tab[]
  current: string
  label: string
  /** The pages inside one of the tabs above. */
  small?: boolean
  className?: string
}) {
  const list = useRef<HTMLElement>(null)
  const [more, setMore] = useState({ left: false, right: false })

  useEffect(() => {
    const row = list.current
    if (!row) return
    const look = () => {
      const left = row.scrollLeft > 4
      const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 4
      setMore(m => (m.left === left && m.right === right ? m : { left, right }))
    }
    // Large text can push the open one off a phone. Bring it back.
    const open = row.querySelector<HTMLElement>('[aria-current]')
    if (open && open.offsetLeft + open.offsetWidth > row.scrollLeft + row.clientWidth - 40)
      row.scrollLeft = open.offsetLeft - 80
    look()
    row.addEventListener('scroll', look, { passive: true })
    const watch = new ResizeObserver(look)
    watch.observe(row)
    return () => {
      row.removeEventListener('scroll', look)
      watch.disconnect()
    }
  }, [current])

  const mask = `linear-gradient(to right, transparent, #000 ${more.left ? FADE : '0px'}, #000 calc(100% - ${more.right ? FADE : '0px'}), transparent)`
  return (
    <nav
      ref={list}
      aria-label={label}
      style={more.left || more.right ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      className={cn(
        'no-scroll relative -mx-5 flex gap-0.5 overflow-x-auto px-2 py-1 sm:-mx-4 sm:gap-1 sm:px-0',
        className,
      )}
    >
      {tabs.map(t => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={t.id === current ? 'page' : undefined}
          className={cn(
            'flex shrink-0 items-center rounded-full font-semibold text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink',
            small ? 'h-9 px-3 text-base coarse:h-10 sm:px-3.5' : 'h-10 px-3 sm:px-4',
            t.id === current && !small && 'bg-key-wash text-ink hover:bg-key-wash',
            t.id === current && small && 'text-ink underline decoration-2 underline-offset-8 hover:bg-transparent',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
