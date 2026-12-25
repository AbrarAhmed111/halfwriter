import { browserKeys, type AiId, type ApiKey, type KeyRow, type SavedKey } from '@/utils/ais'
import { uid } from '@/utils/text'
import { ais } from './aisSlice'
import created from './store'

type Store = typeof created

/** One writer's saved keys. Every call throws when the account or server can't be reached. */
export interface KeyCloud {
  /** Oldest first. */
  list(): Promise<KeyRow[]>
  /** False when the account already has this key. */
  add(row: KeyRow): Promise<boolean>
  remove(id: string): Promise<void>
  /** Has the server encrypt a key, for this id and AI only. */
  seal(id: string, provider: AiId, secret: string): Promise<{ sealed: string; fingerprint: string }>
}

export interface Keys {
  /** Says who is signed in, null for nobody, and loads their keys. */
  open(user: string | null): Promise<void>
  refresh(): Promise<void>
  add(ai: AiId, secret: string): Promise<'added' | 'taken' | 'failed'>
  /** False when the account couldn't be reached. The key is back in its place then. */
  remove(ai: AiId, id: string): Promise<boolean>
  putBack(ai: AiId, key: ApiKey, index: number): Promise<boolean>
  /** Moves this browser's keys into the account. False when some of them had to stay. */
  saveBrowserKeys(): Promise<boolean>
}

interface Options {
  cloudFor: (user: string) => Promise<KeyCloud>
  store: Pick<Store, 'getState' | 'dispatch'>
}

/** One writer's stay. Signing in again starts a new one, so late results can be told apart. */
interface Session {
  user: string | null
  /** Settles once every change asked for so far has. Never rejects. */
  queue: Promise<unknown>
  loading?: Promise<void>
}

const TOO_LONG = 8_000

/** Keeps AI keys in the writer's account when signed in, and in this browser when not. */
export function createKeys({ cloudFor, store }: Options): Keys {
  /** Undefined until it is known who is signed in. */
  let session: Session | undefined
  let known = () => {}
  const opened = new Promise<void>(done => (known = done))

  /** Goes up with every change, so a list asked for before one can be told to be old. */
  let count = 0
  /** The last thing asked of each key. Only that one may still show or hide it. */
  const latest = new Map<string, number>()
  const claim = (id: string) => {
    const mark = ++count
    latest.set(id, mark)
    return () => latest.get(id) === mark
  }

  async function current() {
    if (!session) {
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([opened, new Promise(done => (timer = setTimeout(done, TOO_LONG)))])
      clearTimeout(timer)
    }
    return session
  }

  /** Runs one change after the ones before it, unless the writer has left by then. */
  function change<T>(mine: Session, run: (cloud: KeyCloud) => Promise<T>) {
    count++
    const result = mine.queue.then(async () => {
      const cloud = await cloudFor(mine.user!)
      if (session !== mine) throw new Error('The writer changed')
      return run(cloud)
    })
    mine.queue = result.catch(() => {})
    return result
  }

  /** Null when the account already has this key. */
  async function save(mine: Session, cloud: KeyCloud, ai: AiId, id: string, secret: string) {
    const plain = secret.trim()
    const { sealed, fingerprint } = await cloud.seal(id, ai, plain)
    if (session !== mine) throw new Error('The writer changed')
    const row = { sealed, fingerprint, last4: plain.slice(-4), created_at: new Date().toISOString() }
    const isNew = await cloud.add({ id, provider: ai, ...row })
    return isNew ? ({ user: mine.user!, ...row } satisfies SavedKey) : null
  }

  async function read(mine: Session) {
    while (session === mine) {
      // A list read halfway through a change could show either side of it.
      let queue
      do await (queue = mine.queue)
      while (queue !== mine.queue)
      const mark = count
      const rows = await (await cloudFor(mine.user!)).list()
      if (session !== mine) return
      if (mark === count) {
        store.dispatch(ais.savedLoaded({ user: mine.user!, rows }))
        return
      }
    }
  }

  /** Never throws: the keys already here stay until the account can be reached. */
  async function load(mine: Session | undefined) {
    if (!mine?.user) return
    await (mine.loading ??= read(mine)
      .catch(() => {})
      .finally(() => (mine.loading = undefined)))
  }

  const keysOf = (ai: AiId) => store.getState().ais[ai]?.keys ?? []

  return {
    async open(user) {
      // First, so one writer's keys never wait on the network to leave another's screen.
      store.dispatch(ais.savedKept(user))
      if (session?.user !== user) session = { user, queue: Promise.resolve() }
      known()
      await load(session)
    },

    refresh: () => load(session),

    async add(ai, secret) {
      const mine = await current()
      if (!mine) return 'failed'
      if (!mine.user) {
        store.dispatch(ais.keyAdded(ai, secret))
        return 'added'
      }
      const id = uid('key')
      try {
        const saved = await change(mine, cloud => save(mine, cloud, ai, id, secret))
        if (saved) {
          if (session === mine) store.dispatch(ais.keySaved({ ai, id, saved }))
          return 'added'
        }
      } catch {
        return 'failed'
      }
      // The last try may have been saved without us hearing back. The list shows it.
      await load(mine)
      return 'taken'
    },

    async remove(ai, id) {
      const index = keysOf(ai).findIndex(k => k.id === id)
      const key = keysOf(ai)[index]
      if (!key) return true
      const isLatest = claim(id)
      store.dispatch(ais.keyRemoved({ ai, key: id }))
      if (!key.saved) return true
      const mine = await current()
      if (mine && mine.user !== key.saved.user) return false
      try {
        if (!mine) throw new Error('Nobody is known to be signed in')
        await change(mine, cloud => cloud.remove(id))
        return true
      } catch {
        if (session === mine && isLatest()) store.dispatch(ais.keyPut({ ai, key, index }))
        return false
      }
    },

    async putBack(ai, key, index) {
      const { id, saved } = key
      const isLatest = claim(id)
      if (!saved) {
        store.dispatch(ais.keyPut({ ai, key, index }))
        return true
      }
      const mine = await current()
      if (mine?.user !== saved.user) return false
      store.dispatch(ais.keyPut({ ai, key, index }))
      const { user: _, ...row } = saved
      try {
        const isNew = await change(mine, cloud => cloud.add({ id, provider: ai, ...row }))
        // It may be there under another id, if it was added again meanwhile.
        if (!isNew) await load(mine)
        return true
      } catch {
        if (session === mine && isLatest()) store.dispatch(ais.keyRemoved({ ai, key: id }))
        return false
      }
    },

    async saveBrowserKeys() {
      const mine = await current()
      if (!mine?.user) return false
      let stale = false
      const move = async (ai: AiId, { id, secret }: ApiKey) => {
        const isHere = () => keysOf(ai).some(k => k.id === id && !k.saved)
        try {
          await change(mine, async cloud => {
            if (!isHere()) return
            const saved = await save(mine, cloud, ai, id, secret!)
            if (session !== mine) return
            if (!saved) {
              store.dispatch(ais.keyRemoved({ ai, key: id }))
              stale = true
            } else if (isHere()) store.dispatch(ais.keySaved({ ai, id, saved }))
            else {
              // Removed while it was being saved. If this fails, the list shows it again.
              stale = true
              await cloud.remove(id)
            }
          })
          return true
        } catch {
          return false
        }
      }
      const moved = await Promise.all(
        browserKeys(store.getState().ais).map(({ ai, key }) => move(ai, key)),
      )
      if (stale) await load(mine)
      return moved.every(Boolean)
    },
  }
}

// The account's client is bigger than most pages, so it loads when first needed.
export const keys = createKeys({
  cloudFor: user => import('@/lib/keyCloud').then(m => m.keyCloudFor(user)),
  store: created,
})
