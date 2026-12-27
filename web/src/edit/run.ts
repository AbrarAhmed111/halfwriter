import { notifyOops } from '@/components/ui/toast'
import { bring } from '@/memory/bring'
import { edits, type EditRun } from '@/store/editSlice'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { usableOf } from '@/utils/ais'
import { locate, uid } from '@/utils/text'
import type { Project } from '@/utils/types'
import { compose, WriterError } from '@/utils/writer'
import { labelled, readAnswer, readVerdict, type Answer } from './answer'
import { canPut, parasOf, swapAll, swapFor, wordingOf } from './apply'
import { warningsFor } from './check'
import { bare } from './format'
import { modeOf } from './modes'
import { partsOf, SIZES } from './parts'
import { shelfFor } from './shelf'
import type { Change, EditSession, Mode, Para, Part } from './types'

/**
 * Edits a passage or a chapter part by part. The manuscript stays as it is: what comes back is a list of changes for
 * the author to decide about. It goes on while they are on another page, and keeps what it has after every part.
 */

const { dispatch, getState } = store
const docOf = (id: string) => getState().edits.docs[id]
const storyOf = (id: string): Project | undefined => getState().library.projects[id]

/* Keeping */

const SOON = 800
const LATER = 5_000
const timers = new Map<string, ReturnType<typeof setTimeout>>()

async function save(id: string): Promise<void> {
  timers.delete(id)
  const doc = docOf(id)
  if (!doc) return
  const user = getState().memory.owner
  const { project, ...session } = doc
  try {
    await (await shelfFor(user)).put(project, session)
    if (docOf(id)) dispatch(edits.kept({ id, saved: true }))
  } catch (error) {
    if (getState().memory.owner !== user || !docOf(id)) return
    dispatch(edits.kept({ id, saved: false }))
    // A story that was made a moment ago may not have reached the account yet.
    if ((error as { code?: string })?.code === '23503') void import('@/store/keep').then(keep => keep.retrySync())
    else console.error('The edit was not saved:', error)
    keep(id, LATER)
  }
}

function keep(id: string, ms = SOON) {
  if (!timers.has(id)) timers.set(id, setTimeout(() => void save(id), ms))
}

function change(id: string, next: Partial<EditSession>) {
  dispatch(edits.changed({ id, change: next }))
  keep(id)
}

/* Opening */

export async function listEdits(project: string) {
  const user = getState().memory.owner
  const lines = await (await shelfFor(user)).list(project)
  if (getState().memory.owner !== user) return
  // One that was just started may not be stored yet, and what is open here is newer.
  const here = getState().edits.lists[project]?.filter(l => docOf(l.id)) ?? []
  const all = [...here, ...lines.filter(l => !here.some(h => h.id === l.id))]
  dispatch(edits.listed({ project, lines: all.sort((a, b) => b.at - a.at) }))
}

/** Gets an edit out. False when it isn't there. */
export async function openEdit(project: string, id: string) {
  if (docOf(id)) return true
  const user = getState().memory.owner
  const doc = await (await shelfFor(user)).read(project, id)
  if (!doc || !storyOf(project) || getState().memory.owner !== user) return false
  if (docOf(id)) return true
  dispatch(edits.opened({ project, doc: { ...doc, changes: doc.changes.map(c => ({ ...c, checking: false })) } }))
  return true
}

export async function removeEdit(project: string, id: string) {
  running.get(id)?.abort()
  clearTimeout(timers.get(id))
  timers.delete(id)
  try {
    await (await shelfFor(getState().memory.owner)).remove(project, id)
    dispatch(edits.removed({ project, id }))
  } catch (error) {
    console.error('The edit was not deleted:', error)
    notifyOops('We couldn’t delete it. Try again.')
  }
}

/* Editing */

const running = new Map<string, AbortController>()
export const stopEdit = (id: string) => running.get(id)?.abort()

const sizeNow = () => {
  const { ais, desk } = getState()
  const { models, order, localOnly } = desk.prefs
  const [first] = usableOf(ais, [models.writing, ...order], localOnly)
  return first?.start ? SIZES.own : SIZES.online
}

export interface Wanted {
  mode: Mode
  scenes: string[]
  /** Only these written paragraphs, when there is one scene. */
  only?: { from: number; to: number }
  wish?: string
  second?: boolean
  /** From the chat: the wish may change the story itself. */
  asked?: boolean
}

/** The paragraphs an edit would work on. */
export function parasFor(project: Project, { scenes, only }: Pick<Wanted, 'scenes' | 'only'>): Para[] {
  let n = 0
  return scenes.flatMap(scene => {
    const html = locate(project, scene)?.scene.html
    if (!html) return []
    const kept = new Set(project.leave?.filter(l => l.scene === scene).map(l => l.text))
    return parasOf(html)
      .map((text, i) => ({ id: '', scene, n: i, text, ...(kept.has(bare(text).trim()) && { leave: true }) }))
      .filter(p => !only || (p.n >= only.from && p.n <= only.to))
      .map(p => ({ ...p, id: `P${++n}` }))
  })
}

/** What an edit is called in the versions of a scene. */
const nameOf = (doc: EditSession) => (doc.asked ? 'Change from the chat' : modeOf(doc.mode).label)
/** The most the server takes. */
const LONGEST_WISH = 2_000

/** How many requests an edit takes, to say so before it begins. */
export function requestsFor(paras: Para[], mode: Mode, second: boolean) {
  const size = sizeNow()
  const parts = partsOf(paras, mode === 'develop' ? size.develop : size.edit, mode === 'develop').length
  return parts * (second && mode !== 'develop' ? 2 : 1)
}

export function startEdit(project: string, wanted: Wanted): string | null {
  const story = storyOf(project)
  const paras = story ? parasFor(story, wanted) : []
  if (!story || !paras.length) return null
  const { mode } = wanted
  const size = sizeNow()
  const at = locate(story, paras[0].scene)!
  const book = new Set(paras.map(p => locate(story, p.scene)!.chapterNo)).size > 1
  const whole = wanted.scenes.length > 1 || at.chapter.scenes.length === 1
  const doc: EditSession = {
    id: uid('edit'), mode, at: Date.now(), status: 'working',
    name: book ? 'The whole book' : `Chapter ${at.chapterNo}${whole ? '' : `, ${at.scene.title}`}${wanted.only ? ', a passage' : ''}${wanted.asked ? ', from the chat' : ''}`.slice(0, 300),
    wish: (wanted.wish ?? '').trim().slice(0, LONGEST_WISH), ...(wanted.asked && { asked: true }), second: mode !== 'develop' && (wanted.second ?? modeOf(mode).second),
    paras, parts: partsOf(paras, mode === 'develop' ? size.develop : wanted.asked ? size.asked : size.edit, mode === 'develop'),
    changes: [], flags: [], notes: [], lost: 0,
  }
  dispatch(edits.opened({ project, doc }))
  keep(doc.id, 0)
  void goOn(doc.id)
  return doc.id
}

class Stopped extends Error {}
const DIFFERENT = 'The story may read differently:'
const same = <T,>(list: T[], key: (item: T) => string) => list.filter((x, i) => list.findIndex(y => key(y) === key(x)) === i)

/** Runs an edit while it is wanted, and says how it goes. */
async function whileWanted(id: string, work: (signal: AbortSignal, say: (next: Partial<EditRun>) => void) => Promise<void>) {
  const opened = docOf(id)
  if (!opened || running.has(id)) return
  const stop = new AbortController()
  running.set(id, stop)
  const user = getState().memory.owner
  // Another writer sat down, or the story is gone.
  const unsubscribe = store.subscribe(() => {
    if (getState().memory.owner !== user || !storyOf(opened.project) || !docOf(id)) stop.abort()
  })
  let run: EditRun = { busy: true, done: opened.parts.filter(p => p.done).length, total: opened.parts.length }
  const say = (next: Partial<EditRun>) => {
    run = { ...run, ...next }
    if (docOf(id)) dispatch(edits.ran({ id, run }))
  }
  say({})
  try {
    await work(stop.signal, say)
    say({ busy: false })
  } catch (error) {
    // The other parts of the same edit would only go on for nothing.
    const halted = stop.signal.aborted || error instanceof Stopped
    stop.abort()
    if (!halted && !(error instanceof WriterError)) console.error('The edit stopped:', error)
    say({
      busy: false,
      ...(!halted && {
        problem: error instanceof WriterError ? error.message : 'Something went wrong. Try again.',
        stuck: Boolean(docOf(id)?.ai),
      }),
    })
  } finally {
    unsubscribe()
    running.delete(id)
    // Whatever was still being compared when it stopped was never compared.
    const doc = docOf(id)
    const left = doc?.changes.filter(c => c.checking).map(c => c.id) ?? []
    if (left.length) dispatch(edits.changesSet({ id, ids: left, change: { checking: false } }))
    if (doc) keep(id)
  }
}

/** Starts or goes on with an edit. Parts that are done stay done. */
export const goOn = (id: string, { another = false } = {}) =>
  whileWanted(id, async (signal, say) => {
    if (another) change(id, { ai: undefined })
    const { mode } = docOf(id)
    const queue = docOf(id).parts.flatMap((p, i) => (p.done ? [] : [i]))
    const next = async () => {
      const index = queue.shift()
      if (index === undefined) return false
      await doPart(id, index, signal)
      say({ done: docOf(id)?.parts.filter(p => p.done).length ?? 0, total: docOf(id)?.parts.length ?? 0 })
      return true
    }
    // The first one settles which AI does the rest.
    await next()
    const atOnce = modeOf(mode).inOrder ? 1 : sizeNow().atOnce
    await Promise.all(Array.from({ length: atOnce }, async () => {
      while (!signal.aborted && (await next()));
    }))
    if (signal.aborted) throw new Stopped()
    settle(id)
  })

/** An edit is over once nothing is left to decide. */
function settle(id: string) {
  const doc = docOf(id)
  if (!doc || doc.parts.some(p => !p.done)) return
  const status = doc.changes.some(c => c.state === 'open') ? 'review' : 'finished'
  if (status !== doc.status) change(id, { status })
}

const parasIn = (doc: EditSession, { from, to }: Part) => doc.paras.slice(from, to)

/** The words before a part, the way they read with the changes made so far. */
function before(doc: EditSession, from: number, letters: number) {
  const out: string[] = []
  let left = letters
  for (let i = from - 1; i >= 0 && left > 0 && doc.paras[i].scene === doc.paras[from].scene; i--) {
    const p = doc.paras[i]
    const edit = doc.changes.find(c => c.paras.includes(p.id) && c.state !== 'refused' && c.state !== 'gone')
    if (edit && edit.paras[0] !== p.id) continue
    const text = bare((edit ? wordingOf(edit, edit.paras.map(id => doc.paras.find(x => x.id === id)!.text)).join('\n') : p.text)).trim()
    out.unshift(text)
    left -= text.length
  }
  return out.join('\n')
}

async function doPart(id: string, index: number, signal: AbortSignal) {
  const doc = docOf(id)
  const part = doc.parts[index]
  const paras = parasIn(doc, part)
  const ids = paras.map(p => p.id)
  const answer = await ask(id, paras, { signal, onChanges: changes => dispatch(edits.suggested({ id, paras: ids, changes, whole: false })) })
  if (signal.aborted || !docOf(id)) throw new Stopped()
  if (answer === 'halve') {
    // Too long to be answered in one go. Two halves aren't.
    const middle = part.from + Math.ceil((part.to - part.from) / 2)
    const parts = docOf(id).parts.flatMap(p =>
      p.from === part.from ? [{ from: part.from, to: middle }, { from: middle, to: part.to }] : [p])
    change(id, { parts })
    const at = (from: number) => docOf(id).parts.findIndex(p => p.from === from)
    await doPart(id, at(part.from), signal)
    return doPart(id, at(middle), signal)
  }
  dispatch(edits.suggested({ id, paras: ids, changes: answer.changes, whole: true }))
  const now = docOf(id)
  change(id, {
    flags: same([...now.flags, ...answer.flags], f => f.text),
    notes: same([...now.notes, ...answer.notes], n => n.text),
    lost: now.lost + answer.lost,
  })
  const read = await compared(id, answer.changes.map(c => c.id), signal)
  if (signal.aborted || !docOf(id)) throw new Stopped()
  change(id, { parts: docOf(id).parts.map(p => (p.from === part.from ? { ...p, done: true, ...(!read && { unread: true }) } : p)) })
}

/** Has the AI edit some paragraphs, and measures every change it makes. */
async function ask(
  id: string,
  paras: Para[],
  { signal, wish, avoid = [], onChanges }: { signal: AbortSignal; wish?: string; avoid?: string[]; onChanges?: (changes: Change[]) => void },
): Promise<Answer | 'halve'> {
  const doc = docOf(id)
  const story = storyOf(doc.project)!
  const [first] = paras
  // Where chapters begin matters to someone who judges the whole.
  const opens = new Map<string, string>()
  if (doc.mode === 'develop') {
    let chapter = 0
    paras.forEach(p => {
      const at = locate(story, p.scene)
      if (at && at.chapterNo !== chapter) opens.set(p.id, `Chapter ${at.chapterNo}: ${at.chapter.title}`)
      chapter = at?.chapterNo ?? chapter
    })
  }
  const text = labelled(paras, p => opens.get(p.id))
  const size = sizeNow()
  const byId = new Map(doc.paras.map(p => [p.id, p]))
  const measured = (changes: Change[]) => {
    const now = storyOf(doc.project)
    let lost = 0
    const good = changes.flatMap(c => {
      const html = now && locate(now, first.scene)?.scene.html
      const swap = swapFor(c, byId)
      // Tried on the paragraphs themselves, since the page may have moved on since the edit began.
      if (html && !canPut(html, swap) && standsIn(html, swap.from)) {
        lost++
        return []
      }
      const [was, is] = [swap.from.join('\n'), c.to.join('\n')]
      return [{ ...c, warnings: warningsFor(story, first.scene, doc.mode, was, is, doc.asked), checking: doc.second }]
    })
    return { good, lost }
  }
  let shown = 0
  const made = await compose(
    async () => ({
      task: 'edit',
      mode: doc.mode,
      text,
      context: doc.mode === 'develop' ? '' : before(docOf(id), doc.paras.indexOf(first), size.before),
      idea: [doc.wish, wish].filter(Boolean).join('. ').slice(0, LONGEST_WISH),
      ...(doc.asked && { asked: true }),
      avoid: avoid.map(a => a.slice(0, 4_000)),
      read: await bring(story, { job: modeOf(doc.mode).reads, scene: first.scene, text: paras.map(p => bare(p.text)).join('\n') }),
    }),
    {
      project: doc.project,
      signal,
      only: doc.ai,
      onText: soFar => {
        const upTo = soFar.lastIndexOf('\n') + 1
        // Shorter than before means another key took over and starts from the top.
        if (upTo > shown && !signal.aborted) onChanges?.(measured(readAnswer(soFar.slice(0, upTo), paras, doc.mode).changes).good)
        shown = upTo
      },
    },
  )
  if (!made || signal.aborted) throw new Stopped()
  if (!docOf(id)) throw new Stopped()
  if (made.ai && !docOf(id).ai) change(id, { ai: made.ai })
  const answer = readAnswer(made.text, paras, doc.mode)
  if (made.cut && !answer.done) {
    if (paras.length > 1) return 'halve'
    throw new WriterError('Your co-writer ran out of room. Try a shorter part, or another AI.')
  }
  if (!answer.clear) throw new WriterError('Your co-writer gave no clear answer. Try again, or pick another AI in Settings.')
  const { good, lost } = measured(answer.changes)
  return { ...answer, changes: good, lost: answer.lost + lost }
}

const standsIn = (html: string, texts: string[]) => {
  const here = new Set(parasOf(html).map(t => t.trim()))
  return texts.every(t => here.has(t.trim()))
}

/** Has every change held against the original by a second reading. False when that didn't work out. */
async function compared(id: string, ids: string[], signal: AbortSignal): Promise<boolean> {
  const doc = docOf(id)
  const changes = doc.changes.filter(c => ids.includes(c.id) && c.checking)
  if (!changes.length) return true
  const was = new Map(doc.paras.map(p => [p.id, bare(p.text)]))
  const context = changes
    .map((c, i) => `Pair ${i + 1}\n<before>\n${c.paras.map(p => was.get(p)).join('\n')}\n</before>\n<after>\n${c.to.map(bare).join('\n')}\n</after>`)
    .join('\n\n')
  let verdict: ReturnType<typeof readVerdict> = null
  try {
    const made = await compose({ task: 'verify', context }, { project: doc.project, signal, onText: () => {} })
    verdict = made && readVerdict(made.text)
  } catch (error) {
    if (signal.aborted) throw error
    // The edit itself is fine. That it wasn't compared is said on the page.
    if (!(error instanceof WriterError)) console.error('The second reading failed:', error)
  }
  if (signal.aborted || !docOf(id)) throw new Stopped()
  changes.forEach((c, i) => {
    const what = verdict?.get(i + 1)
    dispatch(edits.changesSet({ id, ids: [c.id], change: { checking: false, ...(what && { warnings: [`${DIFFERENT} ${what}`, ...c.warnings] }) } }))
  })
  return verdict !== null
}

/** Has one change made again, another way. */
export const tryAgain = (id: string, changeId: string, wish: string) =>
  whileWanted(id, async signal => {
    const doc = docOf(id)
    const old = doc.changes.find(c => c.id === changeId)
    if (!old || old.state !== 'open') return
    const paras = doc.paras.filter(p => old.paras.includes(p.id))
    const answer = await ask(id, paras, { signal, wish, avoid: [old.to.map(bare).join('\n')] })
    if (answer === 'halve' || !answer.changes.length) {
      notifyOops('It had nothing better to offer this time.')
      return
    }
    const ids = paras.map(p => p.id)
    dispatch(edits.suggested({ id, paras: ids, changes: answer.changes, whole: true }))
    const read = await compared(id, answer.changes.map(c => c.id), signal)
    if (!read)
      dispatch(edits.changesSet({ id, ids: answer.changes.map(c => c.id), change: { warnings: ['This version wasn’t compared with the original.', ...answer.changes[0].warnings] } }))
  })

/* Deciding */

/** Files a scene as it is, unless its newest version already says the same. */
function file(project: string, scene: string, label: string, html: string, by: 'you' | 'ai', ai?: EditSession['ai']) {
  const latest = storyOf(project)?.snapshots.find(s => s.scene === scene)
  if (latest?.html !== html) dispatch(library.snapshotTaken({ project, scene, by, label, html, ...(ai && { ai }) }))
}

/** Puts changes into the manuscript, one scene at a time, each in one step. Says how many weren't possible. */
export function accept(id: string, ids: string[]): { done: string[]; gone: string[] } {
  const doc = docOf(id)
  const wanted = doc?.changes.filter(c => ids.includes(c.id) && c.state === 'open' && !c.checking) ?? []
  const byId = new Map(doc?.paras.map(p => [p.id, p]))
  // Someone who turned down every word of a suggestion has kept their own.
  const mine = wanted.filter(c => swapFor(c, byId).to.join('\n') === swapFor(c, byId).from.join('\n')).map(c => c.id)
  if (mine.length) dispatch(edits.changesSet({ id, ids: mine, change: { state: 'refused' } }))
  const done: string[] = []
  const gone: string[] = []
  const real = wanted.filter(c => !mine.includes(c.id))
  for (const scene of new Set(real.map(c => byId.get(c.paras[0])!.scene))) {
    const here = real.filter(c => byId.get(c.paras[0])!.scene === scene)
    const story = storyOf(doc.project)
    const html = story && locate(story, scene)?.scene.html
    if (!html) {
      gone.push(...here.map(c => c.id))
      continue
    }
    const { html: next, missed } = swapAll(html, here.map(c => swapFor(c, byId)))
    gone.push(...missed)
    const put = here.filter(c => !missed.includes(c.id)).map(c => c.id)
    done.push(...put)
    if (!put.length) continue
    file(doc.project, scene, `Before the ${nameOf(doc).toLowerCase()}`, html, 'you')
    dispatch(library.sceneWritten({ project: doc.project, scene, html: next, counts: false }))
    file(doc.project, scene, nameOf(doc), next, 'ai', doc.ai)
  }
  if (done.length) dispatch(edits.changesSet({ id, ids: done, change: { state: 'kept' } }))
  if (gone.length) dispatch(edits.changesSet({ id, ids: gone, change: { state: 'gone' } }))
  if (doc) {
    keep(id)
    settle(id)
  }
  return { done, gone }
}

export function refuse(id: string, ids: string[]) {
  dispatch(edits.changesSet({ id, ids, change: { state: 'refused' } }))
  keep(id)
  settle(id)
}

/** Keeps the author's wording for good: no later edit may touch it either. */
export function leave(id: string, para: string, on = true) {
  const doc = docOf(id)
  const found = doc?.paras.find(p => p.id === para)
  if (!doc || !found) return
  dispatch(library.leaveSet({ project: doc.project, scene: found.scene, text: bare(found.text).trim(), on }))
  change(id, { paras: doc.paras.map(p => (p.id === para ? { ...p, leave: on } : p)) })
  const about = doc.changes.filter(c => c.paras.includes(para) && c.state === 'open').map(c => c.id)
  if (on && about.length) refuse(id, about)
}

/** Takes a decision back. False when the paragraph was changed since, so there is nothing to put back. */
export function reopen(id: string, ids: string[]): boolean {
  const doc = docOf(id)
  if (!doc) return false
  const byId = new Map(doc.paras.map(p => [p.id, p]))
  const back = doc.changes.filter(c => ids.includes(c.id) && c.state === 'kept')
  const free = doc.changes.filter(c => ids.includes(c.id) && c.state !== 'kept').map(c => c.id)
  for (const scene of new Set(back.map(c => byId.get(c.paras[0])!.scene))) {
    const here = back.filter(c => byId.get(c.paras[0])!.scene === scene)
    const story = storyOf(doc.project)
    const html = story && locate(story, scene)?.scene.html
    if (!html) continue
    const { html: next, missed } = swapAll(
      html,
      here.map(c => {
        const { from, to, ...rest } = swapFor(c, byId)
        return { ...rest, from: to, to: from }
      }),
      true,
    )
    if (next !== html) dispatch(library.sceneWritten({ project: doc.project, scene, html: next, counts: false }))
    free.push(...here.filter(c => !missed.includes(c.id)).map(c => c.id))
  }
  dispatch(edits.changesSet({ id, ids: free, change: { state: 'open' } }))
  keep(id)
  settle(id)
  return free.length === ids.length
}

/** Takes one word change out of a suggestion, or puts it back. */
export function turn(id: string, changeId: string, hunk: number) {
  const found = docOf(id)?.changes.find(c => c.id === changeId)
  if (!found || found.state !== 'open') return
  const now = found.without ?? []
  const without = now.includes(hunk) ? now.filter(h => h !== hunk) : [...now, hunk]
  const doc = docOf(id)
  const story = storyOf(doc.project)
  const swap = swapFor({ ...found, without }, new Map(doc.paras.map(p => [p.id, p])))
  const scene = doc.paras.find(p => p.id === found.paras[0])!.scene
  dispatch(edits.changesSet({
    id, ids: [changeId], change: {
      without,
      // What the second reading said was about the whole suggestion, so it stays.
      ...(story && {
        warnings: [
          ...found.warnings.filter(w => w.startsWith(DIFFERENT)),
          ...warningsFor(story, scene, doc.mode, swap.from.join('\n'), swap.to.join('\n')),
        ],
      }),
    },
  }))
  keep(id)
}

/** The author's own wording for a suggestion. */
export function reword(id: string, changeId: string, to: string[]) {
  const doc = docOf(id)
  const found = doc?.changes.find(c => c.id === changeId)
  if (!doc || !found || found.state !== 'open') return
  dispatch(edits.changesSet({ id, ids: [changeId], change: { to, without: [], warnings: [], checking: false } }))
  keep(id)
}
