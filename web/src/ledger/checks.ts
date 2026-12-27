import { chaptersOf } from '@/utils/text'
import type { Project } from '@/utils/types'
import { chapterOf, knowersOf, toldIn } from './brief'
import { ledgerOf, type Entry } from './ledger'
import { endOf } from './mind'
import { PAST } from './time'
import type { Reads } from './types'

/** Something in the record that can't be, or that waits for an answer. Counted, not judged by an AI. */
export interface Gap {
  id: string
  kind: 'after death' | 'not told how' | 'two places' | 'order' | 'never learns better' | 'away'
  title: string
  why: string
  scene: string
  quote?: string
  /** Rests on something an AI only worked out. */
  unsure?: boolean
}
/** Something that some know and others don't. */
export interface Secret {
  item: Entry
  /** 0 is before the story. */
  since?: number
  readers: number
  knowers: { who: string; since?: number; hides: boolean }[]
}

/** Chapters somebody important can be missing before it is worth a word. */
const AWAY = 6

export function gapsIn(project: Project, reads: Reads): Gap[] {
  const ledger = ledgerOf(project, reads)
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name ?? 'Someone'
  const gaps: Gap[] = []
  const placeOf = (scene: string) => ledger.places.find(p => p.scene.id === scene)!

  for (const [who, death] of ledger.deaths) {
    const end = endOf(ledger, who)!
    for (const p of ledger.places)
      if (p.read && p.span !== PAST && p.span.lo > end.hi && p.here.some(h => h.who === who && h.as === 'did'))
        gaps.push({
          id: `after|${who}|${p.scene.id}`, kind: 'after death', scene: p.scene.id, unsure: death.unsure,
          title: `${nameOf(who)} takes part in chapter ${p.chapter}, after dying`,
          why: `“${death.text}” is told in chapter ${toldIn(ledger, death)}. If this scene is a memory, or the death isn’t real, say when the scene takes place.`,
        })
  }

  for (const k of ledger.knowings) {
    const item = k.item && ledger.byId.get(k.item)
    if (!item || !k.by || k.by === k.who || k.how !== 'told' || item.common) continue
    const source = knowersOf(ledger, item).find(s => s.who === k.by)
    // Making something up needs no source, so what is only claimed says nothing.
    if (item.truth !== 'true' || (item.by === k.by) || (source && source.since.lo <= k.span.hi)) continue
    const place = placeOf(k.scene)
    gaps.push({
      id: `source|${k.by}|${item.id}`, kind: 'not told how', scene: k.scene, quote: k.quote, unsure: item.unsure,
      title: `${nameOf(k.by)} tells ${nameOf(k.who)} something in chapter ${place.chapter} that ${nameOf(k.by)} has no way of knowing`,
      why: source ? `${nameOf(k.by)} only learns it later: “${item.text}”` : `Nothing on the pages says how ${nameOf(k.by)} knows it: “${item.text}”`,
    })
  }

  const same = ledger.places.filter(p => p.read && p.span !== PAST)
  same.forEach((p, i) => {
    const before = same[i - 1]
    if (!before || before.span.lo !== p.span.lo) return
    for (const h of p.here)
      if (h.as === 'did' && before.here.some(o => o.who === h.who && o.as === 'did'))
        gaps.push({
          id: `twice|${h.who}|${p.scene.id}`, kind: 'two places', scene: p.scene.id,
          title: `${nameOf(h.who)} is in two scenes that happen at the same time`, why: `“${before.scene.title}” and “${p.scene.title}”.`,
        })
  })

  for (const scene of ledger.clock.odd) gaps.push({ id: `odd|${scene}`, kind: 'order', scene, title: `“${placeOf(scene).scene.title}” can’t be put in order`, why: 'It is set by a scene that is set by this one. Until you change that, it stands where the book has it.' })

  for (const k of ledger.knowings)
    if (k.wrong && k.until === undefined && !ledger.deaths.has(k.who))
      gaps.push({ id: `wrong|${k.id}`, kind: 'never learns better', scene: k.scene, quote: k.quote, title: `${nameOf(k.who)} never learns better`, why: `Still believes this at the end: “${k.text}”` })

  const written = chaptersOf(project).length
  for (const e of project.entities) {
    if (e.kind !== 'character') continue
    const on = [...new Set(ledger.places.filter(p => p.read && p.here.some(h => h.who === e.id)).map(p => p.chapter))]
    if (on.length < 3) continue
    const until = [...on, ...(ledger.deaths.has(e.id) ? [] : [written + 1])]
    until.slice(1).forEach((no, i) => {
      if (no - until[i] - 1 < AWAY) return
      const last = [...ledger.places].reverse().find(p => p.chapter === until[i] && p.here.some(h => h.who === e.id))!
      gaps.push({
        id: `away|${e.id}|${last.scene.id}`, kind: 'away', scene: last.scene.id, title: `${e.name} is gone for ${no - until[i] - 1} chapters`,
        why: no > written ? `Last on the page in chapter ${until[i]}, and not seen again.` : `Between chapter ${until[i]} and chapter ${no}.`,
      })
    })
  }
  const settled = new Set((project.rulings ?? []).map(r => r.item))
  const seen = new Set<string>()
  return gaps.filter(g => !settled.has(g.id) && !seen.has(g.id) && seen.add(g.id))
}

/** What some people know and others don't, or that readers learn at another time than the people do. Latest told last. */
export function secretsIn(project: Project, reads: Reads): Secret[] {
  const ledger = ledgerOf(project, reads)
  return ledger.items.flatMap((item): Secret[] => {
    if (item.common || item.truth !== 'true') return []
    const all = knowersOf(ledger, item)
    const readers = toldIn(ledger, item)
    const guarded = all.some(k => k.hides)
    const ahead = item.kind === 'fact' && ledger.knowings.some(k => k.item === item.id)
    if (!guarded && !ahead) return []
    return [{ item, since: chapterOf(ledger, item.span), readers, knowers: all.map(k => ({ who: k.who, since: chapterOf(ledger, k.since), hides: k.hides })) }]
  }).sort((a, b) => a.readers - b.readers)
}
