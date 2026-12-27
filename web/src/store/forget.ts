import { accountKey, LEFT_KEYS_KEY, talksKey } from '@/utils/storage'
import { ais } from './aisSlice'
import { dropAccount } from './box'
import type created from './store'

type Store = Pick<typeof created, 'getState' | 'dispatch' | 'subscribe'>

interface Options {
  store: Store
  /** Ends the session in this browser. */
  signOut: () => Promise<unknown>
}

/** Nobody should wait for longer, whatever became of the page that keeps the stories. */
const LONGEST = 5_000

/** Waits for the store to get there. False when it takes too long. */
function until(store: Store, isSo: (state: ReturnType<Store['getState']>) => boolean) {
  return new Promise<boolean>(done => {
    if (isSo(store.getState())) return done(true)
    const stop = (so: boolean) => {
      clearTimeout(timer)
      unsubscribe()
      done(so)
    }
    const unsubscribe = store.subscribe(() => isSo(store.getState()) && stop(true))
    const timer = setTimeout(() => stop(false), LONGEST)
  })
}

/**
 * Story bibles and edits made while signed out, each under its story's id. They follow their stories into the
 * account, but some stay behind when that is interrupted.
 */
const SHELVES = ['halfwriter-bibles', 'halfwriter-edits']

/** Opens a database only if there is one. Making an empty one here would keep the app from setting it up. */
const openThere = (name: string) =>
  new Promise<IDBDatabase | undefined>((done, fail) => {
    const opening = indexedDB.open(name)
    opening.onupgradeneeded = () => opening.transaction!.abort()
    opening.onsuccess = () => done(opening.result)
    opening.onerror = () => (opening.error?.name === 'AbortError' ? done(undefined) : fail(opening.error))
  })

/** Removes what belongs to none of these stories. */
async function dropLeft(name: string, stories: object) {
  const db = await openThere(name)
  if (!db) return
  try {
    if (!db.objectStoreNames.contains('docs')) return
    await new Promise<void>((done, fail) => {
      const change = db.transaction('docs', 'readwrite')
      change.oncomplete = () => done()
      change.onabort = () => fail(change.error)
      const docs = change.objectStore('docs')
      const found = docs.getAllKeys()
      found.onsuccess = () => {
        for (const key of found.result as [string, string][]) if (!Object.hasOwn(stories, key[0])) docs.delete(key)
      }
    })
  } finally {
    db.close()
  }
}

/**
 * Removes what this browser holds for an account that was deleted: its copy of the stories and conversations, the
 * sign-in and, as with signing out, the AI keys. Stories written here while signed out, with their story bibles and
 * edits, other accounts and how the desk is arranged stay as they are. Fine to repeat.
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
    // keep.ts saves the writer's stories one last time as it puts them away.
    await until(store, state => state.memory.owner !== user)
  } finally {
    store.dispatch(ais.restored({}))
    localStorage.removeItem(LEFT_KEYS_KEY)
    clear()
    await dropAccount(user).catch(error => console.error('Something of the account was left in this browser:', error))
  }
  // Only with the signed-out stories on the desk is it sure what belongs to them.
  if (typeof indexedDB === 'undefined' || !(await until(store, s => s.memory.owner === null && s.desk.ready))) return
  const { projects } = store.getState().library
  await Promise.all(
    SHELVES.map(name =>
      dropLeft(name, projects).catch(error => console.error('Something was left in this browser:', error)),
    ),
  )
}
