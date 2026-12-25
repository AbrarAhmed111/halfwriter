'use client'

import { X } from 'lucide-react'
import {
  cloneElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/utils/text'

export interface Anchor {
  left: number
  right: number
  top: number
  bottom: number
}

/** Floating panel kept inside the viewport and clear of its anchor. */
export function Floating({
  anchor,
  align = 'start',
  onClose,
  className,
  children,
  prefer = 'below',
  minLeft = 8,
  label,
}: {
  anchor: Anchor
  align?: 'start' | 'end' | 'center'
  onClose?: () => void
  className?: string
  children: ReactNode
  prefer?: 'below' | 'above'
  /** Furthest left it may reach, so it stays off whatever is beside it. */
  minLeft?: number
  label?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  const { left, right, top, bottom } = anchor

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const place = () => {
      const w = el.offsetWidth
      const h = el.offsetHeight
      const x =
        align === 'start' ? left : align === 'end' ? right - w : (left + right) / 2 - w / 2
      const below = bottom + 8
      const above = top - h - 8
      const fitsBelow = below + h < window.innerHeight - 8
      const y =
        prefer === 'above' ? (above > 8 ? above : below) : fitsBelow || above < 8 ? below : above
      setAt({
        left: Math.max(8, Math.min(Math.max(x, minLeft), window.innerWidth - w - 8)),
        top: Math.max(8, Math.min(y, window.innerHeight - h - 8)),
      })
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(el)
    return () => watch.disconnect()
  }, [left, right, top, bottom, align, prefer, minLeft])

  useEffect(() => {
    if (!onClose) return
    const down = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('keydown', key, true)
    }
  }, [onClose])

  return createPortal(
    <div
      ref={box}
      role={label ? 'dialog' : undefined}
      aria-label={label}
      style={at ?? { left: 0, top: 0, visibility: 'hidden' }}
      className={cn(
        'pop-in fixed z-[70] rounded-lg bg-raised text-ink shadow-pop',
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  )
}

export interface MenuItem {
  label: string
  icon?: ReactNode
  hint?: ReactNode
  danger?: boolean
  disabled?: boolean
  checked?: boolean
  onSelect: () => void
}

export function Menu({
  trigger,
  items,
  align = 'end',
  label,
  header,
}: {
  trigger: ReactElement
  items: (MenuItem | 'divider')[]
  align?: 'start' | 'end'
  label: string
  header?: ReactNode
}) {
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  const close = () => {
    setAnchor(null)
    opener.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (anchor)
      requestAnimationFrame(() =>
        list.current?.querySelector<HTMLElement>('[role^=menuitem]:not(:disabled)')?.focus(),
      )
  }, [anchor])

  const move = (e: React.KeyboardEvent) => {
    const all = [
      ...(list.current?.querySelectorAll<HTMLElement>('[role^=menuitem]:not(:disabled)') ?? []),
    ]
    const index = all.indexOf(document.activeElement as HTMLElement)
    const go = (i: number) => {
      e.preventDefault()
      all[(i + all.length) % all.length]?.focus()
    }
    if (e.key === 'ArrowDown') go(index + 1)
    if (e.key === 'ArrowUp') go(index - 1)
    if (e.key === 'Home') go(0)
    if (e.key === 'End') go(all.length - 1)
    if (e.key === 'Tab') close()
  }

  return (
    <>
      {cloneElement(trigger, {
        'aria-haspopup': 'menu',
        'aria-expanded': Boolean(anchor),
        onClick: (e: React.MouseEvent<HTMLElement>) => {
          e.stopPropagation()
          e.preventDefault()
          opener.current = e.currentTarget
          const { left, right, top, bottom } = e.currentTarget.getBoundingClientRect()
          setAnchor(anchor ? null : { left, right, top, bottom })
        },
      })}
      {anchor && (
        <Floating anchor={anchor} align={align} onClose={close}>
          {header}
          <div ref={list} role="menu" aria-label={label} onKeyDown={move} className="min-w-56 p-1.5">
            {items.map((item, i) =>
              item === 'divider' ? (
                <div key={i} role="separator" className="mx-2.5 my-1.5 h-px bg-line" />
              ) : (
                <button
                  key={item.label}
                  type="button"
                  role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                  aria-checked={item.checked}
                  disabled={item.disabled}
                  onClick={e => {
                    e.stopPropagation()
                    close()
                    item.onSelect()
                  }}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left text-base font-medium outline-none transition-colors hover:bg-desk-soft focus-visible:bg-desk-soft disabled:opacity-40 coarse:py-3 [&_svg]:h-[18px] [&_svg]:w-[18px] [&_svg]:shrink-0 [&_svg]:text-ink-3',
                    item.danger && 'text-proof [&_svg]:text-proof',
                    item.checked && 'bg-desk-soft font-semibold',
                  )}
                >
                  {item.icon}
                  <span className="flex-1">{item.label}</span>
                  {item.hint && <span className="text-xs text-ink-3">{item.hint}</span>}
                </button>
              ),
            )}
          </div>
        </Floating>
      )}
    </>
  )
}

export function Dialog({
  open,
  onClose,
  title,
  children,
  className,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={e => e.target === e.currentTarget && onClose()}
      className={cn(
        'm-auto w-[min(30rem,calc(100vw-2rem))] overscroll-contain rounded-xl bg-raised p-0 text-ink shadow-pop backdrop:bg-black/35 pop-in dark:backdrop:bg-black/60',
        className,
      )}
    >
      {open && (
        <div className="p-6 sm:p-7">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="text-xl font-bold tracking-tight">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-desk-soft hover:text-ink coarse:h-10 coarse:w-10"
            >
              <X className="h-[18px] w-[18px]" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}
