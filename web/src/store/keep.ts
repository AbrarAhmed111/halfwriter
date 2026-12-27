import { notify } from '@/components/ui/toast'
import { accountKey, readSaved, STORAGE_KEY, writeSaved } from '@/utils/storage'
import type { Project } from '@/utils/types'
import { ais } from './aisSlice'
import { desk, type Prefs } from './deskSlice'
import { keyKeeper } from './keyKeeper'
import { keys } from './keys'
import { library, type LibraryState } from './librarySlice'
import { memory } from './memorySlice'
import { rehome } from './series'
import type created from './store'
import { createSync, freeId, type Shelf, type Sync } from './sync'
import { dropStrayTalks, openTalks, strayTalks } from './talks'

type Store = typeof created
/** What this browser keeps for writing done signed out, and how the desk is arranged. */
export type Saved = { library: LibraryState; prefs: Prefs }

// Signed out, stories live in this browser. Signed in, they live in the account, and
// this browser holds a copy so nothing is lost while the account can't be reached.
let store: Store | undefined
/** Whose stories are open: null when signed out, undefined until that is known. */
let user: string | null | undefined
let sync: Sync | undefined
let talks: ReturnType<typeof openTalks> | undefined
let open = false
let timer: ReturnType<typeof setTimeout> | undefined

// Bigger than most pages, so both load once the page is on screen.
const client = () => import('@/lib/supabaseClient').then(m => m.supabase)
let cloudFor: typeof import('@/lib/cloud').cloudFor
let talkCloud: typeof import('@/memory/cloud').talkCloud

/** False means surely signed out, which saves waiting for the client to say so. */
const maybeSignedIn = () => Object.keys(localStorage).some(key => /^sb-.+-auth-token/.test(key))

// The app used to come with three example stories. A browser may still hold them. These are
// their chapters as they shipped, so one the writer changed is kept.
const examples: Record<string, number> = {
  'the-ashen-crown': 546350942,
  'the-hollow-city': -22546670,
  'untitled-thriller': 619919593,
}
export const untouchedExample = ({ id, parts }: Project) =>
  Object.hasOwn(examples, id) &&
  [...JSON.stringify(parts)].reduce((sum, c) => (Math.imul(sum, 31) + c.charCodeAt(0)) | 0, 0) === examples[id]

function readBrowser() {
  const saved = readSaved<Partial<Saved>>(STORAGE_KEY) ?? {}
  const projects = saved.library?.projects ?? {}
  Object.values(projects).filter(untouchedExample).forEach(p => delete projects[p.id])
  return saved
}
const stories = () => store!.getState().library.projects
const wait = (ms: number) => new Promise(done => setTimeout(done, ms))

function save() {
  clearTimeout(timer)
  timer = undefined
  if (!open) return
  const { library, desk } = store!.getState()
  if (user && sync) {
    writeSaved(accountKey(user), sync.shelf())
    writeSaved(STORAGE_KEY, { ...readBrowser(), prefs: desk.prefs })
  } else writeSaved(STORAGE_KEY, { library, prefs: desk.prefs })
}

function begin() {
  open = true
  store!.dispatch(desk.readySet(true))
}

/** Puts one writer's stories away and gets the next one's out. */
async function show(next: string | null) {
  if (next === user) return
  if (open) {
    store!.dispatch(desk.readySet(false))
    // An open page hands over its last words as it closes.
    await wait(50)
    save()
    // Unsent writing waits here for the next sign-in. Otherwise nothing stays behind.
    if (user && !sync?.unsaved()) localStorage.removeItem(accountKey(user))
  }
  talks?.close(Boolean(user) && !talks.unsaved())
  talks = undefined
  sync?.stop()
  sync = undefined
  open = false
  user = next
  store!.dispatch(memory.turned(next))
  store!.dispatch(desk.offlineSet(false))

  if (!next) {
    store!.dispatch(library.restored({ projects: readBrowser().library?.projects ?? {} }))
    talks = openTalks(store!, null)
    begin()
    return
  }

  const shelf = readSaved<Shelf>(accountKey(next))
  store!.dispatch(library.restored({ projects: shelf?.projects ?? {} }))
  const theirs = (talks = openTalks(store!, next, talkCloud(next)))
  const mine = createSync({
    cloud: cloudFor(next),
    shelf,
    stories,
    receive: change => store!.dispatch(library.received(change)),
    busy: () => store!.getState().desk.saving === 'saving',
    keep: save,
    done: error => {
      if (sync !== mine) return
      if (error) console.error('Stories did not sync:', error)
      store!.dispatch(desk.offlineSet(Boolean(error)))
      if (error) return
      // A browser that has never seen this account waits for its stories to arrive.
      if (!open) begin()
      save()
      // Both hang on the stories, so they follow once those are in the account.
      void theirs
        .sync()
        .then(() => import('@/memory/keeper'))
        .then(keeper => (sync === mine ? keeper.tend() : undefined))
        .catch(e => console.error('Story Memory could not start:', e))
    },
    clashed: titles =>
      notify(
        titles.length > 1
          ? 'Some stories were also changed on another device. We kept both.'
          : `“${titles[0]}” was also changed on another device. We kept both.`,
      ),
  })
  sync = mine
  if (shelf) begin()
  void mine.now()
}

let check = () => {}

function lost(error: unknown) {
  console.error('The account could not be opened:', error)
  store!.dispatch(desk.offlineSet(true))
}

const held = globalThis as { stopKeeping?: () => void }

/** Opens the right stories and saves them as they change, for as long as the app is open. */
export function keepStories(from: Store) {
  if (store) return
  // Hot reload runs this file again. Two of these would each see the other as another device.
  held.stopKeeping?.()
  store = from

  let last = store.getState()
  const unsubscribe = store.subscribe(() => {
    const next = store!.getState()
    const wrote = next.library !== last.library
    const arranged = next.desk.prefs !== last.desk.prefs
    last = next
    if (!open || !(wrote || arranged)) return
    clearTimeout(timer)
    timer = setTimeout(save, 500)
    if (wrote) sync?.soon()
  })

  let queue = Promise.resolve()
  const turn = (next: string | null) => {
    queue = queue.then(() => show(next)).catch(lost)
    // A step later, because on the first page this runs before Providers has put the
    // stored keys back, and another writer's must not slip in after the check.
    void Promise.resolve().then(() => {
      keyKeeper.turn(next)
      return keys.open(next)
    })
  }
  if (!maybeSignedIn()) turn(null)

  let stopped = false
  let deaf = () => {}
  let listening = false
  /** Follows who is signed in. Tries again on the next check if the client didn't load. */
  const listen = async () => {
    if (listening) return
    listening = true
    try {
      const supabase = await client()
      ;[{ cloudFor }, { talkCloud }] = await Promise.all([import('@/lib/cloud'), import('@/memory/cloud')])
      if (stopped) return
      const { data } = supabase.auth.onAuthStateChange((_event, session) =>
        turn(session?.user.id ?? null),
      )
      deaf = () => data.subscription.unsubscribe()
    } catch (error) {
      listening = false
      lost(error)
    }
  }
  check = () => {
    void listen()
    void sync?.now()
    void keys.refresh()
  }
  void listen()

  // Only when something is waiting, or an idle tab would save over a busy one.
  const leaving = () => {
    if (timer) save()
    talks?.leaving()
  }
  const look = () => check()
  window.addEventListener('pagehide', leaving)
  window.addEventListener('online', look)
  document.addEventListener('visibilitychange', look)

  held.stopKeeping = () => {
    stopped = true
    leaving()
    unsubscribe()
    deaf()
    sync?.stop()
    window.removeEventListener('pagehide', leaving)
    window.removeEventListener('online', look)
    document.removeEventListener('visibilitychange', look)
  }
}

export const retrySync = () => check()

/** Sends everything that is still only here. */
async function finish() {
  return (await sync!.finish()) && (!talks?.unsaved() || ((await talks.sync()) && !talks.unsaved()))
}

/** Signs out of this browser only. False when some writing could not be sent first. */
export async function signOut() {
  const sent = sync ? await Promise.race([finish(), wait(8_000).then(() => false)]) : true
  const supabase = await client()
  // The next person at this computer must not spend this writer's AI credit.
  const clear = () => store?.dispatch(ais.restored({}))
  let left = false
  // The client says this once the session is gone, and only then waits for the server. Any
  // sooner, a sign-out that fails would cost the writer keys that only this browser has.
  const { data } = supabase.auth.onAuthStateChange(event => {
    if (event !== 'SIGNED_OUT') return
    left = true
    clear()
  })
  try {
    await supabase.auth.signOut({ scope: 'local' })
  } finally {
    data.subscription.unsubscribe()
    // Again, in case another tab put its older keys back meanwhile.
    if (left) clear()
  }
  return sent
}

/** Stories written here while signed out. */
export const strayStories = (): Project[] => Object.values(readBrowser().library?.projects ?? {})

/** Moves those stories into the account. They leave the browser once the account has them. */
export async function bringStrays() {
  const strays = strayStories()
  // Books that belong together have to find each other under their new names.
  const ids = new Map<string, string>()
  strays.forEach(s => ids.set(s.id, freeId(s.id, taken => Boolean(stories()[taken]) || [...ids.values()].includes(taken))))
  const added = strays.map(story => {
    const id = ids.get(story.id)!
    store!.dispatch(library.projectPut({ ...rehome(story, ids), id }))
    strayTalks(story.id).forEach(talk => store!.dispatch(memory.talkPut({ project: id, talk })))
    return id
  })
  if (!sync || !(await finish())) {
    added.forEach(id => store!.dispatch(library.projectRemoved(id)))
    return false
  }
  const account = user
  if (account)
    void import('@/bible/shelf')
      .then(shelf => shelf.moveImports(ids, account))
      .catch(error => console.error('Story bibles stayed in this browser:', error))
  if (account)
    void import('@/edit/shelf')
      .then(shelf => shelf.moveEdits(ids, account))
      .catch(error => console.error('Edits stayed in this browser:', error))
  const saved = readBrowser()
  strays.forEach(({ id }) => delete saved.library?.projects[id])
  dropStrayTalks(strays.map(s => s.id))
  writeSaved(STORAGE_KEY, saved)
  return true
}
