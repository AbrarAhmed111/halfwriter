import { notifyDone, notifyOops } from '@/components/ui/toast'
import { stampOf } from '@/memory/chunks'
import { imports, type ImportRun } from '@/store/importSlice'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { usableOf } from '@/utils/ais'
import { uid } from '@/utils/text'
import { compose, WriterError } from '@/utils/writer'
import type { Project } from '@/utils/types'
import { adopt, alreadyIn, blockedBy, decidedBefore, reversed } from './adopt'
import { missing, plainBond, proposalsIn } from './compare'
import { factsIn, objectsIn, plainHeading, veiled } from './facts'
import { shelfFor, type ImportShelf } from './shelf'
import { packed, sectionsOf } from './source'
import { batchesOf, joinsIn, matchOf, siftsOf, stampOfFacts, targetsOf, veilIn, veilsOf, type Batch, type Target } from './targets'
import type { BibleImport, Joined, Proposal, Same, Section, Work } from './types'

/**
 * Reads a story bible and lays it beside the story, a few pages at a time. It goes on while the writer is on another
 * page, and keeps what it has after every step, so one that was interrupted goes on where it stopped.
 */

/** Letters in one request. Models on the writer's own computer hold far less. */
const SIZES = { online: { read: 9_000, compare: 12_000, sift: 20_000, atOnce: 3 }, own: { read: 2_500, compare: 3_500, sift: 6_000, atOnce: 1 } }
const SOON = 800
const LATER = 5_000

const { dispatch, getState } = store
const docOf = (id: string) => getState().imports.docs[id]
const storyOf = (id: string): Project | undefined => getState().library.projects[id]

let sections: { id: string; map: Map<string, Section> } | undefined
/** The sections of an open import. */
export function sectionsFor(doc: Pick<BibleImport, 'id' | 'source'>) {
  if (sections?.id !== doc.id) sections = { id: doc.id, map: new Map(sectionsOf(doc.source).map(s => [s.id, s])) }
  return sections.map
}

/* Keeping */

type Part = 'status' | 'work' | 'proposals'
const waiting = new Map<string, Set<Part>>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()
const added = new Set<string>()

async function save(id: string): Promise<void> {
  timers.delete(id)
  const doc = docOf(id)
  const parts = waiting.get(id)
  if (!doc || !parts) return
  waiting.delete(id)
  const user = getState().memory.owner
  try {
    const shelf = await shelfFor(user)
    if (getState().memory.owner !== user) return
    const { project, ...whole } = doc
    if (added.has(id)) await shelf.save(project, id, Object.fromEntries([...parts].map(p => [p, doc[p]])))
    else {
      await shelf.add(project, whole)
      added.add(id)
    }
    if (docOf(id)) dispatch(imports.kept({ id, saved: true }))
  } catch (error) {
    if (getState().memory.owner !== user || !docOf(id)) return
    dispatch(imports.kept({ id, saved: false }))
    // A story that was made a moment ago may not have reached the account yet.
    if ((error as { code?: string })?.code === '23503') void import('@/store/keep').then(keep => keep.retrySync())
    else console.error('The story bible was not saved:', error)
    parts.forEach(p => keep(id, p, LATER))
  }
}

function keep(id: string, part: Part, ms = SOON) {
  waiting.set(id, (waiting.get(id) ?? new Set()).add(part))
  if (!timers.has(id)) timers.set(id, setTimeout(() => void save(id), ms))
}

function change(id: string, next: Partial<Pick<BibleImport, Part>>) {
  dispatch(imports.changed({ id, change: next }))
  for (const part of Object.keys(next) as Part[]) keep(id, part)
}
const worked = (id: string, next: Partial<Work>) => {
  const doc = docOf(id)
  if (doc) change(id, { work: { ...doc.work, ...next } })
}

/* Opening */

export async function listImports(project: string) {
  const user = getState().memory.owner
  const lines = await (await shelfFor(user)).list(project)
  if (getState().memory.owner !== user) return
  // One that was just started may not be stored yet.
  const here = Object.values(getState().imports.docs).filter(d => d.project === project && !lines.some(l => l.id === d.id))
  dispatch(imports.listed({ project, lines: [...here.map(({ id, name, at, status }) => ({ id, name, at, status })), ...lines] }))
}

/** Gets an import out. False when it isn't there. */
export async function openImport(project: string, id: string) {
  if (docOf(id)) return true
  const user = getState().memory.owner
  const doc = await (await shelfFor(user)).read(project, id)
  const story = storyOf(project)
  if (!doc || !story || getState().memory.owner !== user) return false
  added.add(id)
  // The story is saved first, so a closed tab can leave an answer unrecorded that the story already has.
  const inStory = alreadyIn(story, doc)
  const missed = doc.proposals.some(p => p.state === 'waiting' && inStory.has(p.id))
  dispatch(imports.opened({
    project,
    doc: missed
      ? { ...doc, proposals: doc.proposals.map(p => (p.state === 'waiting' && inStory.has(p.id) ? { ...p, state: 'approved' } : p)) }
      : doc,
  }))
  if (missed) keep(id, 'proposals')
  return true
}

export async function removeImport(project: string, id: string) {
  running.get(id)?.abort()
  const user = getState().memory.owner
  clearTimeout(timers.get(id))
  timers.delete(id)
  waiting.delete(id)
  try {
    await (await shelfFor(user)).remove(project, id)
    dispatch(imports.removed({ project, id }))
  } catch (error) {
    console.error('The story bible was not deleted:', error)
    notifyOops('We couldn’t delete it. Try again.')
  }
}

/* Reading and comparing */

const running = new Map<string, AbortController>()
export const stopImport = (id: string) => running.get(id)?.abort()

/** Goes up when documents are read in a new way. What was read in an old way is read again then. */
const READING = 3

export function startImport(project: string, name: string, source: string) {
  const doc: BibleImport = {
    id: uid('bible'), name: name.slice(0, 300), at: Date.now(), source, status: 'working',
    work: { reading: READING, facts: [], read: {}, done: {} }, proposals: [],
  }
  dispatch(imports.opened({ project, doc }))
  keep(doc.id, 'status', 0)
  void goOn(doc.id)
  return doc.id
}

/** Runs jobs a few at a time. The first that fails stops the rest. */
async function inTurn<T>(jobs: T[], atOnce: number, run: (job: T) => Promise<void>) {
  const queue = [...jobs]
  let failed = false
  await Promise.all(
    Array.from({ length: Math.min(atOnce, queue.length) }, async () => {
      while (queue.length && !failed)
        try {
          await run(queue.shift()!)
        } catch (error) {
          failed = true
          throw error
        }
    }),
  )
}

class Stopped extends Error {}

/** Starts or goes on with an import. Everything done before stays done. */
export async function goOn(id: string, { again = false } = {}) {
  const opened = docOf(id)
  if (!opened || running.has(id)) return
  const { project } = opened
  const stop = new AbortController()
  running.set(id, stop)
  const user = getState().memory.owner
  // Another writer sat down, or the story is gone.
  const unsubscribe = store.subscribe(() => {
    if (getState().memory.owner !== user || !storyOf(project) || !docOf(id)) stop.abort()
  })
  const { signal } = stop
  let run: ImportRun = { step: 'read', done: 0, total: 0, busy: true }
  const say = (next: Partial<ImportRun>) => {
    run = { ...run, ...next }
    if (docOf(id)) dispatch(imports.ran({ id, run }))
  }
  say({})

  const { ais, desk } = getState()
  const { models, order, localOnly } = desk.prefs
  const [first] = usableOf(ais, [models.analysis, models.writing, ...order], localOnly)
  const size = first?.start ? SIZES.own : SIZES.online

  const ask = async (task: 'bible' | 'match' | 'veil' | 'sift' | 'compare', context: string) => {
    const answer = await compose({ task, context }, {
      project, signal, onText: () => {},
      // The example story has no ready-made reply for this.
      sample: () => { throw new WriterError('Connect an AI in Settings first.') },
    })
    if (!answer || signal.aborted) throw new Stopped()
    if (answer.ai && !run.ai) say({ ai: answer.ai })
    return answer
  }

  try {
    if (!first) throw new WriterError(localOnly ? 'Online AIs are turned off. Connect Ollama or LM Studio in Settings.' : 'Connect an AI in Settings first.')
    if (docOf(id).status === 'finished') change(id, { status: 'working' })
    const shelf = await shelfFor(user)
    const past = await lookBack(shelf, project, id)
    if (signal.aborted) throw new Stopped()
    await read(id, size, ask, say, past, again)
    await match(id, ask, say)
    await sift(id, size, ask, past)
    await compare(id, size, ask, say, past)
    const { proposals, work } = docOf(id)
    if (work.facts.length && run.ai) worked(id, { ai: run.ai })
    change(id, { status: proposals.some(p => isOpen(p)) ? 'review' : 'finished' })
    say({ busy: false })
  } catch (error) {
    if (error instanceof Stopped || signal.aborted) say({ busy: false })
    else {
      if (!(error instanceof WriterError)) console.error('The story bible could not be compared:', error)
      say({ busy: false, problem: error instanceof WriterError ? error.message : 'Something went wrong. What is done so far is kept.' })
      stop.abort()
    }
  } finally {
    unsubscribe()
    running.delete(id)
  }
}

type Past = Awaited<ReturnType<ImportShelf['past']>>
/** Saves asking twice about the same thing. Without it, the import only takes longer. */
async function lookBack(shelf: ImportShelf, project: string, id: string): Promise<Past> {
  try {
    return (await shelf.past(project, id)).filter(p => p.work.reading === READING)
  } catch (error) {
    console.error('Earlier story bibles could not be read:', error)
    return []
  }
}

type Ask = (task: 'bible' | 'match' | 'veil' | 'sift' | 'compare', context: string) => Promise<{ text: string; cut: boolean }>
type Say = (run: Partial<ImportRun>) => void
type Size = (typeof SIZES)['online']

/** What the AI gets to read: some sections, and the names the story knows. */
export const readingOf = (some: Section[], names: string[]) =>
  [
    names.length > 0 && `<known>${names.join('; ')}</known>`,
    ...some.map((s, i) => `<section id="S${i + 1}"${s.path.length ? ` under="${s.path.map(plainHeading).join(' > ').replace(/"/g, '')}"` : ''}>\n${s.text}\n</section>`),
  ].filter(Boolean).join('\n\n')

async function read(id: string, size: Size, ask: Ask, say: Say, past: Past, again: boolean) {
  const all = [...sectionsFor(docOf(id)).values()]
  const known = new Map(past.flatMap(p => Object.entries(p.work.read ?? {}).filter(([, how]) => how === 'read').map(([s]) => [s, p] as const)).reverse())
  const { work } = docOf(id)
  const state = { ...work.read }
  if (again) for (const s of Object.keys(state)) if (state[s] === 'failed') delete state[s]

  // Pages that are word for word as in an earlier bible were read then.
  const same = all.filter(s => !state[s.id] && known.has(s.id))
  if (same.length || again) {
    const wanted = new Set(same.map(s => s.id))
    const lost = new Set(Object.keys(work.read).filter(s => !state[s]))
    same.forEach(s => (state[s.id] = 'read'))
    worked(id, {
      read: state,
      facts: [...work.facts.filter(f => !lost.has(f.section)), ...past.flatMap(p => p.work.facts.filter(f => wanted.has(f.section) && known.get(f.section) === p))],
    })
  }

  const left = all.filter(s => !state[s.id])
  const count = () => Object.keys(docOf(id)?.work.read ?? {}).length
  say({ step: 'read', done: count(), total: all.length })
  const story = storyOf(docOf(id).project)!
  const names = story.entities.map(e => [e.name, ...e.aliases].join(', ')).slice(0, 200)

  const take = async (some: Section[], tries = 0): Promise<void> => {
    const answer = await ask('bible', readingOf(some, names))
    const objects = objectsIn(answer.text).length
    // It ran out of room, so it is asked again about less at a time.
    if ((answer.cut || !objects) && some.length > 1) {
      const half = Math.ceil(some.length / 2)
      await take(some.slice(0, half))
      return take(some.slice(half))
    }
    if (!objects && !tries) return take(some, 1)
    const facts = factsIn(answer.text, some)
    // A long section it had nothing to say about was passed over.
    const passed = !tries ? some.filter(s => s.text.length > 60 && !facts.some(f => f.section === s.id)) : []
    const { work } = docOf(id)
    const mine = new Set(some.filter(s => !passed.includes(s)).map(s => s.id))
    const how = !objects || answer.cut ? 'failed' : 'read'
    worked(id, {
      read: { ...work.read, ...Object.fromEntries([...mine].map(s => [s, how] as const)) },
      facts: [...work.facts.filter(f => !mine.has(f.section)), ...facts.filter(f => mine.has(f.section))],
    })
    say({ done: count() })
    // A few at a time get a closer look. Once more is enough, as some pages hold nothing about the story.
    for (const few of packed(passed, s => s.text.length, size.read / 3, 5)) await take(few, 1)
  }
  await inTurn(packed(left, s => s.text.length + 80, size.read, 12), size.atOnce, some => take(some))
}

async function match(id: string, ask: Ask, say: Say) {
  const { work, project } = docOf(id)
  const wanted = matchOf(work.facts, storyOf(project)!)
  if (!wanted || work.same?.of === wanted.of) return
  say({ step: 'match', done: 0, total: 1 })
  const { text } = await ask('match', wanted.context)
  const pairs = objectsIn(text).flatMap((o): Same[] => {
    const [a, b] = [o.a, o.b].map(l => wanted.labels.get(String(l)))
    return a && b && a !== b ? [{ a, b }] : []
  })
  worked(id, { same: { of: wanted.of, pairs: [...(work.same?.pairs ?? []), ...pairs] } })
}

/** A few pages at a time, nobody can tell a twist from a plain fact. So all facts are looked at together once. */
async function sift(id: string, size: Size, ask: Ask, past: Past) {
  const doc = docOf(id)
  const settled = decidedBefore(storyOf(doc.project)!, [doc, ...past])
  const facts = doc.work.facts.filter(f => !settled.has(f.id))
  const of = stampOf(facts.map(f => f.id).join())
  // What is left after the author answered some was looked at with them.
  const seen = doc.work.sift && doc.proposals.length > 0 && facts.every(f => doc.proposals.some(p => p.facts.includes(f.id)))
  if (facts.length < 2 || doc.work.sift?.of === of || seen) return
  const hidden: string[] = []
  const joined: Joined[] = []
  await inTurn(veilsOf(facts, size.sift), size.atOnce, async ({ context, labels, known }) => {
    const { text } = await ask('veil', context)
    hidden.push(...veilIn(objectsIn(text), labels, known))
  })
  // What went to the secrets is joined with them.
  await inTurn(siftsOf(veiled(facts, hidden), size.sift / 2), size.atOnce, async ({ context, labels }) => {
    const { text } = await ask('sift', context)
    joined.push(...joinsIn(objectsIn(text), labels))
  })
  worked(id, { sift: { of, hidden, joined } })
}

const isOpen = (p: Proposal) => p.state === 'waiting' && p.verdict !== 'same'

/** Puts new proposals beside the ones there are. What the author has answered is never replaced. */
function propose(id: string, made: Proposal[], done: Record<string, string>) {
  const doc = docOf(id)
  if (!doc) return
  const next = new Map(doc.proposals.map(p => [p.id, p]))
  for (const p of made) if (!next.has(p.id) || next.get(p.id)!.state === 'waiting') next.set(p.id, p)
  change(id, { proposals: [...next.values()], work: { ...doc.work, done: { ...doc.work.done, ...done } } })
}

const doneOf = (targets: Target[]) => Object.fromEntries(targets.map(t => [t.key, stampOfFacts(t)]))
const targetsIn = (batch: Batch) => [...batch.tasks.values()].map(t => t.target)

async function compare(id: string, size: Size, ask: Ask, say: Say, past: Past) {
  const doc = docOf(id)
  const story = storyOf(doc.project)!
  const settled = decidedBefore(story, [doc, ...past])
  const facts = veiled(doc.work.facts, doc.work.sift?.hidden).filter(f => !settled.has(f.id))
  if (doc.work.facts.length - facts.length !== (doc.work.skipped ?? 0) && !doc.proposals.length)
    worked(id, { skipped: doc.work.facts.length - facts.length })
  const targets = targetsOf(facts, story, doc.work.same?.pairs, doc.work.sift?.joined)
  const left = targets.filter(t => doc.work.done[t.key] !== stampOfFacts(t))

  const plain = left.flatMap(t => {
    const p = plainBond(t, story)
    return p ? [{ t, p }] : []
  })
  if (plain.length) propose(id, plain.map(x => x.p), doneOf(plain.map(x => x.t)))
  const rest = left.filter(t => !plain.some(x => x.t === t))
  let done = targets.length - rest.length
  say({ step: 'compare', done, total: targets.length })

  const take = async (batch: Batch, tries = 0): Promise<void> => {
    const { text } = await ask('compare', batch.context)
    const lost = missing(batch, text)
    const told = targetsIn(batch).filter(t => !lost.includes(t))
    // What it left out is asked once more. After that, the facts are shown to the author as they are.
    if (lost.length && !tries) {
      if (told.length) {
        const of = new Set(told)
        const some: Batch = { ...batch, tasks: new Map([...batch.tasks].filter(([, t]) => of.has(t.target))) }
        propose(id, proposalsIn(some, text, story), doneOf(told))
        say({ done: (done += told.length) })
      }
      for (const again of batchesOf(lost, story, size.compare / 2)) await take(again, 1)
      return
    }
    propose(id, proposalsIn(batch, text, story), doneOf(targetsIn(batch)))
    say({ done: (done += batch.tasks.size) })
  }
  await inTurn(batchesOf(rest, story, size.compare), size.atOnce, batch => take(batch))
}

/** Compares one thing again, with what the author said about it or because the story has changed since. */
export async function compareAgain(id: string, proposal: Proposal, answer = proposal.answer ?? '') {
  const doc = docOf(id)
  const story = storyOf(doc.project)
  if (!story) return
  const facts = veiled(doc.work.facts, doc.work.sift?.hidden).filter(f => proposal.facts.includes(f.id))
  const [first, ...more] = targetsOf(facts, story, doc.work.same?.pairs, doc.work.sift?.joined)
  if (!first) return
  const target: Target = { ...first, facts: [first, ...more].flatMap(t => t.facts) }
  const [batch] = batchesOf([target], story, SIZES.online.compare, answer ? { [target.key]: answer } : {})
  const { signal } = new AbortController()
  try {
    const reply = await compose({ task: 'compare', context: batch.context }, {
      project: doc.project, signal, onText: () => {},
      sample: () => { throw new WriterError('Connect an AI in Settings first.') },
    })
    if (!reply || !docOf(id)) return
    if (missing(batch, reply.text).length) throw new WriterError('The co-writer gave no clear answer. Try again.')
    const [made] = proposalsIn(batch, reply.text, story)
    const now = docOf(id).proposals
    change(id, { proposals: now.map(p => (p.id === proposal.id && p.state === 'waiting' ? { ...made, id: p.id, ...(answer && { answer }) } : p)) })
    finishIfDone(id)
  } catch (error) {
    notifyOops(error instanceof WriterError ? error.message : 'That didn’t work. Try again.')
  }
}

/* The author's answers */

function finishIfDone(id: string) {
  const doc = docOf(id)
  if (!doc || doc.status !== 'review' || doc.proposals.some(isOpen)) return
  change(id, { status: 'finished' })
  // Everything is decided, so searching by meaning is brought up to date now and not after a quiet moment.
  void import('@/store/keep').then(k => k.retrySync())
  void import('@/memory/keeper').then(k => k.tend(true)).catch(error => console.error('Story Memory was not updated:', error))
}

export function editProposal(id: string, ids: string[], next: Partial<Proposal>) {
  dispatch(imports.proposalsSet({ id, ids, change: next }))
  keep(id, 'proposals')
}

/** Saves approved changes into the story. What can't be saved yet stays where it is. */
export function approve(id: string, ids: string[]) {
  const doc = docOf(id)
  const story = doc && storyOf(doc.project)
  if (!story) return
  const wanted = doc.proposals.filter(p => ids.includes(p.id) && isOpen(p))
  const { puts, kept } = adopt(story, wanted, doc, sectionsFor(doc))
  if (!kept.length) {
    const why = wanted.map(p => blockedBy(story, p)).find(Boolean)
    if (why) notifyOops(why)
    return
  }
  const at = { project: doc.project }
  dispatch(library.recordsPut({ ...at, puts }))
  editProposal(id, kept, { state: 'approved' })
  finishIfDone(id)
  const held = wanted.length - kept.length
  notifyDone(
    `${kept.length > 1 ? `${kept.length} changes` : 'Change'} saved to your story${held ? `, ${held} still need${held > 1 ? '' : 's'} you` : ''}`,
    () => {
      dispatch(library.recordsPut({ ...at, puts: reversed(puts) }))
      reopen(id, kept)
    },
  )
}

export function reject(id: string, ids: string[]) {
  const open = docOf(id)?.proposals.filter(p => ids.includes(p.id) && isOpen(p)).map(p => p.id) ?? []
  if (!open.length) return
  editProposal(id, open, { state: 'rejected' })
  finishIfDone(id)
  notifyDone(open.length > 1 ? `${open.length} changes turned down` : 'Change turned down', () => reopen(id, open))
}

/** Puts changes back among the ones waiting for an answer. */
export function reopen(id: string, ids: string[]) {
  editProposal(id, ids, { state: 'waiting' })
  if (docOf(id)?.status === 'finished') change(id, { status: 'review' })
}
