'use client'

import { ChevronDown } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Menu } from '@/components/ui/overlay'
import { cn } from '@/utils/text'
import { useRouter } from './nav'

export interface Tab {
  id: string
  label: string
  href: string
}

/** The same pages as one button that opens a list, where a row of them wouldn't fit. */
export function PagePick({ tabs, current, label, className }: { tabs: Tab[]; current: string; label: string; className?: string }) {
  const router = useRouter()
  return (
    <nav aria-label={label} className={className}>
      <Menu
        label={label}
        align="start"
        items={tabs.map(t => ({ label: t.label, checked: t.id === current, onSelect: () => router.push(t.href) }))}
        trigger={
          <button
            type="button"
            className="flex h-11 items-center gap-2 rounded-full bg-key-wash pl-4 pr-3 font-semibold transition-colors hover:bg-ink/10"
          >
            <span className="sr-only">{label}: </span>
            {tabs.find(t => t.id === current)?.label}
            <ChevronDown aria-hidden className="h-4 w-4 text-ink-2" />
          </button>
        }
      />
    </nav>
  )
}

const FADE = '2.25rem'

/** A row of pages that belong together, or a list on a phone. Where more of them wait off screen, that side fades out. */
export function TabRow({
  tabs,
  current,
  label,
  className,
}: {
  tabs: Tab[]
  current: string
  label: string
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
    <>
    <PagePick tabs={tabs} current={current} label={label} className={cn('sm:hidden', className)} />
    <nav
      ref={list}
      aria-label={label}
      style={more.left || more.right ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      className={cn(
        'no-scroll relative -mx-4 flex gap-1 overflow-x-auto py-1 max-sm:hidden',
        className,
      )}
    >
      {tabs.map(t => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={t.id === current ? 'page' : undefined}
          className={cn(
            'flex h-10 shrink-0 items-center rounded-full px-4 font-semibold text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink',
            t.id === current && 'bg-key-wash text-ink hover:bg-key-wash',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
    </>
  )
}
