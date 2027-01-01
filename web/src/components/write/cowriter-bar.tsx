'use client'

import { ArrowUp, Lightbulb, RefreshCw, TriangleAlert, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AiMark } from '@/components/ui/ai-mark'
import { Button, LinkButton } from '@/components/ui/button'
import { Keys } from '@/components/ui/bits'
import type { Made } from '@/utils/ais'
import { cn } from '@/utils/text'

export interface Offer {
  kind: 'lines' | 'change'
  done: boolean
  ai?: Made
}

/** Why the co-writer couldn't do what it was asked. */
export interface Problem {
  text: string
  /** Something in Settings would help, so the way there is offered. */
  settings?: boolean
  again?: () => void
  /** It was about words on the page, and means nothing once those change. */
  passage?: boolean
}

/** The co-writer’s sign: a blue caret. It blinks while the co-writer is writing. */
export const Caret = ({
  busy,
  className,
}: {
  busy?: boolean
  className?: string
}) => (
  <span
    aria-hidden
    className={cn(
      'inline-block h-[18px] w-[3px] shrink-0 rounded-full bg-pencil',
      busy && 'caret-busy',
      className,
    )}
  />
)

/**
 * The one place to talk to the co-writer. It asks for help when idle, and turns
 * into a yes or no the moment there is something on the page to decide about.
 */
export function CowriterBar({
  offer,
  slip,
  problem,
  ideas,
  blank,
  chatting,
  focus,
  onWrite,
  onAsk,
  onKeep,
  onAnother,
  onDrop,
  onDismiss,
}: {
  offer: Offer | null
  /** Something to look at before keeping what is offered. */
  slip?: string | null
  problem?: Problem | null
  ideas: string[]
  blank: boolean
  /** The chat is open beside the page, so the bar doesn’t repeat its input. */
  chatting: boolean
  focus: boolean
  onWrite: (idea?: string) => void
  onAsk: (question: string) => void
  onKeep: () => void
  onAnother: () => void
  onDrop: () => void
  /** Closes what went wrong. */
  onDismiss: () => void
}) {
  const [text, setText] = useState('')
  const [browsing, setBrowsing] = useState(false)

  // The ideas close like any other pop-up, with Escape or a click elsewhere.
  useEffect(() => {
    if (!browsing) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setBrowsing(false)
    }
    const down = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.cowriter-bar')) setBrowsing(false)
    }
    document.addEventListener('keydown', key, true)
    document.addEventListener('pointerdown', down, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('pointerdown', down, true)
    }
  }, [browsing])

  if (focus && !offer && !problem) return null
  // Clicking a button here must not take the caret out of the page.
  const hold = (e: React.MouseEvent) => e.preventDefault()

  return (
    <div className="cowriter-bar pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center px-3 pb-3 sm:px-6 sm:pb-6">
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-t from-paper via-paper/85 to-transparent"
      />

      {browsing && !offer && (
        <section
          aria-label="Ideas"
          className="pop-in pointer-events-auto mb-2.5 w-full max-w-[36rem] rounded-xl bg-raised p-2 shadow-pop"
        >
          <p className="px-3.5 pb-1.5 pt-2.5 text-sm font-semibold text-ink-2">
            {blank
              ? 'Pick a first line. You can change it later.'
              : 'What could happen next?'}
          </p>
          {ideas.map(i => (
            <button
              key={i}
              type="button"
              onMouseDown={hold}
              onClick={() => {
                setBrowsing(false)
                onWrite(i)
              }}
              className="group flex w-full items-center gap-3 rounded px-3.5 py-2.5 text-left text-md font-medium transition-colors hover:bg-pencil-wash hover:text-pencil"
            >
              {i}
              <span className="ml-auto shrink-0 text-sm font-semibold opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 coarse:hidden">
                Write it
              </span>
            </button>
          ))}
        </section>
      )}

      {offer?.done && slip && (
        <p
          role="status"
          className="pop-in pointer-events-auto mb-2.5 max-w-[36rem] rounded-lg bg-draft-wash px-4 py-2.5 text-sm font-semibold text-draft shadow-pop"
        >
          {slip}
        </p>
      )}

      {!offer && problem && (
        <div
          role="alert"
          onMouseDown={hold}
          className="pop-in pointer-events-auto mb-2.5 w-full max-w-[36rem] rounded-xl bg-raised p-4 shadow-pop"
        >
          <div className="flex items-start gap-3">
            <TriangleAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-draft" />
            <p className="min-w-0 flex-1 break-words text-md font-medium">{problem.text}</p>
            <button
              type="button"
              aria-label="Close"
              onClick={onDismiss}
              className="-mr-1 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-ink/[0.06] hover:text-ink coarse:h-10 coarse:w-10"
            >
              <X className="h-[18px] w-[18px]" />
            </button>
          </div>
          {(problem.again || problem.settings) && (
            <div className="mt-3 flex flex-wrap gap-2 pl-8">
              {problem.again && (
                <Button size="sm" look="cowriter" onClick={problem.again}>
                  Try again
                </Button>
              )}
              {problem.settings && (
                <LinkButton size="sm" href="/settings">
                  Open Settings
                </LinkButton>
              )}
            </div>
          )}
        </div>
      )}

      {offer ? (
        <div
          role="group"
          aria-label="Co-writer’s suggestion"
          className="pop-in pointer-events-auto flex items-center gap-1.5 rounded-full bg-raised p-2 shadow-pop"
          onMouseDown={hold}
        >
          <Caret busy={!offer.done} className="ml-3" />
          <AiMark made={offer.ai} className="ml-1.5" />
          <span
            role="status"
            className={cn('px-2 font-semibold', offer.done && 'max-sm:sr-only')}
          >
            {!offer.done
              ? 'Writing'
              : offer.kind === 'lines'
                ? 'Keep these lines?'
                : 'Use this version?'}
          </span>
          {offer.done ? (
            <>
              <Button look="cowriter" onClick={onKeep}>
                Keep it
                <span className="text-xs font-semibold opacity-75 max-sm:hidden">
                  Tab
                </span>
              </Button>
              <Button look="quiet" onClick={onAnother} className="px-3">
                <RefreshCw className="h-4 w-4 max-sm:hidden" />
                Try another
              </Button>
              <Button look="quiet" onClick={onDrop} className="px-3">
                No thanks
              </Button>
            </>
          ) : (
            <Button look="quiet" onClick={onDrop}>
              Stop
              <Keys keys="Esc" />
            </Button>
          )}
        </div>
      ) : focus ? null : (
        <form
          className={cn(
            'pointer-events-auto flex items-center gap-1.5 rounded-full bg-raised p-2 shadow-pop',
            !chatting && 'w-full max-w-[36rem]',
          )}
          onSubmit={e => {
            e.preventDefault()
            if (!text.trim()) return
            onAsk(text.trim())
            setText('')
          }}
        >
          {!chatting && (
            <>
              <Caret className="ml-3" />
              <input
                value={text}
                onChange={e => setText(e.target.value)}
                aria-label="Ask your co-writer"
                placeholder="Ask your co-writer"
                className="h-10 min-w-0 flex-1 text-ellipsis bg-transparent px-2 text-md placeholder:text-ink-3 focus:outline-none"
              />
            </>
          )}
          {text.trim() ? (
            <button
              type="submit"
              aria-label="Ask"
              className="pop-in grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pencil text-pencil-ink transition-colors hover:bg-pencil/90"
            >
              <ArrowUp className="h-5 w-5" />
            </button>
          ) : (
            <>
              <Button
                look="quiet"
                aria-expanded={browsing}
                onMouseDown={hold}
                onClick={() => setBrowsing(b => !b)}
                className={cn('px-3', browsing && 'bg-key-wash text-ink')}
              >
                <Lightbulb className="h-[18px] w-[18px]" />
                Ideas
              </Button>
              <Button
                look="cowriter"
                onMouseDown={hold}
                onClick={() => {
                  setBrowsing(false)
                  onWrite()
                }}
              >
                Write<span className="-ml-1 max-sm:hidden">the next lines</span>
              </Button>
            </>
          )}
        </form>
      )}
    </div>
  )
}
