'use client'

import { GripVertical } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { aiOf, type AiId } from '@/utils/ais'
import { cn } from '@/utils/text'

interface Box {
  top: number
  height: number
}

/** The place a dragged row would take: past each row whose middle its leading edge has crossed. */
export function landing(boxes: Box[], from: number, by: number) {
  const { top, height } = boxes[from]
  const middle = (i: number) => boxes[i].top + boxes[i].height / 2
  let to = from
  while (to < boxes.length - 1 && top + height + by > middle(to + 1)) to++
  while (to > 0 && top + by < middle(to - 1)) to--
  return to
}

export function moved<T>(list: T[], from: number, to: number) {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

interface Drag {
  ids: AiId[]
  boxes: Box[]
  from: number
  to: number
  by: number
  /** Where on the page it was picked up. */
  start: number
}

/** The AIs in the order they are asked, moved by dragging or with the arrow keys. */
export function AiOrder({
  ids,
  rest,
  onOrder,
  children,
}: {
  /** The ones that can be asked, first to last. */
  ids: AiId[]
  /** Listed below them, and staying put. */
  rest: AiId[]
  onOrder: (next: AiId[]) => void
  children: (id: AiId, grip: ReactNode) => ReactNode
}) {
  const list = useRef<HTMLUListElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [said, setSaid] = useState('')
  const canMove = ids.length > 1

  const put = (from: number, to: number) => {
    if (from === to) return
    onOrder(moved(ids, from, to))
    setSaid(`${aiOf(ids[from]).name} is now ${to + 1} of ${ids.length}`)
  }

  const pickUp = (e: PointerEvent<HTMLButtonElement>, from: number) => {
    if (e.button !== 0 || !list.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const boxes = [...list.current.children].slice(0, ids.length).map(row => {
      const { top, height } = row.getBoundingClientRect()
      return { top: top + window.scrollY, height }
    })
    setDrag({ ids, boxes, from, to: from, by: 0, start: e.pageY })
  }

  const follow = (e: PointerEvent) => {
    if (!drag) return
    const { boxes, from, start } = drag
    const last = boxes[boxes.length - 1]
    const { top, height } = boxes[from]
    const by = Math.max(
      boxes[0].top - top,
      Math.min(last.top + last.height - top - height, e.pageY - start),
    )
    setDrag({ ...drag, by, to: landing(boxes, from, by) })
  }

  const drop = () => {
    if (!drag) return
    setDrag(null)
    // A key may have come or gone meanwhile, and the places would be wrong.
    if (drag.ids.join() === ids.join()) put(drag.from, drag.to)
  }

  const press = (e: KeyboardEvent<HTMLButtonElement>, from: number) => {
    if (e.key === 'Escape') return setDrag(null)
    const to = from + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0)
    if (to === from || drag) return
    e.preventDefault()
    if (to < 0 || to >= ids.length) return
    const grip = e.currentTarget
    // Moving a row in the page drops its focus.
    flushSync(() => put(from, to))
    grip.focus()
  }

  /** How far a row is from its usual place while another one is dragged. */
  const shift = (i: number) => {
    if (!drag || i >= drag.ids.length) return 0
    const { from, to, by, boxes } = drag
    if (i === from) return by
    if (i > from && i <= to) return -boxes[from].height
    if (i < from && i >= to) return boxes[from].height
    return 0
  }

  return (
    <>
      {canMove && (
        <p className="mb-2 text-ink-2">
          The one at the top helps first. When it can’t, the next one takes over. Drag to change the
          order.
        </p>
      )}
      <ul ref={list} className={cn('-mx-3', drag && 'select-none')}>
        {[...ids, ...rest].map((id, i) => {
          const isDragged = drag?.from === i
          return (
            <li
              key={id}
              style={drag ? { transform: `translateY(${shift(i)}px)` } : undefined}
              className={cn(
                'rounded-lg',
                drag && !isDragged && 'transition-transform duration-150 ease-out',
                isDragged && 'relative z-10 bg-raised shadow-pop',
              )}
            >
              {children(
                id,
                canMove &&
                  (i < ids.length ? (
                    <button
                      type="button"
                      aria-label={`Move ${aiOf(id).name}, ${i + 1} of ${ids.length}. Use the up and down arrow keys`}
                      className={cn(
                        '-ml-2 grid h-10 w-7 shrink-0 touch-none place-items-center rounded text-ink-3 hover:text-ink',
                        isDragged ? 'cursor-grabbing' : 'cursor-grab',
                      )}
                      onPointerDown={e => pickUp(e, i)}
                      onPointerMove={follow}
                      onPointerUp={drop}
                      onPointerCancel={() => setDrag(null)}
                      onKeyDown={e => press(e, i)}
                    >
                      <GripVertical className="h-4 w-4" />
                    </button>
                  ) : (
                    <span className="-ml-2 w-7 shrink-0" />
                  )),
              )}
            </li>
          )
        })}
      </ul>
      <p role="status" className="sr-only">
        {said}
      </p>
    </>
  )
}
