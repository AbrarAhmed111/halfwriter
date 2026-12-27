'use client'

import { ArrowDown } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

/** Keeps the end in view while words come in, unless the author has scrolled up to read. */
export function useEnd(moved: unknown, opened: unknown) {
  const mark = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const [away, setAway] = useState(false)
  const jump = useCallback(() => {
    follow.current = true
    setAway(false)
    // Some browsers answer with a promise, which an effect must not return.
    void mark.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  useEffect(() => {
    const el = mark.current
    if (!el) return
    const watch = new IntersectionObserver(seen => setAway(!seen[seen.length - 1].isIntersecting))
    watch.observe(el)
    // New words come faster than the observer tells, so the first move up has to count at once.
    let top = 0
    const moved = ({ target }: Event) => {
      const box = target === document ? document.scrollingElement : (target as Element)
      if (!box?.contains(el)) return
      if (box.scrollHeight - box.scrollTop - box.clientHeight < 4) follow.current = true
      else if (box.scrollTop < top) follow.current = false
      top = box.scrollTop
    }
    document.addEventListener('scroll', moved, { capture: true, passive: true })
    // Changes and notes open under an answer after it was drawn, and the box below grows with the question.
    const grown = new ResizeObserver(() => {
      if (follow.current) void el.scrollIntoView({ block: 'nearest' })
    })
    for (let box = el.parentElement, up = 0; box && up < 2; box = box.parentElement, up++) grown.observe(box)
    return () => {
      grown.disconnect()
      watch.disconnect()
      document.removeEventListener('scroll', moved, { capture: true })
    }
  }, [opened])
  useLayoutEffect(() => {
    if (follow.current) void mark.current?.scrollIntoView({ block: 'nearest' })
  }, [moved])
  useLayoutEffect(jump, [jump, opened])
  /** Reaches a little above the end, so being nearly there counts. */
  const end = <div ref={mark} aria-hidden className="pointer-events-none -mt-16 h-16 scroll-mb-80" />
  return { end, away, jump }
}

export const JumpDown = ({ onClick }: { onClick: () => void }) => (
  <Button size="sm" onClick={onClick} className="fade-in shadow-pop">
    <ArrowDown aria-hidden className="h-4 w-4" /> Latest
  </Button>
)
