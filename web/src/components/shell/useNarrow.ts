import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 639px)'
const listen = (changed: () => void) => {
  const width = window.matchMedia(QUERY)
  width.addEventListener('change', changed)
  return () => width.removeEventListener('change', changed)
}

/** Whether the screen is as narrow as a phone's. For what differs in more than its looks. */
export const useNarrow = () => useSyncExternalStore(listen, () => window.matchMedia(QUERY).matches, () => false)
