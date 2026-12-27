import { createNextState } from '@reduxjs/toolkit'
import { changesBetween } from '@/bible/adopt'
import { entityNamed, LISTS, TEXTS } from '@/bible/compare'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { uid } from '@/utils/text'
import type { Difference, Done, Entity, EntityKind, Project } from '@/utils/types'
import { findEntity } from './notes'

/** What the co-writer was asked to do to the story's notes. Nothing in it can be trusted to be there. */
type Ask = Record<string, unknown>

const KINDS: Record<string, EntityKind> = { person: 'character', place: 'location', thing: 'item', group: 'faction', rule: 'lore' }
/** More than anyone asks for in one breath. A reply with more has gone wrong. */
const MOST = 30

const line = (value: unknown, max = 2_000) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
const list = (value: unknown) =>
  (Array.isArray(value) ? value : [value]).map(v => line(v, 300)).filter(Boolean).slice(0, 20)
const part = (value: unknown): Ask => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Ask) : {})
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const union = (...lists: (string[] | undefined)[]) =>
  lists.flatMap(l => l ?? []).filter((v, i, all) => all.findIndex(o => same(o, v)) === i)

/** Splits an answer into what to read and the changes it asks for: lines that start with @@. */
export function splitEdits(reply: string): { text: string; asks: Ask[] } {
  const asks: Ask[] = []
  const said = reply.split('\n').filter(l => {
    if (!/^\s*@@/.test(l)) return true
    try {
      const ask = JSON.parse(l.slice(l.indexOf('{'), l.lastIndexOf('}') + 1))
      if (typeof ask?.do === 'string' && asks.length < MOST) asks.push(ask)
    } catch {
      // A line cut off halfway asks for nothing.
    }
    return false
  })
  return { text: said.join('\n').trim(), asks }
}

/** An entry by its label, its name, or a part of its name that only one person has. */
function pick(project: Project, value: unknown): Entity | undefined {
  const said = line(value, 200).replace(/^\[(.*)\]$/, '$1')
  if (!said) return undefined
  const known = project.entities.find(e => e.id === said) ?? entityNamed(project, said)
  if (known) return known
  const people = project.entities.filter(e => e.kind === 'character' && e.name.split(' ').some(p => same(p, said)))
  return people.length > 1 ? undefined : findEntity(project, said)
}

/** Whether another entry goes by this name. A name can only point at one. */
const taken = (project: Project, name: string, by: Entity) =>
  project.entities.some(e => e !== by && [e.name, ...e.aliases].some(n => same(n, name)))

/** Points everything that names one entry at another one, or at nothing. */
function repoint(project: Project, from: string, to?: string) {
  const swap = (ids: string[]) =>
    ids.includes(from) ? [...new Set(ids.flatMap(id => (id === from ? (to ?? []) : id)))] : ids
  for (const scene of project.parts.flatMap(p => p.chapters).flatMap(c => c.scenes)) scene.who = swap(scene.who)
  for (const event of project.events) event.who = swap(event.who)
  for (const plan of project.plans ?? []) {
    if (plan.who) plan.who = swap(plan.who)
    if (plan.knows?.some(k => k.who === from))
      plan.knows = plan.knows
        .flatMap(k => (k.who !== from ? k : to ? { ...k, who: to } : []))
        .filter((k, i, all) => all.findIndex(o => o.who === k.who) === i)
  }
  for (const e of project.entities)
    if (e.relationships?.some(r => r.to === from))
      e.relationships = e.relationships
        .flatMap(r => (r.to !== from ? r : to ? { ...r, to } : []))
        .filter((r, i, all) => r.to !== e.id && all.findIndex(o => o.to === r.to) === i)
  // What is remembered about someone who is deleted stays, the same as when they are deleted by hand.
  if (!to) return
  for (const fact of project.facts) if (fact.entity === from) fact.entity = to
  for (const intent of project.intents) if (intent.about === from) intent.about = to
}

/** Scenes and events hold the name of a place, not its id. */
function moved(project: Project, from: string, to: string) {
  for (const scene of project.parts.flatMap(p => p.chapters).flatMap(c => c.scenes)) if (scene.place === from) scene.place = to
  for (const event of project.events) if (event.place === from) event.place = to
}

/** Changes what an entry says. Texts are replaced. Lists only gain and lose what is named. */
function revise(project: Project, entity: Entity, ask: Ask) {
  const [set, add, drop] = [part(ask.set), part(ask.add), part(ask.drop)]
  const record = entity as Entity & Record<string, unknown>
  for (const field of TEXTS) if (typeof set[field] === 'string') record[field] = line(set[field])
  if (typeof set.kind === 'string' && Object.hasOwn(KINDS, set.kind)) entity.kind = KINDS[set.kind]
  const name = line(set.name, 80)
  if (name && name !== entity.name && !taken(project, name, entity)) {
    const old = entity.name
    entity.name = name
    // The pages still say the old name, so it keeps leading here.
    if (!same(old, name)) entity.aliases = union(entity.aliases, [old])
    if (entity.kind === 'location') moved(project, old, name)
  }
  for (const field of LISTS) {
    const less = list(drop[field])
    // Some models give the whole list where only what is new was asked for. Nothing is lost by taking it as that.
    const more = [...list(set[field]), ...list(add[field])].filter(v => field !== 'aliases' || !taken(project, v, entity))
    if (!less.length && !more.length) continue
    record[field] = union(record[field] as string[] | undefined, more).filter(v => !less.some(l => same(l, v)))
  }
  entity.aliases = entity.aliases.filter(a => !same(a, entity.name))
}

/** Makes one entry of two. Whatever only one of them says is kept. */
function absorb(project: Project, kept: Entity, gone: Entity) {
  const both = (a?: string, b?: string) =>
    !a?.trim() || !b?.trim() || a.includes(b) ? a?.trim() || b?.trim() || '' : b.includes(a) ? b : `${a.trim()} ${b.trim()}`
  kept.role ||= gone.role
  kept.summary = both(kept.summary, gone.summary)
  for (const field of ['past', 'wants', 'speech'] as const) {
    const text = both(kept[field], gone[field])
    if (text) kept[field] = text
  }
  if (!kept.now && gone.now) kept.now = gone.now
  if (!kept.mood && gone.mood) kept.mood = gone.mood
  kept.traits = union(kept.traits, gone.traits)
  for (const field of ['knows', 'unaware'] as const) if (gone[field]) kept[field] = union(kept[field], gone[field])
  if (gone.arc) kept.arc = [...(kept.arc ?? []), ...gone.arc].sort((a, b) => a.chapter - b.chapter)
  if (gone.tracks) kept.tracks = [...(kept.tracks ?? []), ...gone.tracks.filter(t => !kept.tracks?.some(o => o.label === t.label))]
  if (gone.from) kept.from = [...(kept.from ?? []), ...gone.from.filter(l => !kept.from?.some(o => o.book === l.book && o.id === l.id))]
  const bonds = [...(kept.relationships ?? []), ...(gone.relationships ?? [])]
  if (bonds.length) kept.relationships = bonds.filter((r, i) => r.to !== kept.id && r.to !== gone.id && bonds.findIndex(o => o.to === r.to) === i)
  const origins = project.origins?.[gone.id]
  if (origins) {
    project.origins![kept.id] = [...(project.origins![kept.id] ?? []), ...origins].slice(-20)
    delete project.origins![gone.id]
  }
  project.entities = project.entities.filter(e => e.id !== gone.id)
  repoint(project, gone.id, kept.id)
  if (kept.kind === 'location' && gone.kind === 'location') moved(project, gone.name, kept.name)
  kept.aliases = union(kept.aliases, [gone.name], gone.aliases).filter(a => !same(a, kept.name))
}

/** Does one thing to the story it is given. Returns what it did in words for the author, or nothing when it couldn't. */
function carryOut(project: Project, ask: Ask): string | undefined {
  if (ask.do === 'add') {
    const kind = Object.hasOwn(KINDS, String(ask.kind)) ? KINDS[String(ask.kind)] : undefined
    const name = line(ask.name, 80)
    if (!kind || !name || entityNamed(project, name)) return
    project.entities.push({ id: uid(kind), kind, name, aliases: [], role: '', summary: '', traits: [], appears: [] })
    revise(project, project.entities[project.entities.length - 1], { set: { ...part(ask.set), name, kind: undefined }, add: ask.add })
    return `Added ${name}`
  }
  if (ask.do === 'merge') {
    const all = Array.isArray(ask.who) ? ask.who.map(w => pick(project, w)) : []
    // With one of them unknown, there is no telling who was meant.
    if (all.some(e => !e)) return
    const [kept, ...rest] = [...new Set(all as Entity[])]
    if (!rest.length) return
    const names = [kept.name, ...rest.map(e => e.name)]
    rest.forEach(gone => absorb(project, kept, gone))
    revise(project, kept, ask)
    return `Merged ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}${names.includes(kept.name) ? '' : ` into ${kept.name}`}`
  }
  const entity = pick(project, ask.who)
  if (!entity) return
  const was = entity.name
  if (ask.do === 'change') {
    const before = JSON.stringify(entity)
    revise(project, entity, ask)
    if (JSON.stringify(entity) === before) return
    return was === entity.name ? `Updated ${was}` : `Renamed ${was} to ${entity.name}`
  }
  if (ask.do === 'remove') {
    // Or they would be back at the next mention of the one in the other book.
    if (project.follows && entity.from)
      project.follows.apart = [...new Set([...(project.follows.apart ?? []), ...entity.from.map(l => `${l.book}/${l.id}`)])]
    project.entities = project.entities.filter(e => e.id !== entity.id)
    repoint(project, entity.id)
    return `Deleted ${was}`
  }
  if (ask.do === 'bond') {
    const to = pick(project, ask.to)
    const verb = line(ask.text, 200).replace(/[.\s]+$/, '')
    if (!to || to === entity) return
    const old = entity.relationships?.find(r => r.to === to.id)
    if (!verb && !old) return
    entity.relationships = [
      ...(entity.relationships ?? []).filter(r => r !== old),
      ...(verb ? [{ to: to.id, verb, since: old?.since ?? '' }] : []),
    ]
    return verb ? `${was} ${verb} ${to.name}` : `Removed how ${was} and ${to.name} are tied`
  }
}

/** What to say about something that couldn't be done. */
const missed = (ask: Ask) => {
  const who = [ask.who ?? ask.name].flat().map(w => line(w, 80)).filter(Boolean).join(' and ')
  return who ? `Couldn’t change ${who}` : 'Couldn’t make one of the changes'
}

const WORDS: Record<string, string> = {
  name: 'Name', role: 'Role', summary: 'Summary', past: 'Before the story', wants: 'Wants', speech: 'How they talk',
  aliases: 'Other names', traits: 'Traits', knows: 'Knows', unaware: 'Doesn’t know',
}

/** What is different about the entries that are still there, field by field. */
function differences(before: Project, after: Project): Difference[] {
  const old = new Map(before.entities.map(e => [e.id, e as Entity & Record<string, unknown>]))
  const said = (value: unknown) => (Array.isArray(value) ? value.join(', ') : typeof value === 'string' ? value : '')
  return after.entities.flatMap(e => {
    const was = old.get(e.id)
    if (was === e) return []
    return Object.entries(WORDS).flatMap(([field, label]) => {
      const [a, b] = [said(was?.[field]), said((e as Entity & Record<string, unknown>)[field])]
      return a === b || (!was && field === 'name') ? [] : { label, was: a, now: b }
    })
  })
}

/** What the changes come to, without making them. */
export function plan(project: Project, asks: Ask[]) {
  const done: Done[] = []
  let next = project
  for (const ask of asks) {
    let text: string | undefined
    const after = createNextState(next, draft => {
      text = carryOut(draft as Project, ask)
    })
    const what = text ? differences(next, after) : []
    // One that didn't work leaves nothing behind.
    if (text) next = after
    done.push({ ask: JSON.stringify(ask), text: text ?? missed(ask), ...(!text && { failed: true }), ...(what.length && { what }) })
  }
  return { puts: changesBetween(project, next), done }
}

/** Makes the changes an answer asked for. Returns what was done, and how to take all of it back. */
export function makeEdits(id: string, asks: Ask[]): { done: Done[]; undo?: () => void } {
  const project = store.getState().library.projects[id]
  if (!project || !asks.length) return { done: [] }
  const { puts, done } = plan(project, asks)
  if (!puts.length) return { done }
  store.dispatch(library.recordsPut({ project: id, puts }))
  // Finding who is in which scene is part of the change, so what is taken back is worked out from the outcome.
  const back = changesBetween(store.getState().library.projects[id], project)
  return { done, undo: () => void store.dispatch(library.recordsPut({ project: id, puts: back })) }
}
