import { desk } from '@/store/deskSlice'
import store from '@/store/store'

let next: (() => void) | undefined

/** Opens the window to connect an AI, right where the writer is. What they asked for goes on once one is there. */
export function askForAi(then?: () => void) {
  next = then
  store.dispatch(desk.connectingSet(true))
}

/** Closes the window. What was waiting for an AI goes on, or is forgotten when none came. */
export function closeAsk(connected: boolean) {
  const then = next
  next = undefined
  store.dispatch(desk.connectingSet(false))
  // After the window has given the focus back to the page.
  if (connected && then) setTimeout(then, 0)
}
