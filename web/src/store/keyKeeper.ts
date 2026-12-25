import { AIS_KEY, readSaved, writeSaved } from '@/utils/storage'
import aisReducer, { ais, cleaned } from './aisSlice'
import created from './store'

type Store = Pick<typeof created, 'getState' | 'dispatch' | 'subscribe'>

const stored = () => {
  try {
    return localStorage.getItem(AIS_KEY)
  } catch {
    return null
  }
}

/** Keeps the AI keys in this browser's storage, level with every other open tab. */
export function createKeyKeeper(store: Store) {
  /** Undefined until it is known who is signed in. */
  let writer: string | null | undefined
  /** What storage held when this tab last read or wrote it. */
  let seen: string | null | undefined
  let kept = store.getState().ais

  /** Shows what storage holds, except saved keys of anyone but the writer here. */
  function take() {
    seen = stored()
    const found = cleaned(readSaved(AIS_KEY))
    // Set first, so this isn't written back. Two tabs could answer each other forever.
    kept = writer === undefined ? found : aisReducer(found, ais.savedKept(writer))
    store.dispatch(ais.restored(kept))
  }

  return {
    /** Opens the stored keys and saves them as they change. */
    start() {
      take()
      // A key removed in one tab must not come back from another.
      const follow = (e: StorageEvent) => {
        if (e.key === AIS_KEY) take()
      }
      window.addEventListener('storage', follow)
      const unsubscribe = store.subscribe(() => {
        const next = store.getState().ais
        if (next === kept) return
        kept = next
        writeSaved(AIS_KEY, kept)
        seen = stored()
      })
      return () => {
        unsubscribe()
        window.removeEventListener('storage', follow)
      }
    },

    /**
     * Says who is signed in now. A tab that slept may hear this before it hears that its keys
     * are old, and would save them over newer ones. Storage nobody else changed is left alone,
     * because it lacks whatever it had no room for.
     */
    turn(next: string | null) {
      const now = stored()
      if (now !== null && now !== seen) take()
      writer = next
    },
  }
}

export const keyKeeper = createKeyKeeper(created)
