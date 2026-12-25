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

/** Something is wrong with this one key, so others may still go through. Never says what. */
export class KeyRefused extends Error {}

/** Someone is watching a button, so this gives up sooner than saving stories does. */
const TOO_LONG = 20_000

/** Fails once it takes too long, even when what it waits for can't be stopped. */
export async function within<T>(run: (signal: AbortSignal) => Promise<T>) {
  const limit = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => {
      limit.abort()
      fail(new Error('Took too long'))
    }, TOO_LONG)
  })
  try {
    return await Promise.race([run(limit.signal), late])
  } finally {
    clearTimeout(timer)
  }
}

export interface Keys {
  /** Says who is signed in, null for nobody, and loads their keys. */
  open(user: string | null): Promise<void>
  refresh(): Promise<void>
  /**
   * Says 'left' when the writer changed on the way, so whoever is here now needn't hear of it,
   * and 'refused' when this key can't be saved however often it is tried.
   */
  add(ai: AiId, secret: string): Promise<'added' | 'taken' | 'refused' | 'failed' | 'left'>
  /** False when the account couldn't be reached. The key is back in its place then. */
  remove(ai: AiId, id: string): Promise<boolean>
  /** False when the key is gone and has to be added again. */
  putBack(ai: AiId, key: ApiKey, index: number): Promise<boolean>
  /**
   * Moves this browser's keys, or only these, into the account. Not ok when some had to stay.
   * The ones the account already had are listed there under another id.
   */
  saveBrowserKeys(only?: string[]): Promise<{ ok: boolean; already: string[] }>
  /** Tells later on whether the writer here now has stayed, without signing out in between. */
  stay(): () => boolean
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

/** How long to wait to hear who is signed in. */
const UNKNOWN = 8_000

/** Shorter keys would give too much of themselves away. */
const SHOW_END = 8

/** Keeps AI keys in the writer's account when signed in, and in this browser when not. */
export function createKeys({ cloudFor, store }: Options): Keys {
  /** Undefined until it is known who is signed in. */
  let session: Session | undefined
  let first: Session | undefined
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

  /** Keys whose last removal failed, so the account still has them as far as we know. */
  const undeleted = new Set<string>()

  const reach = (mine: Session) => within(() => cloudFor(mine.user!))

  async function current() {
    if (!session) {
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([opened, new Promise(done => (timer = setTimeout(done, UNKNOWN)))])
      clearTimeout(timer)
    }
    return session
  }

  /** Runs one change after the ones before it, unless the writer has left by then. */
  function change<T>(mine: Session, run: (cloud: KeyCloud) => Promise<T>) {
    count++
    const result = mine.queue.then(async () => {
      const cloud = await reach(mine)
      if (session !== mine) throw new Error('The writer changed')
      return run(cloud)
    })
    mine.queue = result
      .catch(() => {})
      .then(() => {
        if (!session || session === mine || session.user !== mine.user) return
        // The writer left and came back meanwhile. A list asked for since may have missed this.
        count++
        void load(session)
      })
    return result
  }

  /** Null when the account already has this key. */
  async function save(mine: Session, cloud: KeyCloud, ai: AiId, id: string, secret: string) {
    const plain = secret.trim()
    const { sealed, fingerprint } = await cloud.seal(id, ai, plain)
    if (session !== mine) throw new Error('The writer changed')
    const last4 = plain.length < SHOW_END ? '' : plain.slice(-4)
    const row = { sealed, fingerprint, last4, created_at: new Date().toISOString() }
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
      const rows = await (await reach(mine)).list()
      if (session !== mine) return
      if (mark === count) {
        undeleted.clear()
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
      first ??= session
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
        if (session !== mine) return 'left'
        if (saved) {
          store.dispatch(ais.keySaved({ ai, id, saved }))
          return 'added'
        }
      } catch (error) {
        if (session !== mine) return 'left'
        return error instanceof KeyRefused ? 'refused' : 'failed'
      }
      // The last try may have been saved without us hearing back. The list shows it.
      await load(mine)
      return session === mine ? 'taken' : 'left'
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
        undeleted.delete(id)
        return true
      } catch {
        undeleted.add(id)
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
      const isStill = !mine && undeleted.has(id)
      if (!isStill && mine?.user !== saved.user) return false
      store.dispatch(ais.keyPut({ ai, key, index }))
      if (!mine) return true
      const { user: _, ...row } = saved
      try {
        const isNew = await change(mine, cloud => cloud.add({ id, provider: ai, ...row }))
        // It may be there under another id, if it was added again meanwhile.
        if (!isNew) await load(mine)
        return true
      } catch {
        // The removal failed too, so the key never left the account.
        if (undeleted.has(id)) {
          void load(mine)
          return true
        }
        if (session === mine && isLatest()) store.dispatch(ais.keyRemoved({ ai, key: id }))
        return false
      }
    },

    async saveBrowserKeys(only) {
      const already: string[] = []
      const mine = await current()
      if (!mine?.user) return { ok: false, already }
      let stale = false
      let failed = false
      // One at a time, so another change never waits behind all of them.
      for (const { ai, key } of browserKeys(store.getState().ais)) {
        const { id, secret } = key
        if (only && !only.includes(id)) continue
        const isHere = () => keysOf(ai).some(k => k.id === id && !k.saved)
        try {
          await change(mine, async cloud => {
            if (!isHere()) return
            const saved = await save(mine, cloud, ai, id, secret!)
            if (session !== mine) throw new Error('The writer changed')
            if (!saved) {
              store.dispatch(ais.keyRemoved({ ai, key: id }))
              already.push(id)
              stale = true
            } else if (isHere()) store.dispatch(ais.keySaved({ ai, id, saved }))
            else {
              // Removed while it was being saved. If this fails, the list shows it again.
              stale = true
              await cloud.remove(id)
            }
          })
        } catch (error) {
          failed = true
          // Any other failure would only repeat, slowly, for the rest.
          if (!(error instanceof KeyRefused)) break
        }
      }
      if (failed) {
        // A save may have gone through without us hearing back. The writer needn't wait for that.
        void load(mine)
        return { ok: false, already }
      }
      if (stale) await load(mine)
      return { ok: true, already }
    },

    stay() {
      const mine = session
      // Asked before anyone is known, it means the first writer to be.
      return () => session === (mine ?? first)
    },
  }
}

// The account's client is bigger than most pages, so it loads when first needed.
export const keys = createKeys({
  cloudFor: user => import('@/lib/keyCloud').then(m => m.keyCloudFor(user)),
  store: created,
})
