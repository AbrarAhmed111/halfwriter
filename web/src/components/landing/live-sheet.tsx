'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { burst } from '@/components/ui/burst'
import { Caret } from '@/components/write/cowriter-bar'
import { stream } from '@/utils/cowriter'
import { cn } from '@/utils/text'

const opening = [
  'The door was smaller than she remembered. It sat at the end of the passage like something left behind by a careful tenant.',
  '“You said it was sealed,” said Emily.',
  '“It was.” Marcus held the lantern lower. “I sealed it.”',
]

const offers = [
  {
    text: 'He said it the way he had said everything since the well, as if the words were borrowed and would have to go back.',
    why: 'Marcus lied to her by the well in chapter 11.',
  },
  {
    text: 'Emily counted the bolts. There had been six in spring. There were six now, and all of them had been drawn from the other side.',
    why: 'Emily counts things when she is afraid.',
  },
  {
    text: 'She put her hand near the gap and felt the draught, cold and steady. It smelled of river mud and candle smoke.',
    why: 'The passage has been flooding since chapter 30.',
  },
  {
    text: 'Behind her, the lantern went out.',
    why: 'You like to end chapters on a short line.',
  },
]

/** The app in small: write, get an idea in blue, keep it or don’t. */
export function LiveSheet() {
  const [kept, setKept] = useState<string[]>([])
  const [index, setIndex] = useState(0)
  const [text, setText] = useState('')
  const [done, setDone] = useState(false)
  const page = useRef<HTMLDivElement>(null)
  const offer = offers[index % offers.length]
  const finished = kept.length >= 3

  useEffect(() => {
    if (finished) return
    const run = new AbortController()
    setText('')
    setDone(false)
    stream(offer.text, setText, run.signal, 1.4).then(ok => ok && setDone(true))
    return () => run.abort()
  }, [offer.text, finished])

  useEffect(() => {
    if (page.current) page.current.scrollTop = page.current.scrollHeight
  }, [text, kept])

  return (
    <div
      role="group"
      aria-label="Try HalfWriter"
      className="relative isolate text-ink"
    >
      {/* The rest of the pile. It shifts a little with every line that is kept. */}
      {[3.2, -2.4].map((lean, i) => (
        <div
          key={lean}
          aria-hidden
          className="under-sheet absolute inset-0 -z-10 rounded-2xl bg-wall-soft"
          style={
            {
              '--lean': `${lean * (1 + kept.length * 0.35)}deg`,
              opacity: i ? 0.75 : 0.4,
            } as CSSProperties
          }
        />
      ))}
      <div className="flex h-[38rem] flex-col rounded-2xl bg-paper shadow-pop sm:h-[34rem]">
        <div
          ref={page}
          tabIndex={0}
          role="region"
          aria-label="A page from a story"
          className="no-scroll min-h-0 flex-1 overflow-y-auto rounded-t-2xl px-6 pt-7 sm:px-10 sm:pt-9"
        >
          <p className="font-semibold text-ink-3">Chapter 31</p>
          <p className="text-2xl font-bold tracking-tight">The Undercroft</p>
          <div className="mt-5 space-y-4 pb-6 font-serif text-md leading-[1.7] sm:text-lg sm:leading-[1.7]">
            {opening.map(p => (
              <p key={p}>{p}</p>
            ))}
            {kept.map((p, i) => (
              <p
                key={i}
                className="animate-[dry_1200ms_cubic-bezier(0.22,1,0.36,1)_both]"
              >
                {p}
              </p>
            ))}
            {!finished && (
              <p className={cn('in-pencil', !done && 'pencil-caret')}>{text}</p>
            )}
          </div>
        </div>

        <div className="m-3 flex min-h-[4.25rem] flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-pencil-wash px-5 py-3">
          <Caret busy={!done && !finished} />
          <p className="min-w-0 flex-1 basis-40 font-medium" aria-live="polite">
            {finished
              ? 'I suggested. You decided.'
              : done
                ? offer.why
                : 'Thinking of the next line'}
          </p>
          <div className="flex gap-1.5">
            {finished ? (
              <Button
                onClick={() => {
                  setKept([])
                  setIndex(0)
                }}
              >
                Start again
              </Button>
            ) : (
              <>
                <Button
                  look="quiet"
                  disabled={!done}
                  onClick={() => setIndex(i => i + 1)}
                >
                  Try another
                </Button>
                <Button
                  look="cowriter"
                  disabled={!done}
                  onClick={e => {
                    if (kept.length === 2) burst(e.currentTarget, 'medium')
                    setKept(k => [...k, offer.text])
                    setIndex(i => i + 1)
                  }}
                >
                  Keep it
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
