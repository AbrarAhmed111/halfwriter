import { adopt, alreadyIn, blockedBy, changesBetween } from '@/bible/adopt'
import { layBeside, nobodyThere, sizeNow } from '@/bible/beside'
import { entityNamed, finalFields, movedOn } from '@/bible/compare'
import { targetsOf } from '@/bible/targets'
import type { BibleFact, Conflict, Proposal } from '@/bible/types'
import { labelOf, shown, titleOf } from '@/components/bible/words'
import { notifyDone } from '@/components/ui/toast'
import { present } from '@/components/write/history'
import { putMessage, talkOf, type Where } from '@/memory/converse'
import { findEntity } from '@/memory/notes'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import store from '@/store/store'
import type { Entity, Project } from '@/utils/types'
import { compose, WriterError } from '@/utils/writer'
import { ANSWERS, readingOf, toldIn } from './find'
import type { Found, Saved, Unclear } from './types'

/**
 * From what the author told in a conversation to a change in the story, by the same steps as a story bible that is
 * brought in. Everything stays on the message until the author says yes.
 */

const { dispatch, getState } = store
const storyOf = (id: string): Project | undefined => getState().library.projects[id]
const messageOf = (at: Where, id: string) => talkOf(at)?.messages.find(m => m.id === id)
const foundOf = (at: Where, id: string) => messageOf(at, id)?.found
const running = new Map<string, AbortController>()

function set(at: Where, id: string, next: Partial<Found>) {
  const message = messageOf(at, id)
  if (message?.found) putMessage(at, { ...message, found: { ...message.found, ...next } })
}

class Stopped extends Error {}

/** Still to be answered: not left out, and not in the story already. */
const isOpen = (p: Proposal) => p.state === 'waiting' && p.verdict !== 'same'

/** Beliefs and rumours are never held against the facts, so there is nothing to compare. */
const loose = (f: BibleFact) => f.kind === 'belief' || f.kind === 'rumour'
function plainly(f: BibleFact, story: Project): Proposal {
  const about = f.name ? entityNamed(story, f.name) : undefined
  const low = f.text.toLowerCase()
  const there = f.kind === 'belief'
    ? about?.learns?.some(l => l.text.toLowerCase() === low)
    : story.facts.some(o => o.rumour && o.text.toLowerCase() === low)
  return {
    id: `p-${f.id}`, category: 'people', kind: f.kind, name: about?.name ?? f.name ?? '', verdict: there ? 'same' : 'new',
    before: {}, after: { text: f.text, ...(f.chapter && { chapter: f.chapter }) }, standing: 'confirmed', changes: [], why: '',
    sure: f.sure, facts: [f.id], conflicts: [], state: 'waiting', ...(f.wrong && { wrong: true }),
  }
}

/** Everyone a name in a talk can mean. “John” is John Hale, unless there are two of them. */
function meant(story: Project, name: string): Entity[] {
  const exact = entityNamed(story, name)
  if (exact) return [exact]
  const low = name.trim().toLowerCase()
  const some = story.entities.filter(e => e.kind === 'character' && e.name.toLowerCase().split(' ').includes(low))
  const found = some.length ? undefined : findEntity(story, name)
  return found ? [found] : some
}
const namesOf = (f: BibleFact) => [
  ...(f.name && ['entry', 'bond', 'belief', 'rumour'].includes(f.kind) ? [f.name] : []), ...(f.to ? [f.to] : []), ...(f.who ?? []), ...(f.knows ?? []),
]

/** Asks who is meant when a name fits several people, and uses what the author answered. */
function whoIsWho(facts: BibleFact[], story: Project, asks: Unclear[]) {
  const full = new Map<string, string>()
  const open: Unclear[] = []
  for (const name of new Set(facts.flatMap(namesOf))) {
    const some = meant(story, name)
    if (some.length < 2) {
      full.set(name, some[0]?.name ?? name)
      continue
    }
    const question = `Which ${name} do you mean, ${some.map(e => e.name).join(' or ')}?`
    const said = (asks.find(a => a.question === question && a.answer)?.answer ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u)
    // Only the part of the name that tells them apart settles it.
    const fits = some.filter(e => e.name.toLowerCase().split(' ').some(w => w !== name.toLowerCase() && said.includes(w)))
    if (fits.length === 1) full.set(name, fits[0].name)
    else open.push({ question })
  }
  return { full, open }
}
const inFull = (f: BibleFact, full: Map<string, string>): BibleFact => {
  const of = (name: string) => full.get(name) ?? name
  return {
    ...f,
    ...(f.name && { name: of(f.name) }),
    ...(f.to && { to: of(f.to) }),
    ...(f.who && { who: f.who.map(of) }),
    ...(f.knows && { knows: f.knows.map(of) }),
    ...(f.from && { from: Object.fromEntries(Object.entries(f.from).map(([n, since]) => [of(n), since])) }),
  }
}

/** The question that is asked when the AI wrote none speaks of a story bible. */
const inTalk = ({ question, existing, imported }: Conflict) => {
  const end = (text: string) => text.replace(/[.\s]+$/, '')
  return /story bible says/i.test(question) ? `Your notes say: ${end(existing)}. You said now: ${end(imported)}. Which one is right?` : question
}

async function compared(facts: BibleFact[], story: Project, ask: (context: string) => Promise<{ text: string }>) {
  const made: Proposal[] = facts.filter(loose).map(f => plainly(f, story))
  const rest = facts.filter(f => !loose(f))
  await layBeside(targetsOf(rest, story), story, sizeNow()!, ask, some => made.push(...some))
  return made.map(p => {
    const from = Object.assign({}, ...facts.filter(f => p.facts.includes(f.id)).map(f => f.from ?? {})) as Record<string, number>
    return {
      ...p, ...(Object.keys(from).length && { from }),
      conflicts: p.conflicts.map(c => ({ ...c, question: inTalk(c) })),
    }
  })
}

/** Works out what the author told and what it would change. Goes on from where it failed, and changes nothing itself. */
export async function look(at: Where, id: string): Promise<void> {
  const message = messageOf(at, id)
  const story = storyOf(at.project)
  if (!message?.found || !story || running.has(id)) return
  const control = new AbortController()
  const { signal } = control
  const user = getState().memory.owner
  running.set(id, control)
  // Another writer sat down, or the story or the talk is gone.
  const unsubscribe = store.subscribe(() => {
    if (getState().memory.owner !== user || !storyOf(at.project) || !foundOf(at, id)) control.abort()
  })
  dispatch(memory.looked({ id, busy: true }))
  if (message.found.problem) set(at, id, { problem: undefined })
  let done = false
  const ask = async (task: 'told' | 'compare', context: string) => {
    const answer = await compose({ task, context }, { project: at.project, signal, onText: () => {} })
    if (!answer || signal.aborted) throw new Stopped()
    return answer
  }
  try {
    if (!sizeNow()) throw new WriterError(nobodyThere())
    const { of, asks: known } = message.found
    let { facts } = message.found
    if (!facts) {
      const chat = present(talkOf(at)!.messages)
      const mine = of.flatMap(o => chat.find(m => m.id === o) ?? [])
      // “Save this” may be about what the co-writer said, so that goes along too.
      const before = chat.slice(0, Math.max(0, ...mine.map(m => chat.indexOf(m)))).filter(m => !mine.includes(m))
      const { context, sections } = readingOf(mine, before, story.entities.map(e => [e.name, ...e.aliases].join(', ')).slice(0, 200), known)
      let read = toldIn((await ask('told', context)).text, sections)
      // Some models say something else first and forget the rest.
      if (!read.clear) read = toldIn((await ask('told', context)).text, sections)
      if (!read.clear) throw new WriterError('Your co-writer gave no clear answer. Try again.')
      facts = read.facts
      const open = read.asks.filter(a => !known?.some(k => k.answer && k.question === a.question))
      set(at, id, { facts, asks: [...(known ?? []).filter(k => k.answer), ...open] })
    }
    const now = storyOf(at.project)!
    const asked = foundOf(at, id)!.asks ?? []
    const { full, open } = whoIsWho(facts, now, asked)
    const fresh = open.filter(o => !asked.some(a => a.question === o.question && !a.answer))
    if (fresh.length) set(at, id, { asks: [...asked.filter(a => !fresh.some(o => o.question === a.question)), ...fresh] })
    // What is about someone who isn't known yet waits for that answer.
    const clear = facts.filter(f => namesOf(f).every(n => full.has(n))).map(f => inFull(f, full))
    const made = await compared(clear, now, context => ask('compare', `<source>talk</source>\n\n${context}`))
    if (signal.aborted || !foundOf(at, id)) return
    const proposals = made.map(p => (isSaved(p, foundOf(at, id)!.saved) ? { ...p, verdict: 'same' as const } : p))
    const waits = proposals.some(isOpen) || foundOf(at, id)!.asks?.some(a => !a.answer)
    // The rest is as it was when it was saved before.
    if (waits) set(at, id, { proposals })
    else settle(at, id, foundOf(at, id)!.saved?.length ? 'saved' : 'nothing')
    done = true
  } catch (error) {
    if (error instanceof Stopped || signal.aborted) return
    if (!(error instanceof WriterError)) console.error('What the author told could not be worked out:', error)
    set(at, id, { saving: undefined, problem: error instanceof WriterError ? error.message : 'Something went wrong. Nothing was saved.' })
  } finally {
    unsubscribe()
    if (running.get(id) === control) {
      running.delete(id)
      dispatch(memory.looked({ id, busy: false }))
    }
  }
  if (done && foundOf(at, id)?.saving && foundOf(at, id)?.state === 'open') commit(at, id)
}

/** A card that is answered keeps only what it shows. */
function settle(at: Where, id: string, state: Found['state']) {
  const { points, of, saved } = foundOf(at, id)!
  const message = messageOf(at, id)!
  putMessage(at, { ...message, found: { points, of, state, ...(saved?.length && { saved }) } })
}

/** The author's yes. What was asked for before it was all worked out is saved as soon as it is. */
export async function save(at: Where, id: string): Promise<void> {
  const found = foundOf(at, id)
  const story = storyOf(at.project)
  if (!found || !story || found.state === 'saved') return
  set(at, id, { state: 'open', saving: true, problem: undefined })
  if (running.has(id)) return
  // What the author saw must be what is changed.
  if (!found.proposals || found.proposals.some(p => isOpen(p) && movedOn(story, p) && !alreadyIn(story, { id: `told-${id}` }).has(p.id))) {
    set(at, id, { proposals: undefined })
    return look(at, id)
  }
  commit(at, id)
}

/** Whether only the author can say how it is meant. */
export const isUnclear = (p: Proposal) => p.verdict === 'unsure' && !p.edited

/** People that something is told about without a word on who they are. They get an entry with only their name. */
function strangers(story: Project, all: Proposal[]): Proposal[] {
  const names = all.flatMap(p => p.pair ?? (p.kind === 'belief' && p.name ? [p.name] : []))
  const coming = new Set(all.filter(p => p.kind === 'entry').map(p => p.name.toLowerCase()))
  return [...new Map(names.map(n => [n.toLowerCase(), n])).values()]
    .filter(n => !entityNamed(story, n) && !coming.has(n.toLowerCase()))
    .map(name => ({
      id: `p-name-${name.toLowerCase()}`, category: 'people', kind: 'entry', sort: 'character', name, verdict: 'new', before: {}, after: {},
      standing: 'confirmed', changes: [], why: '', sure: 1, facts: [], conflicts: [], state: 'approved',
    }))
}

/** What a saved change comes to, in words for the author. */
function told(p: Proposal, id: string): Saved[] {
  const base = { id, kind: p.kind, title: titleOf(p) }
  const rows = Object.entries(finalFields(p)).flatMap(([field, value]) => {
    const [was, now] = [shown(field, p.before[field]), shown(field, value)]
    return now && now !== was ? [{ ...base, label: labelOf(field, p.kind), was, now }] : []
  })
  const open = p.conflicts.filter(c => c.choice === 'open').map(c => ({ ...base, label: 'Left open', was: '', now: c.question }))
  return [...rows, ...open]
}

/** Whether all of it was saved from this card before. An answer makes everything be read again. */
const isSaved = (p: Proposal, saved: Saved[] = []) => {
  const rows = told(p, '')
  return rows.length > 0 && rows.every(r => saved.some(s => s.kind === r.kind && s.title === r.title && s.label === r.label && s.now === r.now))
}

function commit(at: Where, id: string) {
  const message = messageOf(at, id)
  const story = storyOf(at.project)
  const before = message?.found
  if (!story || !before?.proposals) return
  const from = { id: `told-${id}`, name: '', work: { facts: before.facts ?? [] } }
  const source = {
    talk: at.talk, at: Date.now(),
    message: (section: string) => (section === ANSWERS ? before.of[0] : section),
  }
  const open = before.proposals.filter(isOpen)
  const ready = open.filter(p => !isUnclear(p))
  const news = strangers(story, ready)
  const { after, kept, records } = adopt(story, [...news, ...ready], from, new Map(), source)
  const puts = changesBetween(story, after)
  const saved = [...(before.saved ?? []), ...ready.flatMap(p => (records[p.id] ? told(p, records[p.id]) : []))]
  const left = open.filter(p => !kept.includes(p.id))
  const asks = before.asks?.filter(a => !a.answer)

  if (puts.length) dispatch(library.recordsPut({ project: at.project, puts }))
  if (left.length || asks?.length) set(at, id, { proposals: left, saved, saving: undefined })
  else {
    set(at, id, { saved })
    settle(at, id, saved.length ? 'saved' : 'ignored')
  }
  if (!puts.length) return
  // Finding who is in which scene is part of the change, so what is taken back is worked out from the outcome.
  const back = changesBetween(storyOf(at.project)!, story)
  undos.set(id, () => {
    undos.delete(id)
    dispatch(library.recordsPut({ project: at.project, puts: back }))
    if (messageOf(at, id)) putMessage(at, { ...messageOf(at, id)!, found: { ...before, saving: undefined } })
  })
  notifyDone('Saved to your Story Bible', () => takeBack(id))
}

/** How to take back what was saved last from a card, for as long as the app is open. */
const undos = new Map<string, () => void>()
export const canTakeBack = (id: string) => undos.has(id)
export const takeBack = (id: string) => undos.get(id)?.()

/** The author's no. Nothing in the story changes, and it isn't asked again in this conversation. */
export function ignore(at: Where, id: string) {
  const found = foundOf(at, id)
  if (!found) return
  running.get(id)?.abort()
  if (running.delete(id)) dispatch(memory.looked({ id, busy: false }))
  settle(at, id, found.saved?.length ? 'saved' : 'ignored')
}

/** The author changes, answers or leaves out one point before saving. */
export function change(at: Where, id: string, proposal: string, next: Partial<Proposal>) {
  const proposals = foundOf(at, id)?.proposals?.map(p => (p.id === proposal ? { ...p, ...next } : p))
  if (proposals) set(at, id, { proposals })
}

/** What the author says to a question. All of it is read again with that. */
export async function reply(at: Where, id: string, question: string, answer: string) {
  const found = foundOf(at, id)
  if (!found || !answer.trim()) return
  const said = { question, answer: answer.trim() }
  const asks = found.asks ?? []
  set(at, id, {
    asks: asks.some(a => a.question === question) ? asks.map(a => (a.question === question ? said : a)) : [...asks, said],
    facts: undefined, proposals: undefined, saving: undefined,
  })
  await look(at, id)
}

/** The author points at a message of theirs that should be remembered, when the co-writer noticed nothing in it. */
export function remind(at: Where, id: string) {
  const message = messageOf(at, id)
  if (!message || message.found?.state === 'open') return
  putMessage(at, { ...message, found: { points: [], of: [id], state: 'open' } })
  void look(at, id)
}
