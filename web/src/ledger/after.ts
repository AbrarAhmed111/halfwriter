import { termsOf } from '@/memory/search'
import { chaptersOf } from '@/utils/text'
import type { Project } from '@/utils/types'
import { toldIn } from './brief'
import { ledgerOf } from './ledger'
import type { Reads } from './types'

/** Something later that rests on a scene, so a change there may break it. */
export interface Rests {
  id: string
  scene: string
  chapter: number
  /** What it rests on, as this scene tells it. */
  on: string
  /** How. */
  text: string
  quote?: string
}

/**
 * What later pages and notes rest on a scene: who learns of it, what it is told again in, and what happens because of
 * it. Counted from the record of the pages, so it costs nothing, and it only knows what was read.
 */
export function restsOn(project: Project, reads: Reads, scene: string): Rests[] {
  const ledger = ledgerOf(project, reads)
  const here = ledger.places.findIndex(p => p.scene.id === scene)
  if (here < 0) return []
  const order = new Map(ledger.places.map((p, i) => [p.scene.id, i]))
  const isLater = (id: string) => (order.get(id) ?? -1) > here
  const chapterAt = (id: string) => ledger.places[order.get(id)!].chapter
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name ?? 'Someone'
  const out: Rests[] = []
  for (const item of ledger.items.filter(i => i.told[0] === scene)) {
    item.told.filter(isLater).forEach(s => out.push({ id: `${item.id}|${s}`, scene: s, chapter: chapterAt(s), on: item.text, text: 'It comes up again' }))
    ledger.knowings.filter(k => k.item === item.id && isLater(k.scene)).forEach(k =>
      out.push({ id: `${item.id}|${k.id}`, scene: k.scene, chapter: chapterAt(k.scene), on: item.text, text: `${nameOf(k.who)} ${k.stance === 'knows' ? 'learns of it' : 'hears of it'}`, quote: k.quote }))
  }
  // What the author noted as the cause of something else.
  const no = ledger.places[here].chapter
  const words = new Set(termsOf(ledger.places[here].scene.title + ' ' + ledger.items.filter(i => toldIn(ledger, i) === no).map(i => i.text).join(' ')))
  for (const cause of project.events.filter(e => e.chapter === no && termsOf(e.title).some(t => words.has(t))))
    for (const e of project.events.filter(e => e.because === cause.id && e.chapter >= no)) {
      const at = chaptersOf(project)[e.chapter - 1]?.scenes[0]?.id
      if (at && at !== scene) out.push({ id: `event|${e.id}`, scene: at, chapter: e.chapter, on: cause.title, text: `“${e.title}” happens because of it` })
    }
  const seen = new Set<string>()
  return out.filter(r => !seen.has(r.scene + r.on) && seen.add(r.scene + r.on)).sort((a, b) => a.chapter - b.chapter)
}
