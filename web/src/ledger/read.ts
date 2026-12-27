import { fold } from '@/check/quotes'
import { excerptOf, line, objectsIn } from '@/check/conflicts'
import { isSame, namedIn, stampOf } from '@/memory/chunks'
import { chaptersOf, toParagraphs } from '@/utils/text'
import type { Project, Scene } from '@/utils/types'
import { ledgerOf } from './ledger'
import type { Feeling, Here, How, Item, Learnt, Part, Reads, SceneRead, Stance, Told } from './types'

/** Letters sent at once: the scene, and what is known already. Models on the writer's own computer hold far less. */
export const SIZES = { online: { pages: 40_000, known: 12_000 }, own: { pages: 4_000, known: 1_500 } }
export type Size = (typeof SIZES)['online']

const textOf = (scene: Scene) => toParagraphs(scene.html).join('\n').trim()

/** Scenes nobody has read as they are now, in book order. */
export const unreadScenes = (project: Project, reads: Reads) =>
  chaptersOf(project).flatMap(c => c.scenes).filter(s => textOf(s) && !isSame(reads[s.id]?.stamp, s))

export interface Ask {
  text: string
  /** People and records by the short names the AI sees. */
  people: Map<string, string>
  items: Map<string, string>
  scenes: Map<string, string>
}

/** One scene, or its parts when it is longer than an AI holds, each with who might be in it and what is known of them. */
export function asksFor(project: Project, reads: Reads, scene: Scene, size: Size): Ask[] {
  const parts = ['']
  for (const p of toParagraphs(scene.html)) {
    if (parts[parts.length - 1] && parts[parts.length - 1].length + p.length > size.pages) parts.push('')
    parts[parts.length - 1] += `${p}\n`
  }
  const ledger = ledgerOf(project, reads)
  const place = ledger.places.findIndex(p => p.scene.id === scene.id)
  const chapter = chaptersOf(project)[ledger.places[place].chapter - 1]
  const cast = project.entities.filter(e => e.kind === 'character' || e.kind === 'faction')
  const text = textOf(scene)
  const here = new Set(namedIn(cast, text))
  // Whoever is named here first. The rest only by name, since a scene may call them something else.
  const sorted = [...cast].sort((a, b) => Number(here.has(b.id)) - Number(here.has(a.id))).slice(0, 80)
  const people = new Map(sorted.map((e, i) => [`E${i + 1}`, e.id]))
  const labels = new Map([...people].map(([label, id]) => [id, label]))
  const cards = sorted.map((e, i) => `[E${i + 1}] ${e.name}${e.aliases.length ? ` (also ${e.aliases.join(', ')})` : ''}${here.has(e.id) && e.role ? `: ${e.role}` : ''}`)

  let left = size.known
  const room = (l: string) => (left -= l.length + 1) >= 0
  const items = new Map<string, string>()
  const known = ledger.items
    // A record that rests on this scene alone is about to be made again.
    .filter(i => i.told.some(t => t !== scene.id) && i.about.some(a => here.has(a)))
    .slice(-120).flatMap(i => {
      const l = `[K${items.size + 1}] ${i.text}`
      if (!room(l)) return []
      items.set(`K${items.size + 1}`, i.id)
      return [l]
    })
  const scenes = new Map<string, string>()
  const before = ledger.places.slice(0, place).filter(p => reads[p.scene.id]?.summary).slice(-40).flatMap(p => {
    const l = `[S${scenes.size + 1}] Chapter ${p.chapter}: ${reads[p.scene.id].summary.slice(0, 160)}`
    if (!room(l)) return []
    scenes.set(`S${scenes.size + 1}`, p.scene.id)
    return [l]
  })
  const where = [
    `Chapter ${ledger.places[place].chapter}: ${chapter.title}${chapter.past ? ' (set in the past)' : ''}`,
    scene.title && `Scene: ${scene.title}`, scene.place && `Place: ${scene.place}`, scene.when && `Time: ${scene.when}`,
  ].filter(Boolean).join('\n')
  return parts.map((page, i) => ({
    people, items, scenes,
    text: [
      `<people>\n${cards.join('\n')}\n</people>`,
      known.length && `<known>\n${known.join('\n')}\n</known>`,
      before.length && `<earlier>\n${before.join('\n')}\n</earlier>`,
      `<scene>\n${where}${parts.length > 1 ? `\nPart ${i + 1} of ${parts.length}` : ''}\n\n${page.trim()}\n</scene>`,
    ].filter(Boolean).join('\n\n'),
  }))
}

const among = <T extends string>(all: readonly T[], value: unknown, or: T): T => all.find(a => a === value) ?? or
const PARTS: readonly Part[] = ['did', 'saw', 'heard', 'unaware']
const HOWS: readonly How[] = ['lived', 'saw', 'told', 'read', 'worked out', 'always']
const SURE: readonly Stance[] = ['knows', 'believes', 'suspects', 'doubts', 'unaware']
const WHEN: readonly Told[] = ['now', 'earlier', 'past']
const TRUTH: readonly Item['truth'][] = ['true', 'claimed', 'false']
const list = (value: unknown) => (Array.isArray(value) ? value : value ? [value] : [])

export interface Answer {
  read: Omit<SceneRead, 'stamp' | 'at'>
  /** False when it broke off or said nothing that can be read. */
  clear: boolean
  lost: number
}

/** Reads an answer. A line that quotes what isn't on the page is dropped, because nothing would hold it. */
export function readScene(text: string, project: Project, scene: string, ask: Ask): Answer {
  const read: Answer['read'] = { scene, time: 'now', here: [], items: [], learnt: [], feelings: [], summary: '' }
  let clear = false
  let lost = 0
  const who = (value: unknown) => ask.people.get(line(value, 10))
  const whos = (value: unknown) => [...new Set(list(value).flatMap(v => who(v) ?? []))]
  const parts = (value: unknown): Here[] => list(value).flatMap(v => {
    const [label, as] = line(v, 30).split(':')
    const id = who(label)
    return id ? [{ who: id, as: among(PARTS, as, 'did') }] : []
  })
  const quoted = (value: unknown) => {
    const mark = excerptOf(project, scene, line(value))?.mark
    if (!mark) lost++
    return mark
  }
  const names = new Map<string, string>()
  // The same words in the same scene are the same record, however often it is read.
  const idOf = (kind: string, said: string) => `${kind}:${stampOf(`${scene}|${kind}|${fold(said).toLowerCase()}`)}`
  const later: (() => void)[] = []
  for (const o of objectsIn(text)) {
    if (o.done === true) clear = true
    else if (o.scene && typeof o.scene === 'object') {
      const s = o.scene as Record<string, unknown>
      read.time = among(['now', 'past', 'same', 'later'] as const, s.time, 'now')
      const pov = who(s.eyes)
      if (pov) read.pov = pov
      read.here = parts(s.here)
      read.summary = line(s.sum, 400)
    } else if (o.event || o.fact) {
      const said = line(o.event ?? o.fact, 300)
      const quote = quoted(o.q)
      if (!said || !quote) continue
      const kind = o.event ? 'event' : 'fact'
      const by = who(o.by)
      // Said by somebody, but nobody named: then it can't be called true either.
      const truth = among(TRUTH, o.truth, 'true')
      const item: Item = {
        id: idOf(kind, said), kind, text: said, about: whos(o.about), present: kind === 'event' ? parts(o.there) : [],
        time: among(WHEN, o.when, kind === 'event' ? 'now' : 'past'), ends: kind === 'event' ? whos(o.ends) : [], truth,
        ...(by && { by }), self: o.self === true, common: o.all === true, quote, ...(o.guess === true && { unsure: true }),
      }
      if (typeof o.id === 'string') names.set(o.id, item.id)
      if (!read.items.some(i => i.id === item.id)) read.items.push(item)
    } else if (o.learns) later.push(() => {
      const id = who(o.learns)
      const what = line(o.what, 10)
      const item = names.get(what) ?? ask.items.get(what)
      const said = line(o.text, 300)
      const quote = id && said && quoted(o.q)
      if (!id || !quote) return
      const by = who(o.by)
      const since = ask.scenes.get(line(o.since, 10))
      const [part, corrects] = [line(o.part, 300), line(o.instead, 300)]
      const learnt: Learnt = {
        id: idOf('learnt', `${id}|${said}`), who: id, text: said, ...(item && { item }), how: among(HOWS, o.how, 'told'), ...(by && { by }),
        stance: among(SURE, o.sure, 'knows'), ...(o.wrong === true && { wrong: true }), ...(part && { part }), hides: o.hides === true,
        ...(corrects && { corrects }), ...(since && { since }), time: among(WHEN, o.when, 'now'), quote,
      }
      if (!read.learnt.some(l => l.id === learnt.id)) read.learnt.push(learnt)
    })
    else if (o.feels) {
      const id = who(o.feels)
      const said = line(o.text, 200)
      const quote = id && said && quoted(o.q)
      if (!id || !quote) continue
      const to = who(o.to)
      const feeling: Feeling = { id: idOf('feels', `${id}|${to ?? ''}|${said}`), who: id, ...(to && { to }), text: said, because: line(o.why, 200), quote }
      if (!read.feelings.some(f => f.id === feeling.id)) read.feelings.push(feeling)
    }
  }
  // What someone learns may be told before the record it is about.
  later.forEach(add => add())
  return { read, clear, lost }
}

/** The parts of a long scene as one. */
export function joinReads(all: Answer['read'][]): Answer['read'] {
  const [first, ...rest] = all
  return rest.reduce((a, b) => ({
    ...a, ...(!a.pov && b.pov && { pov: b.pov }),
    here: [...a.here, ...b.here.filter(h => !a.here.some(o => o.who === h.who))],
    items: [...a.items, ...b.items.filter(i => !a.items.some(o => o.id === i.id))],
    learnt: [...a.learnt, ...b.learnt.filter(i => !a.learnt.some(o => o.id === i.id))],
    feelings: [...a.feelings, ...b.feelings.filter(i => !a.feelings.some(o => o.id === i.id))],
    summary: `${a.summary} ${b.summary}`.trim(),
  }), first)
}
