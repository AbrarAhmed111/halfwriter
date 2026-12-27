import { createNextState } from '@reduxjs/toolkit'
import { stampOf } from '@/memory/chunks'
import { findEntity, today } from '@/memory/notes'
import type { Put } from '@/store/librarySlice'
import type { Entity, EntityKind, Origin, Plan, PlanKind, Project, StoryEvent } from '@/utils/types'
import { entityNamed, fieldsNow, finalFields, LISTS, TEXTS, unanswered } from './compare'
import { placeOf } from './source'
import type { BibleImport, Fields, Proposal, Section } from './types'

const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'] as const
const text = (value: Fields[string]) => (typeof value === 'string' ? value.trim() : '')
const list = (value: Fields[string]) => (Array.isArray(value) ? value : [])
const number = (value: Fields[string]) => (typeof value === 'number' ? value : undefined)

/** People first, so that what is said about them finds them. */
const ORDER: Proposal['kind'][] = ['entry', 'bond', 'overview', 'plan', 'thread', 'event', 'decision', 'style', 'belief', 'rumour']

/** Why a proposal can't be saved yet, in words for the author. */
export function blockedBy(project: Project, p: Proposal): string {
  if (unanswered(p).length) return 'Choose which version is right first.'
  if (p.kind === 'bond' || p.kind === 'belief') {
    const lost = (p.pair ?? [p.name]).filter(n => !entityNamed(project, n))
    if (lost.length) return `${lost.join(' and ')} ${lost.length > 1 ? 'aren’t' : 'isn’t'} in your story yet. Approve them first.`
  }
  return ''
}

/** Where something comes from that was told in a conversation. */
export interface Talked {
  talk: string
  at: number
  /** The author's message that a section of what was read stands for. */
  message: (section: string) => string
}

/** What a proposal takes the place of. Something that was only added to is still there. */
function replaced(p: Proposal): Origin['was'] {
  const now = finalFields(p)
  const old = Object.entries(p.before).filter(([field, was]) => {
    const will = now[field]
    if (typeof was === 'string') return was.trim() && typeof will === 'string' && will.trim() && !will.includes(was.trim().replace(/[.\s]+$/, ''))
    return typeof was === 'number' && typeof will === 'number' && will !== was
  })
  return old.length ? (Object.fromEntries(old) as Origin['was']) : undefined
}

/**
 * What approving some proposals changes in the story, one record at a time. Records keep their ids. A new one is
 * named after its proposal, so saving the same thing twice changes nothing.
 */
export function adopt(
  project: Project, proposals: Proposal[], from: { id: string; name: string; work: Pick<BibleImport['work'], 'facts'> }, sections: Map<string, Section>, talked?: Talked,
) {
  const kept: string[] = []
  const records: Record<string, string> = {}
  const next = createNextState(project, draft => {
    for (const p of [...proposals].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))) {
      if (blockedBy(draft as Project, p)) continue
      const id = put(draft as Project, p, `${from.id}-${stampOf(p.id)}`)
      kept.push(p.id)
      records[p.id] = id
      const facts = p.facts.flatMap(f => from.work.facts.find(o => o.id === f) ?? [])
      // The same part of the document counts once, however many facts it gave.
      const places = facts.filter((f, i) => facts.findIndex(o => o.section === f.section) === i)
      const all = (draft.origins ??= {})
      const before = all[id]?.find(o => o.proposal === p.id && o.import === from.id)
      const was = talked && replaced(p)
      const origins: Origin[] = places.slice(0, 6).map(f => ({
        import: from.id, proposal: p.id, doc: from.name, section: talked ? '' : placeOf(sections.get(f.section)), ...(f.quote && { quote: f.quote }),
        ...(talked && {
          talk: talked.talk, message: talked.message(f.section), at: before?.at ?? talked.at,
          as: was && (!f.as || f.as === 'canon') ? ('correction' as const) : (f.as ?? 'canon'), ...(was && { was }),
        }),
      }))
      if (!origins.length) continue
      all[id] = [...(all[id] ?? []).filter(o => o.proposal !== p.id || o.import !== from.id), ...origins].slice(-20)
    }
  })
  return { after: next, puts: changesBetween(project, next), kept, records }
}

const RECORDS = ['entities', 'plans', 'decisions', 'threads', 'events', 'rules', 'facts', 'intents'] as const
const MAPS = ['overview', 'origins', 'follows'] as const
const scenesOf = (project: Project) => project.parts.flatMap(p => p.chapters).flatMap(c => c.scenes)

/** What turns one version of a story's notes into another. Of its scenes, only who is in them and where. */
export function changesBetween(was: Project, now: Project): Put[] {
  const puts: Put[] = []
  for (const key of RECORDS) {
    const old = new Map<string, unknown>((was[key] ?? []).map(r => [r.id, r]))
    for (const record of now[key] ?? []) if (old.get(record.id) !== record) puts.push({ list: key, id: record.id, was: old.get(record.id), now: record })
    const left = new Set((now[key] ?? []).map(r => r.id))
    for (const [id, record] of old) if (!left.has(id)) puts.push({ list: key, id, was: record })
  }
  for (const key of MAPS) {
    const [old, made] = [was[key], now[key]] as (Record<string, unknown> | undefined)[]
    for (const id of Object.keys(made ?? {})) if (old?.[id] !== made![id]) puts.push({ list: key, id, was: old?.[id], now: made![id] })
    for (const id of Object.keys(old ?? {})) if (made?.[id] === undefined && old![id] !== undefined) puts.push({ list: key, id, was: old![id] })
  }
  const before = new Map(scenesOf(was).map(s => [s.id, s]))
  for (const { id, who, place } of scenesOf(now)) {
    const old = before.get(id)
    if (old && (old.place !== place || old.who.join() !== who.join())) puts.push({ list: 'scenes', id, was: { who: old.who, place: old.place }, now: { who, place } })
  }
  return puts
}

export const reversed = (puts: Put[]): Put[] => [...puts].reverse().map(p => ({ ...p, was: p.now, now: p.was }))

/** Puts one proposal in. Returns the id its source is noted under. */
function put(project: Project, p: Proposal, fresh: string): string {
  const f = finalFields(p)
  const ids = (names: string[]) => [...new Set(names.flatMap(n => entityNamed(project, n)?.id ?? findEntity(project, n)?.id ?? []))]

  // What the author leaves open is remembered as open, so the co-writer won't take either side.
  for (const c of p.conflicts.filter(c => c.choice === 'open')) {
    const id = `decision-${fresh}-${c.field}`
    if (!project.decisions.some(d => d.id === id))
      project.decisions.push({ id, text: `Not decided yet: ${c.question}`, reason: `“${c.existing}” or “${c.imported}”`, date: today(), status: 'proposed' })
  }

  if (p.kind === 'entry') {
    const known = project.entities.find(e => e.id === p.record) ?? entityNamed(project, p.name)
    const kind = p.sort as EntityKind
    let entity = known
    if (!entity) {
      project.entities.push({ id: `${kind}-${fresh}`, kind, name: p.name, aliases: [], role: '', summary: '', traits: [], appears: [] })
      entity = project.entities[project.entities.length - 1]
    }
    const record = entity as Entity & Record<string, unknown>
    for (const field of TEXTS) if (text(f[field])) record[field] = text(f[field])
    for (const field of LISTS) {
      // A name can only point at one entry.
      const items = list(f[field]).filter(n => field !== 'aliases' || !project.entities.some(e => e !== entity && [e.name, ...e.aliases].some(a => a.toLowerCase() === n.toLowerCase())))
      if (items.length) record[field] = items
    }
    return entity.id
  }
  if (p.kind === 'bond') {
    const [from, to] = p.pair!.map(n => entityNamed(project, n)!)
    const verb = text(f.text).replace(/[.\s]+$/, '')
    const others = (from.relationships ?? []).filter(r => r.to !== to.id)
    const was = (from.relationships ?? []).find(r => r.to === to.id)
    from.relationships = [...others, { to: to.id, verb, since: was?.since ?? '' }]
    return from.id
  }
  if (p.kind === 'overview') {
    if (text(f.text)) (project.overview ??= {})[p.sort as 'premise'] = text(f.text)
    return `overview:${p.sort}`
  }
  if (p.kind === 'plan') {
    const plans = (project.plans ??= [])
    const known = plans.find(o => o.id === p.record)
    const who = ids(list(f.who))
    const knows = ids(list(f.knows))
    const since = new Map(Object.entries(p.from ?? {}).flatMap(([name, n]) => ids([name]).map(id => [id, n] as const)))
    const chapter = number(f.chapter)
    const reveal = number(f.reveal)
    const plan: Plan = {
      ...(known ?? { id: `plan-${fresh}`, kind: p.sort as PlanKind, text: '' }),
      ...(text(f.text) && { text: text(f.text) }),
      status: p.standing,
      ...(chapter && { chapter }),
      ...(reveal !== undefined && { reveal }),
      ...(who.length && { who: [...new Set([...(known?.who ?? []), ...who])] }),
      ...(knows.length && { knows: [...(known?.knows ?? []), ...knows.filter(id => !known?.knows?.some(k => k.who === id)).map(id => ({ who: id, ...(since.has(id) && { from: since.get(id) }) }))] }),
      ...(p.nobody && !knows.length && !known?.knows?.length && { knows: [] }),
      ...(text(f.why) && { why: text(f.why) }),
    }
    const at = plans.findIndex(o => o.id === plan.id)
    if (at >= 0) plans[at] = plan
    else plans.push(plan)
    return plan.id
  }
  if (p.kind === 'thread') {
    const id = p.record ?? `thread-${fresh}`
    const known = project.threads.find(t => t.id === id)
    if (known) known.question = text(f.text) || known.question
    else project.threads.push({ id, name: p.name, question: text(f.text), status: 'unresolved', beats: [], note: '' })
    return id
  }
  if (p.kind === 'event') {
    const known = project.events.find(e => e.id === p.record)
    if (known) {
      known.detail = text(f.text) || known.detail
      return known.id
    }
    const season = SEASONS.find(s => s.toLowerCase() === text(f.season).toLowerCase())
    const year = number(f.year)
    const chapter = number(f.chapter)
    const who = ids(list(f.who))
    if (chapter) {
      const event: StoryEvent = { id: `event-${fresh}`, title: p.name, detail: text(f.text), ...(year !== undefined && { year }), ...(season && { season }), day: '', chapter, who, place: text(f.place) }
      const at = project.events.findIndex(e => e.id === event.id)
      if (at >= 0) project.events[at] = event
      else project.events.push(event)
      return event.id
    }
    // The timeline can only place what has a chapter. The rest is remembered with whom it is about.
    const about = entityNamed(project, text(f.place))?.id ?? who[0]
    const said = `${year !== undefined && !text(f.text).includes(String(year)) ? `${year}: ` : ''}${text(f.text)}`
    if (about) {
      const entity = project.entities.find(e => e.id === about)!
      if (!entity.past?.includes(said)) entity.past = [entity.past, said].filter(Boolean).join(' ')
      return entity.id
    }
    const id = `lore-${fresh}`
    if (!project.entities.some(e => e.id === id))
      project.entities.push({ id, kind: 'lore', name: p.name, aliases: [], role: 'What happened before', summary: said, traits: [], appears: [] })
    return id
  }
  if (p.kind === 'style') {
    const id = `rule-${fresh}`
    const known = project.rules.find(r => r.id === id)
    if (known) known.text = text(f.text)
    else project.rules.push({ id, text: text(f.text), on: true })
    return id
  }
  if (p.kind === 'belief') {
    const entity = entityNamed(project, p.name)!
    const said = text(f.text)
    if (!entity.learns?.some(l => l.text === said))
      entity.learns = [...(entity.learns ?? []), { text: said, chapter: number(f.chapter) ?? 1, ...(p.wrong ? { wrong: true } : { belief: true }) }]
    return entity.id
  }
  if (p.kind === 'rumour') {
    const id = `fact-${fresh}`
    if (!project.facts.some(o => o.id === id))
      project.facts.push({ id, entity: entityNamed(project, p.name)?.id ?? '', text: text(f.text), status: 'canon', scene: '', quote: '', confidence: 1, rumour: true })
    return id
  }
  const id = p.record ?? `decision-${fresh}`
  const known = project.decisions.find(d => d.id === id)
  if (known) Object.assign(known, { text: text(f.text) || known.text, reason: text(f.why) || known.reason, status: p.standing })
  else project.decisions.push({ id, text: text(f.text), reason: text(f.why), date: today(), status: p.standing })
  return id
}

/** Proposals that are in the story already, whatever their own state says. Their answer may not have been saved in time. */
export function alreadyIn(project: Project, imported: Pick<BibleImport, 'id'>) {
  return new Set(Object.values(project.origins ?? {}).flat().filter(o => o.import === imported.id).map(o => o.proposal))
}

/**
 * Facts the author has answered already, here or in an earlier bible: ones they turned down, and ones they approved
 * that the story still holds as they were saved. When the story has moved on since, they are compared again.
 */
export function decidedBefore(project: Project, all: Pick<BibleImport, 'id' | 'proposals'>[]) {
  const decided = new Set<string>()
  const origins = Object.entries(project.origins ?? {})
  for (const { id, proposals } of all)
    for (const p of proposals ?? []) {
      if (p.state === 'waiting') continue
      const record = origins.find(([, list]) => list.some(o => o.import === id && o.proposal === p.id))?.[0]
      if (p.state === 'rejected' || (record && holds(project, p, record))) p.facts.forEach(f => decided.add(f))
    }
  return decided
}

function holds(project: Project, p: Proposal, record: string) {
  // Something remembered in another form than it was proposed in can only be checked for being there.
  if (p.kind === 'style') return project.rules.some(r => r.id === record)
  if (p.kind === 'event' && !project.events.some(e => e.id === record)) return project.entities.some(e => e.id === record)
  const now = fieldsNow(project, { ...p, record })
  return Boolean(now) && Object.entries(finalFields(p)).every(([field, value]) => {
    if (!(p.kind === 'entry' ? [...TEXTS, ...LISTS] : ['text']).includes(field as 'role')) return true
    const saved = now![field]
    if (Array.isArray(value)) return value.every(v => (saved as string[] | undefined)?.includes(v) || field === 'aliases')
    return !value || text(saved) === text(value).replace(p.kind === 'bond' ? /[.\s]+$/ : /$^/, '')
  })
}
