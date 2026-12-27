import { chaptersOf } from './text'
import type { Project } from './types'

/** Every place in the notes that names a chapter by its number, with a name for it that a move doesn't change. */
function* numbersIn(project: Project): Generator<{ key: string; get: number; set: (n: number) => void }> {
  function* of<K extends string>(key: string, it: { [P in K]?: number }, field: K) {
    const n = it[field]
    if (typeof n === 'number' && n > 0) yield { key: `${key}|${field}`, get: n, set: (to: number) => void (it[field] = to as (typeof it)[K]) }
  }
  for (const e of project.entities) {
    for (const l of e.learns ?? []) {
      yield* of(`learn|${e.id}|${l.text}`, l, 'chapter')
      yield* of(`learn|${e.id}|${l.text}`, l, 'until')
    }
    for (const a of e.arc ?? []) yield* of(`arc|${e.id}|${a.stage}|${a.text}`, a, 'chapter')
    for (const t of e.tracks ?? []) for (const p of t.points) yield* of(`track|${e.id}|${t.label}|${p.word}|${p.note}`, p, 'chapter')
    for (const r of e.relationships ?? []) {
      const said = /^(\s*chapter\s+)(\d+)/i.exec(r.since)
      if (said) yield { key: `bond|${e.id}|${r.to}|${r.verb}`, get: Number(said[2]), set: to => void (r.since = r.since.replace(said[0], `${said[1]}${to}`)) }
    }
  }
  for (const p of project.plans ?? []) {
    yield* of(`plan|${p.id}`, p, 'chapter')
    yield* of(`plan|${p.id}`, p, 'reveal')
    for (const k of p.knows ?? []) yield* of(`plan|${p.id}|${k.who}`, k, 'from')
  }
  for (const i of project.intents) yield* of(`intent|${i.id}`, i, 'until')
  for (const e of project.events) yield* of(`event|${e.id}`, e, 'chapter')
  for (const t of project.threads) {
    yield* of(`thread|${t.id}`, t, 'payoff')
    for (const b of t.beats) yield* of(`beat|${t.id}|${b.text}`, b, 'chapter')
  }
  for (const u of project.updates ?? []) if (u.learns) yield* of(`update|${u.id}`, u.learns, 'chapter')
}

/**
 * Notes name chapters by number. When a chapter moves, comes or goes, this keeps every note with the chapter it was
 * about. Notes of a chapter that is put away are remembered on it, so that they come back with it.
 */
export function keepNumbers(project: Project, change: () => void) {
  const before = chaptersOf(project).map(c => c.id)
  change()
  const after = chaptersOf(project)
  const at = new Map(after.map((c, i) => [c.id, i + 1]))
  if (before.length === after.length && before.every((id, i) => after[i].id === id)) return
  const chapters = project.parts.flatMap(p => p.chapters)
  const gone = before.flatMap((id, i) => (at.has(id) ? [] : [{ no: i + 1, chapter: chapters.find(c => c.id === id) }]))
  const come = after.filter(c => !before.includes(c.id))
  const held = new Map(come.flatMap(c => (c.held ?? []).map(key => [key, at.get(c.id)!] as const)))
  come.forEach(c => delete c.held)
  gone.forEach(g => g.chapter && delete g.chapter.held)
  // Chapters still to be written count on from the last one, unless the last one itself came or went.
  const inside = come.filter(c => at.get(c.id)! <= before.length).length - gone.filter(g => g.no < before.length).length
  for (const { key, get, set } of [...numbersIn(project)]) {
    const left = gone.find(g => g.no === get)
    if (left?.chapter) (left.chapter.held ??= []).push(key)
    const to = held.get(key) ?? (get > before.length ? get + inside : at.get(before[get - 1]) ?? Math.min(get, Math.max(1, after.length)))
    if (to !== get) set(to)
  }
}
