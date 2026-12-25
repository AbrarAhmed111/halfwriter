'use client'

import toast from 'react-hot-toast'
import { Tick } from './done'

type Look = 'plain' | 'done' | 'oops'

const UNDO = 6000
let last = ''

function show(text: string, look: Look, undo?: () => void) {
  toast.dismiss(last)
  last = toast.custom(
    t => (
      <div
        className={`toast flex items-center gap-3 rounded-full bg-ink py-2 pr-2 text-base font-semibold text-paper shadow-pop transition-[opacity,transform] duration-200 ease-out ${
          look === 'plain' ? 'pl-5' : 'pl-2.5'
        } ${t.visible ? 'toast-in' : ''}`}
        style={{
          opacity: t.visible ? 1 : 0,
          transform: t.visible ? 'none' : 'translateY(6px)',
        }}
      >
        {look === 'done' && (
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-good text-paper">
            <Tick className="[&_.draw]:[animation-delay:120ms]" />
          </span>
        )}
        {look === 'oops' && (
          <span
            aria-hidden
            className="nudge grid h-7 w-7 shrink-0 place-items-center rounded-full bg-draft font-bold text-paper"
          >
            !
          </span>
        )}
        <span className="py-1 pr-2">{text}</span>
        {undo && (
          <button
            type="button"
            className="relative overflow-hidden rounded-full bg-paper/15 px-3.5 py-1.5 text-sm hover:bg-paper/25"
            onClick={() => {
              undo()
              toast.dismiss(t.id)
            }}
          >
            {/* Runs down with the time left to change your mind. */}
            <span
              aria-hidden
              className="undo-time absolute inset-0 origin-left bg-paper/15"
              style={{ animationDuration: `${UNDO}ms` }}
            />
            <span className="relative">Undo</span>
          </button>
        )}
      </div>
    ),
    { duration: undo ? UNDO : 2800, position: 'bottom-center' },
  )
}

/** Confirms what just happened and, where it can be, offers the way back. One at a time. */
export const notify = (text: string, undo?: () => void) =>
  show(text, 'plain', undo)

/** The same, for something that went right. */
export const notifyDone = (text: string, undo?: () => void) =>
  show(text, 'done', undo)

/** The same, for something that couldn’t be done. */
export const notifyOops = (text: string) => show(text, 'oops')
