'use client'

import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { useStore } from '@/store/hooks'
import { copies, retrySync } from '@/store/keep'

/** Hands over what isn't stored. Needs nothing from the network, which may be gone too. */
function downloadCopies() {
  for (const { name, body } of copies()) {
    const url = URL.createObjectURL(new Blob([body]))
    const link = document.createElement('a')
    link.href = url
    link.download = name.replace(/[\\/:*?"<>|]/g, ' ')
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}

/** Stays above the page for as long as writing can't be stored in this browser. */
export function Unsaved() {
  const failing = useStore(s => s.desk.failing)
  const lost = useStore(s => s.desk.keeping === 'failed')
  const bar = useRef<HTMLDivElement>(null)

  // Pages as tall as the window make room for it.
  useEffect(() => {
    const el = bar.current
    if (!failing || !el) return
    const root = document.documentElement
    const watch = new ResizeObserver(() => root.style.setProperty('--notice', `${el.offsetHeight}px`))
    watch.observe(el)
    return () => {
      watch.disconnect()
      root.style.removeProperty('--notice')
    }
  }, [failing])

  if (!failing) return null
  return (
    <div
      ref={bar}
      role="alert"
      className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-proof-wash px-4 py-2.5 text-ink"
    >
      <p>
        <strong className="font-semibold">
          {lost ? 'Your latest writing isn’t saved.' : 'This browser can’t keep a copy of your writing.'}
        </strong>{' '}
        {lost
          ? 'This browser may be out of room. Keep this tab open and download a copy. We’ll keep trying.'
          : 'It may be out of room. Your writing still goes to your account, so stay online while you write.'}
      </p>
      <span className="flex gap-2">
        <Button size="sm" look="primary" onClick={downloadCopies}>
          Download a copy
        </Button>
        <Button size="sm" onClick={retrySync}>
          Try again
        </Button>
      </span>
    </div>
  )
}
