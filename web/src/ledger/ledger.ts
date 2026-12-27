import { spotOf } from '@/check/quotes'
import { namedIn, stampOf } from '@/memory/chunks'
import { termsOf } from '@/memory/search'
import { chaptersOf, toParagraphs } from '@/utils/text'
import type { Project, Ruling, Scene } from '@/utils/types'
import { speechIn } from '@/review/scan'
import { clockOf, LATER, PAST, type Clock, type Span } from './time'
import type { Feeling, Here, Item, Learnt, Reads, Told } from './types'

/** A record with where it stands in story time and where the book tells it. */
export interface Entry extends Item {
  span: Span
  /** Scenes that tell it, in book order. The first is where readers learn it. */
  told: string[]
  confirmed?: boolean
}
export interface Knowing extends Learnt {
  span: Span
  scene: string
  /** From here on they no longer believe it. */
  until?: number
}
export interface Mood extends Feeling {
  span: Span
  scene: string
}
export interface Place {
  scene: Scene
  chapter: number
  span: Span
  pov?: string
  here: Here[]
  /** An AI has read it as it is now. */
  read: boolean
}
export interface Ledger {
  clock: Clock
  items: Entry[]
  byId: Map<string, Entry>
  knowings: Knowing[]
  moods: Mood[]
  places: Place[]
  /** When each one's life ends, as far as the pages tell. */
  deaths: Map<string, Entry>
}

const NONE: Reads = {}

/** Who a scene shows, when nobody has read it closely: everyone the telling names. Being talked about isn't being there. */
function shown(project: Project, scene: Scene): Here[] {
  const told = toParagraphs(scene.html).map(text => {
    let out = ''
    let at = 0
    for (const [from, to] of speechIn(text)) {
      out += `${text.slice(at, from)} `
      at = to
    }
    return out + text.slice(at)
  }).join('\n')
  return namedIn(project.entities.filter(e => e.kind === 'character'), told).map(who => ({ who, as: 'did' }))
}
const seen = new WeakMap<Scene, { entities: Project['entities']; here: Here[] }>()
function shownIn(project: Project, scene: Scene) {
  const kept = seen.get(scene)
  if (kept?.entities === project.entities) return kept.here
  const here = shown(project, scene)
  seen.set(scene, { entities: project.entities, here })
  return here
}

const alike = (a: Set<string>, b: Set<string>) => {
  const [small, large] = a.size < b.size ? [a, b] : [b, a]
  let n = 0
  small.forEach(t => large.has(t) && n++)
  return small.size > 1 && n / small.size >= 0.8 && n / large.size >= 0.6
}

/** The place of what a scene tells, in story time. `spot` is how far into the scene it is told, from 0 to 1. */
function spanOf(time: Told, scene: Span, spot: number): Span {
  if (time === 'past' || scene === PAST) return PAST
  if (scene === LATER) return LATER
  // Anywhere up to this scene. What came earlier can't be dated any closer.
  if (time === 'earlier') return { lo: PAST.lo, hi: scene.lo - 0.001 }
  const at = scene.lo + 0.001 + 0.85 * spot
  return { lo: at, hi: at }
}

const kept = new WeakMap<Reads, WeakMap<Project, Ledger>>()

/** Everything the story's record holds, in the order it happens. Worked out from the scenes that were read and the author's word. */
export function ledgerOf(project: Project, reads: Reads = NONE): Ledger {
  let mine = kept.get(reads)
  if (!mine) kept.set(reads, (mine = new WeakMap()))
  const done = mine.get(project)
  if (done) return done

  const clock = clockOf(project, reads)
  const items: Entry[] = []
  const byId = new Map<string, Entry>()
  const knowings: Knowing[] = []
  const moods: Mood[] = []
  const places: Place[] = []
  const words = new Map<Entry, Set<string>>()
  const buckets = new Map<string, Entry[]>()
  const live = new Set(project.entities.map(e => e.id))
  const people = (ids: string[]) => ids.filter(id => live.has(id))

  chaptersOf(project).forEach((chapter, c) => chapter.scenes.forEach(scene => {
    const span = clock.scenes.get(scene.id)!
    const read = reads[scene.id]
    const fresh = Boolean(read && read.stamp === stampOf(scene.html))
    places.push({
      scene, chapter: c + 1, span, read: fresh,
      ...(read?.pov && live.has(read.pov) && { pov: read.pov }),
      here: fresh ? read.here.filter(h => live.has(h.who)) : shownIn(project, scene),
    })
    if (!read) return
    // After an edit, only what still stands on the page counts.
    const spots = spotOf(scene.html)
    const same = new Map<string, string>()
    read.items.forEach(item => {
      const spot = spots(item.quote)
      if (spot === null) return
      const entry: Entry = {
        ...item, about: people(item.about), ends: people(item.ends), present: item.present.filter(h => live.has(h.who)),
        span: spanOf(item.time, span, spot), told: [scene.id],
      }
      const terms = new Set(termsOf(item.text))
      const key = `${item.kind}|${item.truth}|${item.by ?? ''}`
      const near = entry.about.length ? entry.about.flatMap(a => buckets.get(`${key}|${a}`) ?? []) : buckets.get(`${key}|`) ?? []
      const twin = near.find(o => alike(words.get(o)!, terms))
      if (twin) {
        // Told again. A later telling can say more about when it was, never move it to when it was told.
        same.set(item.id, twin.id)
        twin.told.push(scene.id)
        if (twin.kind === 'fact') twin.span = { lo: Math.min(twin.span.lo, entry.span.lo), hi: Math.min(twin.span.hi, entry.span.hi) }
        else twin.span = { lo: Math.max(twin.span.lo, Math.min(entry.span.lo, twin.span.hi)), hi: Math.min(twin.span.hi, Math.max(entry.span.hi, twin.span.lo)) }
        twin.self ||= entry.self
        twin.common ||= entry.common
        twin.present = [...twin.present, ...entry.present.filter(h => !twin.present.some(o => o.who === h.who))]
        twin.ends = [...new Set([...twin.ends, ...entry.ends])]
        if (!entry.unsure) delete twin.unsure
        return
      }
      items.push(entry)
      byId.set(entry.id, entry)
      words.set(entry, terms)
      for (const a of entry.about.length ? entry.about : ['']) buckets.set(`${key}|${a}`, [...(buckets.get(`${key}|${a}`) ?? []), entry])
    })
    read.learnt.forEach(l => {
      const spot = spots(l.quote)
      if (!live.has(l.who) || spot === null) return
      const from = l.since ? clock.scenes.get(l.since) : undefined
      const at = from ? { lo: from.hi, hi: from.hi } : spanOf(l.time, span, spot)
      const { by, ...rest } = l
      knowings.push({
        ...rest, ...(by && live.has(by) && { by }), ...(l.item && { item: same.get(l.item) ?? l.item }), span: at, scene: scene.id,
      })
    })
    read.feelings.forEach(f => {
      const spot = spots(f.quote)
      if (live.has(f.who) && (!f.to || live.has(f.to)) && spot !== null) moods.push({ ...f, span: spanOf('now', span, spot), scene: scene.id })
    })
  }))

  settle(items, byId, project.rulings ?? [])
  // A belief ends where they learn better.
  for (const better of knowings) {
    if (!better.corrects) continue
    const terms = new Set(termsOf(better.corrects))
    const wrong = knowings.filter(k => k !== better && k.who === better.who && k.stance !== 'knows' && k.span.hi <= better.span.lo)
      .map(k => ({ k, n: termsOf(k.text).filter(t => terms.has(t)).length })).sort((a, b) => b.n - a.n)[0]
    if (wrong?.n) wrong.k.until = better.span.lo
  }
  const deaths = new Map<string, Entry>()
  for (const item of items) {
    if (item.truth !== 'true') continue
    for (const who of item.ends) if (item.span.hi < (deaths.get(who)?.span.hi ?? Infinity)) deaths.set(who, item)
  }
  const ledger: Ledger = { clock, items, byId, knowings, moods, places, deaths }
  mine.set(project, ledger)
  return ledger
}

/** What the author said about single records. They keep their words, so a rewrite of the scene doesn't lose them. */
function settle(items: Entry[], byId: Map<string, Entry>, rulings: Ruling[]) {
  for (const r of rulings) {
    if (r.who) continue
    const item = findItem(items, byId, r)
    if (!item) continue
    if (r.says === 'right') {
      item.confirmed = true
      delete item.unsure
    } else if (r.says === 'wrong') {
      byId.delete(item.id)
      items.splice(items.indexOf(item), 1)
    }
  }
}

export function findItem(items: Entry[], byId: Map<string, Entry>, { item, text }: Pick<Ruling, 'item' | 'text'>) {
  const known = byId.get(item)
  if (known) return known
  const terms = new Set(termsOf(text))
  return items.find(i => alike(new Set(termsOf(i.text)), terms))
}
