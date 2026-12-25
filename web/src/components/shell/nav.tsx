'use client'

import { usePathname, useRouter as useNextRouter } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

type Go = { mark: (href: string) => boolean; to: string | null }
const Nav = createContext<Go>({ mark: () => false, to: null })

/** Longest a click stays marked if its page never arrives. */
const GIVE_UP = 30_000

/**
 * Answers every click on a link straight away. The place being opened is marked
 * before its page has loaded, and a thin bar shows if that takes a moment.
 */
export function NavProvider({ children }: { children: ReactNode }) {
  const path = usePathname()
  const [to, setTo] = useState<string | null>(null)

  // Arriving anywhere, by click or by the back button, ends the wait.
  useEffect(() => setTo(null), [path])
  useEffect(() => {
    if (!to) return
    const timer = setTimeout(() => setTo(null), GIVE_UP)
    return () => clearTimeout(timer)
  }, [to])

  /** Marks where a click is going. True when it was handled here, with nothing to load. */
  const mark = useCallback((href: string) => {
    const url = new URL(href, location.href)
    if (url.origin !== location.origin) return false
    if (url.pathname !== location.pathname) {
      setTo(url.pathname)
      return false
    }
    if (url.hash) return false
    // Same page, other view: all of it is already here, so the server isn’t asked.
    setTo(null)
    if (url.search !== location.search) window.history.pushState(null, '', url)
    return true
  }, [])

  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
        return
      const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]')
      if (!link || link.hasAttribute('download')) return
      if (link.target && link.target !== '_self') return
      // Next’s own link does nothing once the click is marked as handled.
      if (mark(link.href)) e.preventDefault()
    }
    document.addEventListener('click', click, true)
    return () => document.removeEventListener('click', click, true)
  }, [mark])

  // Next loads linked pages early, but only in production.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    const timer = setTimeout(() => {
      const links = document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')
      compile([...links].map(a => a.pathname))
    }, 800)
    return () => clearTimeout(timer)
  }, [path])

  return (
    <Nav.Provider value={useMemo(() => ({ mark, to }), [mark, to])}>
      {to && (
        <div key={to} role="status" className="nav-wait">
          <span className="sr-only">Opening</span>
        </div>
      )}
      {children}
    </Nav.Provider>
  )
}

/** The current path, or the one just clicked. Use it to show where the writer is. */
export function usePlace() {
  const path = usePathname()
  return useContext(Nav).to ?? path
}

/** Next’s router, with the same instant answer that links give. */
export function useRouter() {
  const next = useNextRouter()
  const { mark } = useContext(Nav)
  return useMemo(
    () => ({
      ...next,
      push: (href: string) => {
        if (!mark(href)) next.push(href)
      },
    }),
    [mark, next],
  )
}

/** Loads pages that open from a menu or a button, so they are as quick as links. */
export function useWarm(paths: string[]) {
  const { prefetch } = useNextRouter()
  const all = paths.join(' ')
  useEffect(() => {
    const timer = setTimeout(() => {
      if (process.env.NODE_ENV === 'development') compile(all.split(' '))
      else all.split(' ').forEach(path => prefetch(path))
    }, 300)
    return () => clearTimeout(timer)
  }, [all, prefetch])
}

const compiled = new Set<string>()
let queue = Promise.resolve()

/**
 * Development only. A page compiles the first time it is asked for, which takes
 * seconds, so ask before the click does. One at a time keeps the computer usable.
 */
function compile(paths: string[]) {
  for (const path of paths) {
    if (compiled.has(path)) continue
    compiled.add(path)
    queue = queue.then(() => fetch(path).then(() => {}, () => {}))
  }
}
