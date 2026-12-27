import { accountKey, LEFT_KEYS_KEY, talksKey } from '@/utils/storage'
import { ais } from './aisSlice'
import type created from './store'

type Store = Pick<typeof created, 'getState' | 'dispatch' | 'subscribe'>

interface Options {
  store: Store
  /** Ends the session in this browser. */
  signOut: () => Promise<unknown>
}

/** Nobody should wait for longer, whatever became of the page that keeps the stories. */
const LONGEST = 5_000

/** Resolves once keep.ts has put the writer's stories away, which saves them one last time. */
function putAway(store: Store, user: string) {
  return new Promise<void>(done => {
    const isAway = () => store.getState().memory.owner !== user
    if (isAway()) return done()
    const stop = () => {
      clearTimeout(timer)
      unsubscribe()
      done()
    }
    const unsubscribe = store.subscribe(() => isAway() && stop())
    const timer = setTimeout(stop, LONGEST)
  })
}

/**
 * Removes what this browser holds for an account that was deleted: its copy of the stories and conversations, the
 * sign-in and, as with signing out, the AI keys. Stories written here while signed out, other accounts and how the
 * desk is arranged stay as they are. Fine to repeat.
 */
export async function forgetAccount(user: string, { store, signOut }: Options) {
  const places = [accountKey(user), talksKey(user)]
  const clear = () => places.forEach(place => localStorage.removeItem(place))
  // Another tab with these stories open saves them once more as it closes them.
  window.addEventListener('storage', e => {
    if (e.key && places.includes(e.key) && e.newValue !== null) localStorage.removeItem(e.key)
  })
  try {
    await signOut()
    await putAway(store, user)
  } finally {
    store.dispatch(ais.restored({}))
    localStorage.removeItem(LEFT_KEYS_KEY)
    clear()
  }
}
