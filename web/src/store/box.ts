import { nanoid } from '@reduxjs/toolkit'
import { accountKey, readSaved, SEEN_KEY, talksKey } from '@/utils/storage'
import { alike } from './sync'

// Where this browser keeps stories and conversations. Each is a row of its own, so two tabs with
// different stories open never write over each other. A row changed in two tabs is kept twice.

/** A story or conversation as it is kept here. */
export interface Kept<T> {
  /** Missing once it is deleted here and the account has still to hear of it. */
  it?: T
  /** The version it was last level with in the account, and the one being sent. */
  rev?: string
  sent?: string
  /** Not in the account yet. */
  dirty?: boolean
}
export type Things<T> = Map<string, Kept<T>>

/** One writer's stories, or their conversations. */
export interface Place<T> {
  name: string
  /** No account has these too, so this copy is the only one. */
  lone: boolean
  /** Where they were kept before, and still are in a browser without a database. */
  old: {
    raw: () => string | null
    read: () => Things<T> | undefined
    /** Throws when there is no room. */
    write: (things: Things<T>) => void
    drop: () => void
  }
  /** Both versions in one. Without it, the other version becomes a copy at the next visit. */
  mix?: (theirs: T, mine: T) => T
  copy?: (it: T, id: string, taken: (id: string) => boolean) => { id: string; it: T }
  /** Makes something whole of what was changed in it, when the rest is gone. */
  fill: (id: string, some: Partial<T>) => T
}

interface Row<T> extends Kept<T> {
  place: string
  id: string
  /** Empty for the version in use. Otherwise the tab whose version was put aside. */
  side: string
  /** Changes with every save, and names the tab that made it. */
  stamp: string
  tab: string
  born: number
  /** What it looked like when it moved here, so an old copy that turns up again is known. */
  seed?: string
}

/** What a closing tab had no time to save. */
interface Last<T> extends Omit<Kept<T>, 'it'> {
  id: string
  was?: string
  stamp: string
  gone?: boolean
  /** Only what changed, because this has to fit in a small place. */
  some?: Partial<T>
  cut?: string[]
}

const NAME = 'halfwriter'
const ROWS = 'rows'
const TOO_LONG = 5_000
const AGAIN = 5_000
const LAST = 'halfwriter-last-words|'
/** Set once writing is in the database. Finding it shut then never looks like having no stories. */
const MOVED = 'halfwriter-moved'
/** Written after a save, so other tabs hear of it. */
export const CHANGED = 'halfwriter-changed'

/** Places of deleted accounts. A tab that still has one open must not fill it again. */
const DROPPED = 'halfwriter-dropped'
const isDropped = (name: string) => (readSaved<string[]>(DROPPED) ?? []).includes(name)

const TAB = nanoid(8)

/** The stories are here, but this browser won't open them now. */
export class Shut extends Error {}

const asked = <T,>(request: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    request.onsuccess = () => done(request.result)
    request.onerror = () => fail(request.error)
  })

let opening: Promise<IDBDatabase> | undefined
const database = () =>
  (opening ??= new Promise<IDBDatabase>((done, fail) => {
    const request = indexedDB.open(NAME, 1)
    // Some browsers never answer. Better to say so than to show an empty page forever.
    const late = setTimeout(() => fail(new Error('The database does not answer')), TOO_LONG)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(ROWS, { keyPath: ['place', 'id', 'side'] })
    }
    request.onerror = () => (clearTimeout(late), fail(request.error))
    request.onsuccess = () => {
      clearTimeout(late)
      const db = request.result
      db.onclose = () => (opening = undefined)
      db.onversionchange = () => {
        db.close()
        opening = undefined
      }
      done(db)
    }
  }).catch(error => {
    opening = undefined
    throw error
  }))

/** Resolves once everything `use` did is stored. When any of it fails, none of it is. */
async function within<T>(mode: IDBTransactionMode, use: (rows: IDBObjectStore) => Promise<T>) {
  // Strict, so “saved” also holds when the power goes.
  const start = async () => (await database()).transaction(ROWS, mode, { durability: 'strict' })
  const tx = await start().catch(() => {
    // The browser may have closed it while the tab slept.
    opening = undefined
    return start()
  })
  const over = new Promise<void>((done, fail) => {
    tx.oncomplete = () => done()
    tx.onabort = () => fail(tx.error ?? new Error('Saving was stopped'))
  })
  over.catch(() => {})
  try {
    const out = await use(tx.objectStore(ROWS))
    await over
    return out
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // It already ended.
    }
    throw error
  }
}

const print = (value: unknown) => {
  const text = JSON.stringify(value) ?? ''
  let sum = 0
  for (let i = 0; i < text.length; i++) sum = (Math.imul(sum, 31) + text.charCodeAt(i)) | 0
  return `${text.length}:${sum}`
}

const same = <T,>(a?: Kept<T>, b?: Kept<T>) =>
  a === b ||
  Boolean(a && b && a.it === b.it && a.rev === b.rev && a.sent === b.sent && !a.dirty === !b.dirty)

const bare = <T,>({ it, rev, sent, dirty }: Kept<T>): Kept<T> => ({
  ...(it !== undefined && { it }),
  ...(rev !== undefined && { rev }),
  ...(sent !== undefined && { sent }),
  ...(dirty && { dirty }),
})

const sameKept = <T,>(a: Kept<T>, b: Kept<T>) => alike(bare(a), bare(b))

function boxOf<T extends object>(place: Place<T>, plain: boolean, tell: () => void) {
  const { name, lone, old } = place
  /** What is stored, as far as this tab knows, and what should be. */
  let base = new Map<string, Kept<T> & { stamp: string }>()
  let want: Things<T> = new Map()
  let running: Promise<void> | undefined
  let busy = false
  let again: ReturnType<typeof setTimeout> | undefined
  let failing = false
  let marked = false
  const note = `${LAST}${name}|${TAB}`
  let noted = false
  const found = { copied: [] as T[], known: false }

  const all = (rows: IDBObjectStore) =>
    asked<Row<T>[]>(rows.getAll(IDBKeyRange.bound([name], [name, []])))
  const changed = () =>
    [...new Set([...want.keys(), ...base.keys()])].filter(id => !same(want.get(id), base.get(id)))

  /** Stores one thing. What another tab made of it meanwhile is never lost. */
  async function lay(
    rows: IDBObjectStore,
    id: string,
    next: Kept<T> | undefined,
    { was, tab, stamp, from }: { was?: string; tab: string; stamp: string; from?: T },
    now?: Row<T>,
  ) {
    now ??= await asked<Row<T> | undefined>(rows.get([name, id, '']))
    let mixed = false
    const strange = now && now.tab !== tab && now.stamp !== was
    if (strange && now!.it && (lone || now!.dirty) && !(from && alike(now!.it, from))) {
      // Written in another tab since. That outlives deleting it in this one.
      if (!next) return true
      if (place.mix && next.it) {
        next = { ...next, it: place.mix(now!.it, next.it), dirty: true }
        mixed = true
      } else if (!alike(now!.it, next.it)) rows.put({ ...now, side: now!.tab || 'other' })
    }
    if (next)
      rows.put({
        ...bare(next),
        place: name,
        id,
        side: '',
        stamp,
        // This tab doesn't show what was mixed in, so its next save has to look again.
        tab: mixed ? '' : tab,
        born: now?.born ?? Date.now(),
        ...(now?.seed && { seed: now.seed }),
      })
    else rows.delete([name, id, ''])
    rows.delete([name, id, tab])
    return mixed
  }

  async function write(ids: string[], stamp = nanoid()) {
    const next = new Map(ids.map(id => [id, want.get(id)] as const))
    const mixed = new Set<string>()
    if (isDropped(name)) {
      // Its account is gone, and nothing of it may come back.
    } else if (plain) {
      // Read again each time, because another tab may have added to it.
      const things = old.read() ?? new Map()
      next.forEach((kept, id) => (kept ? things.set(id, kept) : things.delete(id)))
      old.write(things)
    } else {
      await within('readwrite', async rows => {
        if (isDropped(name)) return
        for (const [id, kept] of next) {
          const { stamp: was, it: from } = base.get(id) ?? {}
          if (await lay(rows, id, kept, { was, tab: TAB, stamp, from })) mixed.add(id)
        }
      })
    }
    next.forEach((kept, id) => {
      if (kept) base.set(id, { ...kept, stamp: mixed.has(id) ? '' : stamp })
      else base.delete(id)
    })
    if (plain || !lone) return
    try {
      if (!marked) localStorage.setItem(MOVED, '1')
      marked = true
      localStorage.setItem(CHANGED, JSON.stringify({ name, ids, stamp }))
    } catch {
      // Other tabs find out when they save.
    }
  }

  function forget() {
    if (!noted || changed().length) return
    localStorage.removeItem(note)
    noted = false
  }

  async function pump() {
    busy = true
    try {
      for (let ids = changed(); ids.length; ids = changed()) await write(ids)
      failing = false
      forget()
    } catch (error) {
      if (!failing) console.error('Writing could not be saved in this browser:', error)
      failing = true
      again = setTimeout(() => void push(), AGAIN)
    }
    busy = false
    running = undefined
    tell()
  }
  const push = () => {
    clearTimeout(again)
    if (running) return running
    const run = pump()
    // With nothing to do it is over already.
    if (busy) running = run
    return run
  }

  /** Brings over what is still in the old place. It leaves there only once it is surely here. */
  async function move() {
    const raw = old.raw()
    const things = raw ? old.read() : undefined
    if (things) found.known = true
    if (!raw || !things?.size) return
    const wanted = [...things].map(([id, kept]) => ({ id, kept, seed: print(kept.it) }))
    const isHere = (row: Row<T> | undefined, { kept, seed }: (typeof wanted)[number]) =>
      Boolean(row && (row.seed === seed || sameKept(row, kept) || (!lone && !kept.dirty)))
    await within('readwrite', async rows => {
      // Another tab was first.
      if (old.raw() !== raw) return
      const born = Date.now()
      for (const [i, one] of wanted.entries()) {
        const now = await asked<Row<T> | undefined>(rows.get([name, one.id, '']))
        if (isHere(now, one)) continue
        rows.put({
          ...bare(one.kept),
          place: name,
          id: one.id,
          side: now ? 'old' : '',
          stamp: nanoid(),
          tab: 'old',
          born: born + i / 1000,
          seed: one.seed,
        })
      }
    })
    if (old.raw() !== raw) return
    const rows = await within('readonly', all)
    const arrived = wanted.every(one =>
      rows.some(row => row.id === one.id && (row.side ? sameKept(row, one.kept) : isHere(row, one))),
    )
    if (!arrived) throw new Error('What was moved doesn’t match what was there')
    if (lone) localStorage.setItem(MOVED, '1')
    old.drop()
  }

  /** Adds the last words of tabs that closed before they could save. */
  async function takeUp() {
    const start = `${LAST}${name}|`
    for (const key of Object.keys(localStorage).filter(k => k.startsWith(start))) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const tab = key.slice(start.length)
      const lasts = JSON.parse(raw) as Last<T>[]
      await within('readwrite', async rows => {
        for (const { id, was, stamp, gone, some, cut, ...kept } of lasts) {
          const now = await asked<Row<T> | undefined>(rows.get([name, id, '']))
          if (now?.stamp === stamp) continue
          if (gone) {
            if (now) await lay(rows, id, undefined, { was, tab, stamp }, now)
            continue
          }
          let it: T | undefined
          if (some) {
            it = { ...now?.it, ...some } as T
            cut?.forEach(field => delete (it as Record<string, unknown>)[field])
            if (was && !now?.it) it = place.fill(id, it)
          }
          await lay(rows, id, { ...kept, it }, { was, tab, stamp }, now)
        }
      })
      if (localStorage.getItem(key) === raw) localStorage.removeItem(key)
    }
  }

  /** Versions put aside become copies of their own. */
  async function unfold() {
    await within('readwrite', async rows => {
      const here = await all(rows)
      const taken = new Set(here.map(r => r.id))
      for (const row of here.filter(r => r.side)) {
        const { side, it, id } = row
        const same = here.some(r => r !== row && !r.side && alike(r.it, it))
        if (it && !same && place.copy) {
          const made = place.copy(it, id, free => taken.has(free))
          taken.add(made.id)
          found.copied.push(it)
          rows.put({ ...row, ...made, side: '', seed: undefined, rev: undefined, sent: undefined, ...(!lone && { dirty: true }) })
        }
        rows.delete([name, id, side])
      }
    })
  }

  return {
    name,
    found,
    get failing() {
      return failing
    },
    things: () => want,
    /** True when everything handed over is stored. */
    idle: () => !running && !failing && !changed().length,
    /** What couldn't be stored yet. */
    waiting: () => changed().flatMap(id => want.get(id)?.it ?? []),
    save(next: Things<T>) {
      want = next
      return push()
    },
    retry: push,
    settled: () => running ?? Promise.resolve(),
    /** The page is going away, and nothing that takes time is sure to finish. */
    leaving(next: Things<T>) {
      want = next
      const ids = changed()
      if (!ids.length || isDropped(name)) return
      if (plain) return void push()
      const stamp = nanoid()
      const lasts = ids.map((id): Last<T> => {
        const kept = want.get(id)
        const before = base.get(id)
        const was = before?.stamp
        if (!kept) return { id, was, stamp, gone: true }
        const { it, ...rest } = bare(kept)
        if (!it) return { id, was, stamp, ...rest }
        const fields = Object.keys(it) as (keyof T)[]
        const some = Object.fromEntries(
          fields.filter(f => it[f] !== before?.it?.[f]).map(f => [f, it[f]]),
        ) as Partial<T>
        const cut = Object.keys(before?.it ?? {}).filter(f => it[f as keyof T] === undefined)
        return { id, was, stamp, some, ...(cut.length && { cut }), ...rest }
      })
      try {
        localStorage.setItem(note, JSON.stringify(lasts))
        noted = true
      } catch (error) {
        console.error('The last words had no room:', error)
      }
      void write(ids, stamp).then(forget, () => {})
    },
    /** Takes in what another tab saved, except where this one has changes of its own. */
    async refresh(ids: string[], now: () => Things<T>) {
      const rows = await within('readonly', all)
      const change = { put: [] as T[], drop: [] as string[] }
      const next = now()
      for (const id of ids) {
        const row = rows.find(r => r.id === id && !r.side)
        if (!same(next.get(id), base.get(id)) || row?.stamp === base.get(id)?.stamp) continue
        if (row?.it) {
          base.set(id, { ...bare(row), stamp: row.stamp })
          next.set(id, bare(row))
          change.put.push(row.it)
        } else {
          base.delete(id)
          next.delete(id)
          change.drop.push(id)
        }
      }
      want = next
      return change
    },
    /** Leaves nothing behind but what the account doesn't have. */
    async clear() {
      if (plain) old.drop()
      await running
      want = new Map()
      base = new Map()
      if (!plain)
        await within('readwrite', async rows => {
          for (const row of await all(rows))
            if (row.it && !row.dirty) rows.delete([name, row.id, row.side])
        })
    },
    /** Reads what is kept. Only for openBox and plainBox. */
    async open() {
      let moved = true
      await move().catch(error => {
        console.error('Writing stayed where it was:', error)
        moved = false
      })
      await takeUp().catch(error => console.error('The last words are still waiting:', error))
      let rows = await within('readonly', all)
      if (rows.some(r => r.side)) {
        await unfold().catch(error => console.error('Two versions are still apart:', error))
        rows = await within('readonly', all)
      }
      rows = rows.filter(r => !r.side)
      rows.sort((a, b) => a.born - b.born)
      base = new Map(rows.map(r => [r.id, { ...bare(r), stamp: r.stamp }]))
      want = new Map(rows.map(r => [r.id, bare(r)]))
      return moved || rows.length > 0
    },
    openPlain() {
      const things = old.read()
      found.known = Boolean(things)
      want = things ?? new Map()
      base = new Map([...want].map(([id, kept]) => [id, { ...kept, stamp: '' }]))
    },
  }
}

export type Box<T extends object> = ReturnType<typeof boxOf<T>>

/** Keeps to the old place, for a browser that has no database to offer. */
export function plainBox<T extends object>(place: Place<T>, tell = () => {}): Box<T> {
  const box = boxOf(place, true, tell)
  box.openPlain()
  return box
}

/** Opens a place, bringing over what an older version of the app kept elsewhere. */
export async function openBox<T extends object>(place: Place<T>, tell = () => {}): Promise<Box<T>> {
  try {
    if (typeof indexedDB !== 'undefined') {
      const box = boxOf(place, false, tell)
      if (await box.open()) return box
    } else if (localStorage.getItem(MOVED)) throw new Error('This browser has none now')
  } catch (error) {
    console.error('The database could not be opened:', error)
    if (place.lone && localStorage.getItem(MOVED)) throw new Shut()
  }
  return plainBox(place, tell)
}

/**
 * Removes everything this browser holds of one account, also what was never sent. Only for an
 * account that is deleted: nothing can be kept under its name again. Throws when some of it is left.
 */
export async function dropAccount(user: string) {
  // Without a name this would be the shelf of someone signed out.
  if (!user) throw new Error('No account to remove')
  const names = [accountKey(user), talksKey(user)]
  const sweep = () => {
    for (const key of Object.keys(localStorage))
      if (names.some(name => key === name || key.startsWith(`${LAST}${name}|`))) localStorage.removeItem(key)
  }
  // First, which also makes room for the note that stops other tabs.
  sweep()
  if (readSaved(SEEN_KEY) === user) localStorage.removeItem(SEEN_KEY)
  localStorage.setItem(DROPPED, JSON.stringify([...new Set([...(readSaved<string[]>(DROPPED) ?? []), ...names])]))
  if (typeof indexedDB !== 'undefined')
    await within('readwrite', async rows => {
      for (const name of names) rows.delete(IDBKeyRange.bound([name], [name, []]))
    })
  sweep()
}
