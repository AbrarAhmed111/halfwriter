import { findWords, termsOf } from '@/memory/search'
import type { Chunk } from '@/memory/chunks'
import type { Entity, Meeting, Moment, Project } from '@/utils/types'
import { findItem, ledgerOf, type Entry, type Knowing, type Ledger, type Mood, type Place } from './ledger'
import { PAST, type Span } from './time'
import type { How, Reads, Stance } from './types'

/**
 * What someone knows at one moment. It starts from nothing and adds what they lived through, were told or worked
 * out. When readers learn a thing plays no part in it: nothing here may ask for that.
 */

export interface Known {
  id: string
  text: string
  how: How
  by?: string
  stance: Stance
  part?: string
  hides?: boolean
  scene?: string
  quote?: string
  unsure?: boolean
  /** For putting memories in order. */
  at: number
}
/** Something they don't know, for checking what they say. Never sent along with a question to them. */
export interface Dark {
  id: string
  text: string
  /** unclear: nothing says whether they know it, so the author is asked. */
  why: 'later' | 'unaware' | 'others' | 'unclear'
  scene?: string
}
export interface Mind {
  /** The moment, in story time. */
  at: number
  known: Known[]
  dark: Dark[]
  /** Their latest mood, and what they last felt towards each other person. */
  mood?: Mood
  towards: Mood[]
  /** Scenes they were part of until now, in the order they happened. */
  lived: Place[]
  /** Their life ends on the pages, and this is before it. */
  dies: boolean
}

const JUST = 0.0005

/** A moment as a point in story time. */
export function pointOf(ledger: Ledger, moment: Moment): number | undefined {
  if ('scene' in moment) {
    const span = ledger.clock.scenes.get(moment.scene)
    return span && (span === PAST ? PAST.hi : moment.edge === 'end' ? span.hi : span.lo - JUST)
  }
  const span = ledger.byId.get(moment.event)?.span
  return span && (span === PAST ? PAST.hi : moment.edge === 'after' ? span.hi : span.lo - JUST)
}

const takesPart = (place: Place, who: string) => place.here.some(h => h.who === who && h.as !== 'unaware')

/** When someone's life ends, no later than anything they still take part in. */
export function endOf(ledger: Ledger, who: string): Span | undefined {
  const death = ledger.deaths.get(who)?.span
  if (!death || death.hi - death.lo < 1) return death
  const alive = ledger.places.filter(p => p.span.hi <= death.hi && takesPart(p, who)).map(p => p.span.hi)
  return { lo: Math.max(death.lo, ...alive), hi: death.hi }
}

/** The last moment someone is alive and on the page, which is when they speak from unless the author picks another. */
export function latestMoment(ledger: Ledger, who: string): Moment {
  const end = endOf(ledger, who)
  const death = ledger.deaths.get(who)
  const last = (some: Place[]) => some.reduce<Place | undefined>((best, p) => (!best || p.span.hi >= best.span.hi ? p : best), undefined)
  const open = ledger.places.filter(p => p.scene.words > 0 && p.span !== PAST && p.span.hi < 1e6)
  const place = last(open.filter(p => takesPart(p, who) && (!end || p.span.lo <= end.lo)))
  if (death && end && (!place || place.span.hi >= end.lo)) return { event: death.id, edge: 'before' }
  const any = place ?? last(open) ?? ledger.places[ledger.places.length - 1]
  return { scene: any?.scene.id ?? '', edge: 'end' }
}

/** The point to stand them in. Nobody can speak after their own end, so that is as late as it gets. */
export function standAt(ledger: Ledger, who: string, moment?: Moment) {
  const wanted = pointOf(ledger, moment ?? latestMoment(ledger, who)) ?? pointOf(ledger, latestMoment(ledger, who)) ?? 0
  const end = endOf(ledger, who)
  if (!end) return { at: wanted, dies: false }
  const last = end.hi <= PAST.hi ? PAST.hi : end.lo - JUST
  return { at: Math.min(wanted, last), dies: true }
}

export function mindAt(project: Project, reads: Reads | undefined, person: Entity, meeting: Partial<Meeting> = {}): Mind {
  const ledger = ledgerOf(project, reads)
  const { at, dies } = standAt(ledger, person.id, meeting.at)
  const me = person.id
  const end = ledger.deaths.get(me)?.id
  // What else lies in the past can't be put before or after a scene there, so only the scene itself is sure.
  const then = meeting.at && 'scene' in meeting.at && ledger.clock.scenes.get(meeting.at.scene) === PAST ? meeting.at.scene : undefined
  const known = new Map<string, Known>()
  const dark = new Map<string, Dark>()
  const allow = new Set(meeting.allow)
  const hide = new Set(meeting.hide)
  const byRule = new Map<string, { says: 'knows' | 'unaware'; from?: string }>()
  for (const r of project.rulings ?? []) {
    if (r.who !== me || (r.says !== 'knows' && r.says !== 'unaware')) continue
    byRule.set(findItem(ledger.items, ledger.byId, r)?.id ?? r.item, { says: r.says, from: r.from })
  }
  const add = (id: string, k: Omit<Known, 'id'>) => {
    if (hide.has(id)) dark.set(id, { id, text: k.text, why: 'unaware', scene: k.scene })
    else if (!known.has(id)) known.set(id, { id, ...k })
  }

  /* What they came to know, latest first, because it says how it stands by now. */
  const mine = ledger.knowings.filter(k => k.who === me)
  const latest = new Map<string, Knowing>()
  for (const k of [...mine].sort((a, b) => a.span.hi - b.span.hi)) {
    const key = k.item ?? k.id
    if (k.span.hi <= at && !(k.until !== undefined && k.until <= at)) latest.set(key, k)
    else if (!latest.has(key)) dark.set(key, { id: key, text: (k.item && ledger.byId.get(k.item)?.text) || k.text, why: 'later', scene: k.scene })
  }

  for (const item of ledger.items) {
    const rule = byRule.get(item.id)
    const more = { scene: item.told[0], quote: item.quote, ...(item.unsure && { unsure: true }) }
    const no = (why: Dark['why']) => dark.set(item.id, { id: item.id, text: item.text, why, scene: item.told[0] })
    if (allow.has(item.id)) {
      add(item.id, { text: item.text, how: 'always', stance: 'knows', at, ...more })
      continue
    }
    if (item.id === end) {
      no('later')
      continue
    }
    if (then && item.kind === 'event' && item.span === PAST && !item.told.includes(then)) {
      no('unclear')
      continue
    }
    if (rule) {
      const from = rule.from ? ledger.clock.scenes.get(rule.from)?.hi ?? Infinity : -Infinity
      if (rule.says === 'knows' && from <= at) add(item.id, { text: item.text, how: 'always', stance: 'knows', at: Math.min(at, item.span.hi), ...more, unsure: undefined })
      else no(rule.says === 'knows' ? 'later' : 'unaware')
      continue
    }
    const learnt = latest.get(item.id)
    if (learnt) {
      latest.delete(item.id)
      dark.delete(item.id)
      if (learnt.stance === 'unaware') no('unaware')
      else add(item.id, fromKnowing(learnt, item))
      continue
    }
    if (item.truth === 'claimed') {
      heard(item, more)
      continue
    }
    const was = item.present.find(h => h.who === me)
    const over = item.span.hi <= at
    // The moment itself is where they are asked, also when nobody can say when in the past it was.
    if (was && was.as !== 'unaware' && over && item.kind === 'event')
      add(item.id, { text: item.text, how: was.as === 'did' ? 'lived' : 'saw', stance: 'knows', at: item.span.hi, ...more })
    else if (item.self && item.about.includes(me) && over && item.truth === 'true')
      add(item.id, { text: item.text, how: 'lived', stance: 'knows', at: item.span.hi, ...more })
    else if (item.common && over && item.truth === 'true')
      add(item.id, { text: item.text, how: 'always', stance: 'knows', at: item.span.hi, ...more })
    else if (!over && item.span.lo > at) no('later')
    // About themselves, and nothing says whether they know. Said wrongly, silence is easier to mend.
    else if (item.about.includes(me) && !dark.has(item.id)) no('unclear')
    else if (!dark.has(item.id)) no('others')
  }
  for (const k of latest.values()) {
    dark.delete(k.item ?? k.id)
    if (k.stance === 'unaware') dark.set(k.id, { id: k.id, text: k.text, why: 'unaware', scene: k.scene })
    else add(k.item ?? k.id, fromKnowing(k))
  }

  /** What someone says of themselves or others is known to those who heard it, as something that was said. */
  function heard(item: Entry, more: Partial<Known>) {
    const told = item.told.map(id => ledger.places.find(p => p.scene.id === id)!).filter(p => p && p.span.hi <= at + 0.9)
    if (item.by === me && told.some(p => p.span.lo <= at)) add(item.id, { text: item.text, how: 'always', by: me, stance: 'knows', at, ...more })
    else if (item.by && told.some(p => p.span.hi <= at && takesPart(p, me))) add(item.id, { text: item.text, how: 'told', by: item.by, stance: 'knows', at: item.span.hi, ...more })
    else dark.set(item.id, { id: item.id, text: item.text, why: 'others', scene: item.told[0] })
  }

  const felt = ledger.moods.filter(m => m.who === me && m.span.hi <= at).sort((a, b) => a.span.hi - b.span.hi)
  const towards = new Map(felt.filter(m => m.to).map(m => [m.to!, m]))
  return {
    at,
    known: [...known.values()].sort((a, b) => a.at - b.at),
    dark: [...dark.values()].filter(d => !known.has(d.id)),
    ...(felt.some(m => !m.to) && { mood: felt.filter(m => !m.to).pop() }),
    towards: [...towards.values()],
    lived: ledger.places.filter(p => p.span.lo <= at && (p.span.hi <= at || p.span.hi - p.span.lo < 1) && takesPart(p, me) && (!then || p.scene.id === then))
      .sort((a, b) => a.span.lo - b.span.lo),
    dies,
  }
}

function fromKnowing(k: Knowing, item?: Entry): Omit<Known, 'id'> {
  return {
    // Someone who is wrong gets what they believe, and nothing that says it is wrong.
    text: k.wrong || k.stance !== 'knows' || k.part ? k.part || k.text : item?.text ?? k.text,
    how: k.how, ...(k.by && { by: k.by }), stance: k.stance, ...(k.hides && { hides: true }),
    scene: k.scene, quote: k.quote, at: k.span.hi, ...(k.part && { part: k.part }),
  }
}

/** Puts texts in order by how much they have to do with a question, best first. The rest keep their order. */
export function byAsk<T extends { id: string; text: string }>(all: T[], ask: string): T[] {
  const chunks = all.map(a => ({ id: a.id, title: '', body: a.text }) as Chunk)
  const place = new Map(findWords(chunks, ask, all.length).map((f, i) => [f.chunk.id, i]))
  return [...all].sort((a, b) => (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity) || 0)
}

export const sharesWords = (a: string, b: string) => {
  const there = new Set(termsOf(b))
  return new Set(termsOf(a).filter(t => there.has(t))).size
}
