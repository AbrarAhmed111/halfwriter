import { notify, notifyOops } from '@/components/ui/toast'
import { emptyProject } from '@/data'
import { accountKey, keptIn, onSmall, readSaved, SAMPLE, SEEN_KEY, STORAGE_KEY, writeSaved } from '@/utils/storage'
import type { Project, Talk } from '@/utils/types'
import { ais } from './aisSlice'
import { type Box, CHANGED, openBox, type Place, Shut, type Things } from './box'
import { desk, type Prefs } from './deskSlice'
import { keyKeeper } from './keyKeeper'
import { keys } from './keys'
import { library, type LibraryState } from './librarySlice'
import { memory } from './memorySlice'
import { rehome } from './series'
import type created from './store'
import { createSync, freeId, type Shelf, type Sync } from './sync'
import { openTalks, talkPlace, talksAbout, withoutTalks } from './talks'

type Store = typeof created
/** What this browser keeps for writing done signed out, and how the desk is arranged. */
export type Saved = { library: LibraryState; prefs: Prefs }

// Signed out, stories live in this browser. Signed in, they live in the account, and
// this browser holds a copy so nothing is lost while the account can't be reached. How they
// are stored is in box.ts.
let store: Store | undefined
/** Whose stories are open: null when signed out, undefined until that is known. */
let user: string | null | undefined
let sync: Sync | undefined
let talks: ReturnType<typeof openTalks> | undefined
let box: Box<Project> | undefined
/** Everything being stored, with what earlier writers here still have waiting. */
const boxes = new Set<Box<Project> | Box<Talk>>()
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

/** What an account's shelf says of each story, and back. A deleted one is only a version. */
function thingsOf({ projects, revs, sent, dirty }: Shelf): Things<Project> {
  const unsent = new Set(dirty)
  const things: Things<Project> = new Map()
  for (const id of new Set([...Object.keys(projects), ...Object.keys(revs)]))
    things.set(id, {
      ...(projects[id] && { it: projects[id] }),
      ...(revs[id] && { rev: revs[id] }),
      ...(sent[id] && { sent: sent[id] }),
      ...((!projects[id] || unsent.has(id)) && { dirty: true }),
    })
  return things
}
function shelfOf(things: Things<Project>): Shelf {
  const shelf: Shelf = { projects: {}, revs: {}, sent: {}, dirty: [] }
  things.forEach(({ it, rev, sent, dirty }, id) => {
    if (it) shelf.projects[id] = it
    if (rev) shelf.revs[id] = rev
    if (sent) shelf.sent[id] = sent
    if (it && dirty) shelf.dirty.push(id)
  })
  return shelf
}
const loose = (projects: Record<string, Project>): Things<Project> =>
  new Map(Object.entries(projects).map(([id, it]) => [id, { it }]))

/** Where stories are kept in this browser: an account's, or the ones written signed out. */
export function storyPlace(user: string | null): Place<Project> {
  const name = user ? accountKey(user) : STORAGE_KEY
  return {
    name,
    lone: !user,
    old: {
      raw: () => keptIn(name),
      read() {
        if (user) {
          const shelf = readSaved<Partial<Shelf>>(name)
          return shelf && thingsOf({ projects: {}, revs: {}, sent: {}, dirty: [], ...shelf })
        }
        const projects = readSaved<Partial<Saved>>(name)?.library?.projects
        return projects && loose(projects)
      },
      write(things) {
        const shelf = shelfOf(things)
        const { projects } = shelf
        // How the desk is arranged stays beside them.
        const next = user ? shelf : { ...readSaved<Partial<Saved>>(name), library: { projects } }
        localStorage.setItem(name, JSON.stringify(next))
      },
      drop() {
        if (user) return localStorage.removeItem(name)
        const { library: _, ...rest } = readSaved<Partial<Saved>>(name) ?? {}
        localStorage.setItem(name, JSON.stringify(rest))
      },
    },
    copy(it, id, taken) {
      const free = freeId(id, taken)
      return { id: free, it: { ...it, id: free, title: `${it.title} (from another tab)` } }
    },
    fill: (id, some) => ({ ...emptyProject(id, 'Recovered story', ''), ...some }),
  }
}

const stories = () => store!.getState().library.projects
const wait = (ms: number) => new Promise(done => setTimeout(done, ms))

const things = () => (user && sync ? thingsOf(sync.shelf()) : loose(stories()))
const lasting = () => Promise.all([...boxes].map(b => b.settled()))

let prefs: Prefs | undefined
function savePrefs() {
  const next = store!.getState().desk.prefs
  if (next !== prefs && writeSaved(STORAGE_KEY, { ...readSaved<Partial<Saved>>(STORAGE_KEY), prefs: next })) prefs = next
}

function save() {
  clearTimeout(timer)
  timer = undefined
  if (!open) return
  savePrefs()
  void box!.save(things())
  tell()
}

/** True when the stories can't be opened, though they are here. */
let shut = false
const ask = (e: BeforeUnloadEvent) => e.preventDefault()

/** Says whether everything written is safe. The page may only say “Saved” when it is. */
function tell() {
  if (!store) return
  const { keeping, failing, offline } = store.getState().desk
  const fails = shut || [...boxes].some(b => b.failing)
  const there = Boolean(user && !offline && sync && !sync.unsaved() && !talks?.unsaved())
  const next = fails
    ? there ? 'safe' : user && !offline ? 'waiting' : 'failed'
    : timer || (box && !box.idle()) ? 'waiting' : 'safe'
  if (next !== keeping || fails !== failing) store.dispatch(desk.keepingSet({ keeping: next, failing: fails }))
  // Closing the tab would lose it, so the browser asks first.
  if (next === 'failed' && !shut) window.addEventListener('beforeunload', ask)
  else window.removeEventListener('beforeunload', ask)
  boxes.forEach(b => b !== box && b.idle() && !current.has(b) && boxes.delete(b))
  if (arrivals.size) void takeIn().catch(error => console.error('Another tab’s writing can’t be read:', error))
}

/** The boxes of whoever is here. Others stay only until they are stored. */
const current = new Set<Box<Project> | Box<Talk>>()
function track<T extends Box<Project> | Box<Talk>>(opened: T) {
  boxes.add(opened)
  current.add(opened)
  return opened
}

/** Stories another tab saved, to show here too. An account does that by itself. */
const arrivals = new Set<string>()
async function takeIn() {
  if (user !== null || !open || timer || store!.getState().desk.saving === 'saving') return
  const ids = [...arrivals]
  arrivals.clear()
  const change = await box!.refresh(ids, things)
  if (change.put.length || change.drop.length) store!.dispatch(library.received(change))
}

/** What couldn't be stored, as files to download. */
export function copies(): { name: string; body: string }[] {
  if (open) {
    lastWords()
    save()
  }
  const waiting = [...boxes].flatMap(b => b.waiting() as (Project | Talk)[])
  const files = waiting.flatMap(it =>
    'parts' in it ? [{ name: `${it.title}-full-copy.json`, body: JSON.stringify(it, null, 2) }] : [],
  )
  const said = waiting.flatMap(it =>
    'messages' in it
      ? [[it.title, ...it.messages.map(m => `${m.from === 'you' ? 'You' : 'HalfWriter'}: ${m.text.join('\n')}`)].join('\n\n')]
      : [],
  )
  if (said.length) files.push({ name: 'Conversations.txt', body: said.join('\n\n\n') })
  return files
}

function begin() {
  open = true
  store!.dispatch(desk.readySet(true))
}

const twice = (titles: string[], where: string) =>
  notify(
    titles.length > 1
      ? `Some stories were also changed ${where}. We kept both.`
      : `“${titles[0]}” was also changed ${where}. We kept both.`,
  )

/** Puts one writer's stories away and gets the next one's out. */
async function show(next: string | null) {
  if (next === user) return
  if (open) {
    store!.dispatch(desk.readySet(false))
    // An open page hands over its last words as it closes.
    await wait(50)
    save()
    open = false
  }
  // Unsent writing waits here for the next sign-in. Otherwise nothing stays behind.
  const sent = Boolean(user && sync && !sync.unsaved())
  const done = box
  sync?.stop()
  sync = undefined
  const talksSent = Boolean(user) && !talks?.unsaved()
  await talks?.close(talksSent).catch(error => console.error('Conversations stayed in this browser:', error))
  talks = undefined
  await done?.settled()
  if (sent && done) {
    localStorage.removeItem(SEEN_KEY)
    await done.clear().catch(error => console.error('Stories stayed in this browser:', error))
  }
  // Whatever couldn't be stored keeps trying from where it is.
  current.clear()
  box = undefined
  user = undefined
  store!.dispatch(memory.turned(next))
  store!.dispatch(desk.offlineSet(false))

  shut = false
  try {
    const [mine, said] = await Promise.all([openBox(storyPlace(next), tell), openBox(talkPlace(next), tell)])
    box = track(mine)
    track(said)
    user = next
    if (mine.found.copied.length) twice(mine.found.copied.map(s => s.title), 'in another tab')
    if (!next) {
      const kept = shelfOf(mine.things()).projects
      const examples = Object.values(kept).filter(untouchedExample)
      examples.forEach(p => delete kept[p.id])
      store!.dispatch(library.restored({ projects: kept }))
      talks = openTalks(store!, null, undefined, said)
      begin()
      if (examples.length) save()
      tell()
      return
    }
    account(next, mine, said)
  } catch (error) {
    if (!(error instanceof Shut)) throw error
    shut = true
    tell()
  }
}

/** Opens an account's stories, and keeps them level with it. */
function account(next: string, mine: Box<Project>, said: Box<Talk>) {
  const kept = shelfOf(mine.things())
  store!.dispatch(library.restored({ projects: kept.projects }))
  const theirs = (talks = openTalks(store!, next, talkCloud(next), said))
  const here = createSync({
    cloud: cloudFor(next, id => stories()[id]?.snapshots),
    shelf: kept,
    stories,
    receive: change => store!.dispatch(library.received(change)),
    busy: () => store!.getState().desk.saving === 'saving',
    keep: save,
    done: error => {
      if (sync !== here) return
      if (error) console.error('Stories did not sync:', error)
      store!.dispatch(desk.offlineSet(Boolean(error)))
      tell()
      if (error) return
      // A browser that has never seen this account waits for its stories to arrive.
      if (!open) begin()
      save()
      writeSaved(SEEN_KEY, next)
      // Both hang on the stories, so they follow once those are in the account.
      void theirs
        .sync()
        .then(() => (tell(), import('@/memory/keeper')))
        .then(keeper => (sync === here ? keeper.tend() : undefined))
        .catch(e => console.error('Story Memory could not start:', e))
    },
    clashed: titles => twice(titles, 'on another device'),
  })
  sync = here
  if (mine.found.known || readSaved(SEEN_KEY) === next) begin()
  tell()
  void here.now()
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
    if (!wrote) return
    sync?.soon()
    tell()
  })

  let queue = Promise.resolve()
  let wanted: string | null | undefined
  const turn = (next: string | null) => {
    wanted = next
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
    if (shut && wanted !== undefined) turn(wanted)
    boxes.forEach(b => b.failing && void b.retry())
    void listen()
    void sync?.now()
    void keys.refresh()
  }
  void listen()

  // Only what changed here is saved, so an idle tab never writes over a busy one.
  const leaving = () => {
    if (!open) return
    lastWords()
    savePrefs()
    box!.leaving(things())
    talks?.leaving()
  }
  const look = () => {
    // On a phone, a hidden page may be closed without another word.
    if (document.visibilityState === 'hidden' && open) {
      lastWords()
      if (timer) save()
    }
    check()
  }
  const hear = (e: StorageEvent) => {
    if (e.key !== CHANGED || !e.newValue || !box) return
    const { name, ids } = JSON.parse(e.newValue) as { name: string; ids: string[] }
    if (name !== box.name) return
    ids.forEach(id => arrivals.add(id))
    tell()
  }
  let told = false
  onSmall(failed => {
    if (failed && !told) notifyOops('This browser is out of room, so your settings may not be remembered.')
    told = failed
  })
  window.addEventListener('pagehide', leaving)
  window.addEventListener('online', look)
  window.addEventListener('storage', hear)
  document.addEventListener('visibilitychange', look)

  held.stopKeeping = () => {
    stopped = true
    leaving()
    unsubscribe()
    deaf()
    sync?.stop()
    window.removeEventListener('pagehide', leaving)
    window.removeEventListener('online', look)
    window.removeEventListener('storage', hear)
    window.removeEventListener('beforeunload', ask)
    document.removeEventListener('visibilitychange', look)
  }
}

/**
 * The page hands over its words when the typing pauses, and a closing tab doesn't wait for that.
 * This asks the page itself, which carries its editor.
 */
function lastWords() {
  const { desk: now, library: here } = store!.getState()
  if (now.saving !== 'saving') return
  const project = here.projects[location.pathname.split('/')[2]]
  const page = document.querySelector<HTMLElement & { editor?: { getHTML: () => string } }>('.ProseMirror')
  if (project && page?.editor)
    store!.dispatch(library.sceneWritten({ project: project.id, scene: project.current, html: page.editor.getHTML() }))
}

export const retrySync = () => check()

/** Sends everything that is still only here. */
async function finish() {
  return (await sync!.finish()) && (!talks?.unsaved() || ((await talks.sync()) && !talks.unsaved()))
}

/**
 * Signs out of this browser only. False when some writing could not be sent first, and “stuck”,
 * still signed in, when it could not be stored here either.
 */
export async function signOut() {
  const sent = sync ? await Promise.race([finish(), wait(8_000).then(() => false)]) : true
  if (!sent) {
    save()
    await lasting()
    if ([...current].some(b => b.failing)) return 'stuck' as const
  }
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
export async function strayStories(): Promise<Project[]> {
  try {
    return straysIn(await openBox(storyPlace(null)))
  } catch (error) {
    console.error('Stories written signed out can’t be opened:', error)
    return []
  }
}
const straysIn = (from: Box<Project>) =>
  Object.values(shelfOf(from.things()).projects)
    // The sample is for looking around. It is only worth moving once somebody wrote in it.
    .filter(story => !untouchedExample(story) && !(story.id === SAMPLE && !story.days))

/** Moves those stories into the account. They leave the browser once the account has them. */
export async function bringStrays() {
  const [from, said] = await Promise.all([openBox(storyPlace(null)), openBox(talkPlace(null))])
  const strays = straysIn(from)
  // Books that belong together have to find each other under their new names.
  const ids = new Map<string, string>()
  strays.forEach(s => ids.set(s.id, freeId(s.id, taken => Boolean(stories()[taken]) || [...ids.values()].includes(taken))))
  const added = strays.map(story => {
    const id = ids.get(story.id)!
    store!.dispatch(library.projectPut({ ...rehome(story, ids), id }))
    talksAbout(said.things(), story.id).forEach(talk => store!.dispatch(memory.talkPut({ project: id, talk })))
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
  if (account)
    void import('@/ledger/shelf')
      .then(shelf => shelf.moveReads(ids, account))
      .catch(error => console.error('What was read stayed in this browser:', error))
  const gone = strays.map(s => s.id)
  await Promise.all([
    from.save(new Map([...from.things()].filter(([id]) => !gone.includes(id)))),
    said.save(withoutTalks(said.things(), gone)),
  ])
  return true
}
