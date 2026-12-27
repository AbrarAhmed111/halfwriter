import type { EntityKind, PlanKind, Telling } from '@/utils/types'
import { clip } from '@/utils/cowriter'
import type { BibleFact, EntryField, OverviewKey, Section } from './types'

export type Loose = Record<string, unknown>

/** Every object in a reply, however the AI laid them out. A last one that broke off is left out. */
export function objectsIn(text: string): Loose[] {
  const found: Loose[] = []
  let depth = 0
  let start = 0
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '\\') i++
      else if (c === '"') quoted = false
      // A quote can't run over a line, so this object is broken. The next line starts afresh.
      else if (c === '\n') {
        quoted = false
        depth = 0
      }
    } else if (c === '"' && depth) quoted = true
    else if (c === '{' && !depth++) start = i
    else if (c === '}' && depth && !--depth) {
      try {
        const object = JSON.parse(text.slice(start, i + 1))
        if (object && typeof object === 'object') found.push(object)
      } catch {
        // Not valid, so nothing in it can be trusted.
      }
    }
  }
  // An object that never closed hides the ones after it.
  const next = depth ? text.indexOf('\n', start) : -1
  return next < 0 ? found : [...found, ...objectsIn(text.slice(next + 1))]
}

export const line = (value: unknown, max = 1_200) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
export const names = (value: unknown, max = 100) =>
  (Array.isArray(value) ? value : typeof value === 'string' ? [value] : [])
    .map(v => line(v, max))
    .filter((v, i, all) => v && all.indexOf(v) === i)
    .slice(0, 40)
export const whole = (value: unknown, least = 1, most = 999) => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isInteger(n) && n >= least && n <= most ? n : undefined
}
export const share = (value: unknown, instead: number) =>
  typeof value === 'number' && value >= 0 && value <= 1 ? value : instead

const ENTRIES: Record<string, EntityKind> = { person: 'character', place: 'location', thing: 'item', group: 'faction', rule: 'lore' }
const FIELDS: Record<string, EntryField> = {
  role: 'role', summary: 'summary', past: 'past', wants: 'wants', speech: 'speech', trait: 'traits', traits: 'traits',
  alias: 'aliases', aliases: 'aliases', knows: 'knows', unaware: 'unaware',
}
const OVERVIEW: OverviewKey[] = ['premise', 'themes', 'conflicts', 'direction', 'ending']
const TELLINGS: Telling[] = ['canon', 'explanation', 'correction', 'idea', 'hypothesis', 'belief', 'rumour', 'mystery', 'decision']
const PLANS: PlanKind[] = ['event', 'death', 'twist', 'secret', 'foreshadowing', 'outline']

/** A heading without its number in the document, which says nothing about the story. */
export const plainHeading = (heading: string) => heading.replace(/^\d+(?:\.\d+)*[.)]\s+|^\d+(?:\.\d+)+\s+/, '')
const CHAPTER = /\b(?:chapters?|ch|kapitel|chapitre|cap[ií]tulo|capitolo|hoofdstuk|глава)\b/iu
/** Whether a section really speaks of this chapter. AIs like to take the number of a heading for one. */
const tells = (section: Section, chapter: number) => {
  const text = `${section.path.map(plainHeading).join('\n')}\n${section.text}`
  return new RegExp(`(?<!\\d)${chapter}(?!\\d)`).test(text) ? CHAPTER.test(text) || !/\p{Script=Latin}/u.test(text) : CHAPTER.test(text) && !/\d/.test(text)
}

const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Turns a reply about some sections into facts. Nothing in the reply is taken on trust. */
export function factsIn(reply: string, sections: Section[]): BibleFact[] {
  const plain = sections.map(s => bare(`${s.path.join(' ')} ${s.text}`))
  const counts = new Map<string, number>()
  return objectsIn(reply).flatMap(o => {
    const text = line(o.text)
    if (!text || typeof o.kind !== 'string') return []
    // The quote is proof. Without it, the section the AI named is only its word.
    const quote = line(o.q, 200)
    const words = bare(quote)
    const named = sections[Number(line(String(o.s ?? '')).replace(/^\D+/, '')) - 1]
    const at = words.length > 5 ? plain.findIndex((p, i) => p.includes(words) && (!named || sections[i] === named)) : -1
    const other = at < 0 && words.length > 5 ? plain.findIndex(p => p.includes(words)) : at
    const section = sections[other] ?? named ?? (sections.length === 1 ? sections[0] : undefined)
    if (!section) return []

    const n = counts.get(section.id) ?? 0
    counts.set(section.id, n + 1)
    const standing = o.sure === 'proposed' || o.sure === 'open' || o.as === 'idea' || o.as === 'hypothesis' ? 'proposed' : 'confirmed'
    const base: Omit<BibleFact, 'kind'> = {
      id: `${section.id}.${n}`, section: section.id, text, standing,
      sure: Math.min(share(o.c, 0.9), other < 0 ? 0.6 : 1),
      ...(other >= 0 && { quote }),
      ...(o.sure === 'open' && { open: true }),
      ...(TELLINGS.includes(o.as as Telling) && { as: o.as as Telling }),
      ...(line(o.why) && { why: line(o.why, 400) }),
    }
    const who = names(o.who)
    // Someone who learns it later comes with the chapter: {"who":"Fenn","from":5}.
    const knowers = (Array.isArray(o.knows) ? o.knows : [o.knows]).map((k): Loose => (k && typeof k === 'object' ? (k as Loose) : { who: k }))
    const knows = names(knowers.map(k => k.who))
    const from = Object.fromEntries(knowers.flatMap(k => {
      const since = whole(k.from)
      return line(k.who, 100) && since && tells(section, since) ? [[line(k.who, 100), since]] : []
    }))
    const chapter = whole(o.chapter)
    const reveal = whole(o.reveal, 0)
    const about = {
      ...(who.length && { who }),
      ...(knows.length && { knows }),
      ...(Object.keys(from).length > 0 && { from }),
      ...(chapter !== undefined && tells(section, chapter) && { chapter }),
      ...(reveal !== undefined && (!reveal || tells(section, reveal)) && { reveal }),
    }
    const name = line(o.name, 100)
    // What readers may not know yet can't go into a profile, which is read freely while writing.
    const secret = (said: string, whose: string[]): BibleFact[] => [
      { ...base, kind: 'plan', sort: 'secret', text: said, ...about, who: [...new Set([...whose, ...who])].filter(Boolean) },
    ]
    // Nothing undecided may read as true, so it is kept as an idea instead.
    const idea = (said: string): BibleFact[] => [{ ...base, kind: 'decision', text: said }]

    if (Object.hasOwn(ENTRIES, o.kind)) {
      const field = FIELDS[line(o.field)] ?? 'summary'
      if (!name) return []
      const whose = `${name}: ${text}`
      const said = field === 'role' || field === 'traits' || field === 'aliases' ? whose : text
      if (o.hidden === true && field !== 'aliases') return secret(field === 'knows' ? `${name} knows: ${text}` : said, [name])
      if (standing !== 'confirmed') return idea(said)
      return [{ ...base, kind: 'entry', sort: ENTRIES[o.kind], name, field }]
    }
    if (o.kind === 'belief' || o.kind === 'rumour') {
      if (standing !== 'confirmed') return idea(text)
      if (o.kind === 'belief' && !name) return []
      return [{ ...base, kind: o.kind, as: o.kind, ...(name && { name }), ...(about.chapter && { chapter: about.chapter }), ...(o.wrong === true && { wrong: true }) }]
    }
    if (o.kind === 'bond') {
      const to = line(o.to, 100)
      if (!name || !to || name === to) return []
      const said = `${name} ${text} ${to}.`
      if (o.hidden === true) return secret(said, [name, to])
      return standing === 'confirmed' ? [{ ...base, kind: 'bond', name, to }] : idea(said)
    }
    const part = OVERVIEW.find(k => k === o.kind)
    if (part) {
      if (standing !== 'confirmed') return idea(text)
      return o.hidden === true && part !== 'ending' ? secret(text, []) : [{ ...base, kind: 'overview', sort: part }]
    }
    const plan = PLANS.find(k => k === o.kind)
    // An undecided plan is a question for the author, not something to write toward.
    if (plan) return base.open ? idea(text) : [{ ...base, kind: 'plan', sort: plan, ...about }]
    if (o.kind === 'history') {
      if (o.hidden === true) return secret(text, who)
      if (standing !== 'confirmed') return idea(text)
      const season = line(o.season, 20)
      const place = line(o.place, 100)
      const year = whole(o.year, -99_999, 99_999)
      return [{ ...base, kind: 'event', name: line(o.title, 100) || clip(text, 80), ...about, ...(year !== undefined && { year }), ...(season && { season }), ...(place && { place }) }]
    }
    if (o.kind === 'question') return base.open ? idea(text) : [{ ...base, kind: 'thread', name: name || clip(text, 60) }]
    if (o.kind === 'style') return standing === 'confirmed' ? [{ ...base, kind: 'style' }] : idea(text)
    return [{ ...base, kind: 'decision' }]
  })
}

/** Moves facts that give the story away out of what is read openly while writing, and into the secrets. */
export function veiled(facts: BibleFact[], hidden: string[] = []): BibleFact[] {
  const away = new Set(hidden)
  return facts.map(f => {
    if (!away.has(f.id) || f.field === 'aliases') return f
    const { id, section, quote, standing, sure, name, to, chapter, reveal } = f
    const text =
      f.kind === 'bond' ? `${name} ${f.text} ${to}.`
        : f.field === 'role' || f.field === 'traits' ? `${name}: ${f.text}`
          : f.field === 'knows' ? `${name} knows: ${f.text}`
            : f.field === 'unaware' ? `${name} doesn’t know: ${f.text}` : f.text
    if (!['entry', 'bond', 'event'].includes(f.kind) && !(f.kind === 'overview' && f.sort !== 'ending')) return f
    const who = f.kind === 'event' ? (f.who ?? []) : f.kind === 'overview' ? [] : f.kind === 'bond' ? [name!, to!] : f.sort === 'character' ? [name!] : []
    return {
      id, section, standing, sure, kind: 'plan', sort: 'secret', text, who,
      ...(quote && { quote }), ...(chapter && { chapter }), ...(reveal !== undefined && { reveal }),
    }
  })
}
