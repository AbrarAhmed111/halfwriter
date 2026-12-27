'use client'

import { useEffect, useState } from 'react'
import { Caret } from '@/components/write/cowriter-bar'

/** After this long without a word, the writer is told that nothing is wrong. */
const LONG = 10_000

/**
 * What stands where an answer is about to be. The line on top is as high as the name of the AI, and the bars are where
 * its first words go, so nothing jumps when they arrive.
 */
export function Thinking({ stage, bare }: { stage: string; /** There are words above it already. */ bare?: boolean }) {
  const [long, setLong] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), LONG)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="fade-in">
      <p className="flex min-h-5 items-center gap-2 text-sm font-medium text-ink-2">
        <Caret busy className="!h-4" />
        <span key={stage} className="fade-in min-w-0">{stage}…</span>
      </p>
      {!bare && (
        <div aria-hidden className="mt-4 max-w-[68ch] space-y-3">
          {['w-[92%]', 'w-full', 'w-[58%]'].map((w, i) => (
            <div key={w} className={`thinking-line h-3 rounded-full bg-ink/[0.07] ${w}`} style={{ animationDelay: `${i * 160}ms` }} />
          ))}
        </div>
      )}
      {long && <p className="fade-in mt-4 text-sm text-ink-3">Still working. Some AIs think for a while before their first word.</p>}
    </div>
  )
}
