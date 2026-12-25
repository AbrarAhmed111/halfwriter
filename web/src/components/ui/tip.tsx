'use client'

import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/utils/text'
import { Keys } from './bits'

/** Tooltip for controls whose label is an icon. */
export function Tip({
  label,
  keys,
  side = 'bottom',
  children,
}: {
  label: string
  keys?: string
  side?: 'bottom' | 'top' | 'right'
  children: ReactElement
}) {
  const id = useId()
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!at) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setAt(null)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [at])

  const show = (target: HTMLElement, delay: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const box = target.getBoundingClientRect()
      if (side === 'right')
        setAt({ x: box.right + 8, y: box.top + box.height / 2 })
      else
        setAt({
          x: Math.min(Math.max(box.left + box.width / 2, 70), window.innerWidth - 70),
          y: side === 'bottom' ? box.bottom + 7 : box.top - 7,
        })
    }, delay)
  }
  const hide = () => {
    clearTimeout(timer.current)
    setAt(null)
  }

  return (
    <>
      {cloneElement(children, {
        'aria-describedby': at ? id : undefined,
        onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
          if (e.pointerType === 'mouse') show(e.currentTarget, 420)
        },
        onPointerLeave: hide,
        onPointerDown: hide,
        // Someone moving by keyboard has no pointer to rest on the button.
        onFocus: (e: React.FocusEvent<HTMLElement>) => {
          if (e.currentTarget.matches(':focus-visible')) show(e.currentTarget, 250)
        },
        onBlur: hide,
      })}
      {at &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            style={{ left: at.x, top: at.y }}
            className={cn(
              'fade-in pointer-events-none fixed z-[90] flex items-center gap-2 whitespace-nowrap rounded-[10px] bg-ink px-2.5 py-1.5 text-xs font-semibold text-paper',
              side === 'bottom' && '-translate-x-1/2',
              side === 'top' && '-translate-x-1/2 -translate-y-full',
              side === 'right' && '-translate-y-1/2',
            )}
          >
            {label}
            {keys && <Keys keys={keys} inverse />}
          </div>,
          document.body,
        )}
    </>
  )
}

export function IconButton({
  label,
  keys,
  tip = 'bottom',
  active,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  keys?: string
  tip?: 'bottom' | 'top' | 'right'
  active?: boolean
  children: ReactNode
}) {
  return (
    <Tip label={label} keys={keys} side={tip}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        className={cn(
          'grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink disabled:pointer-events-none disabled:opacity-40 coarse:h-10 coarse:w-10 [&_svg]:h-[18px] [&_svg]:w-[18px]',
          active && 'bg-key-wash text-ink hover:bg-key-wash',
          className,
        )}
        {...rest}
      >
        {children}
      </button>
    </Tip>
  )
}
