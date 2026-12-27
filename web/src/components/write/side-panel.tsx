'use client'

import { X } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { IconButton } from '@/components/ui/tip'
import { desk } from '@/store/deskSlice'
import { useApp } from '@/store/hooks'

/** Frame for what opens beside the page. On small screens it covers the page. */
export function SidePanel({
  title,
  tools,
  children,
  onClose,
}: {
  title: string
  tools?: ReactNode
  children: ReactNode
  /** For a panel that isn’t one of the two in the header. */
  onClose?: () => void
}) {
  const app = useApp()
  const close = useCallback(() => (onClose ? onClose() : app(desk.prefsSet({ panel: null }))), [app, onClose])

  // Closing it puts the writer back where they were before it opened.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(
    () => () => {
      if (document.activeElement === document.body) opener?.focus({ preventScroll: true })
    },
    [opener],
  )
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || window.innerWidth >= 1024) return
      if (!document.querySelector('dialog[open]')) close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close])

  return (
    <aside
      aria-label={title}
      className="panel-in flex w-[23rem] shrink-0 flex-col border-l border-line bg-paper max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:shadow-pop max-sm:w-full"
    >
      <div className="flex h-14 shrink-0 items-center gap-1 pl-5 pr-3">
        <h2 className="mr-auto text-md font-bold tracking-tight">{title}</h2>
        {tools}
        <IconButton
          label={`Close ${title.toLowerCase()}`}
          onClick={close}
        >
          <X />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </aside>
  )
}
