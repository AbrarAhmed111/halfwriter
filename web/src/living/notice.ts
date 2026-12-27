import { excerptOf } from '@/check/conflicts'
import { isSame, profile, wordsStamp } from '@/memory/chunks'
import { plan } from '@/memory/edits'
import { chaptersOf, scenesOf, toParagraphs, uid } from '@/utils/text'
import type { Entity, NoteUpdate, Project } from '@/utils/types'
import { castOf } from './known'

/** Letters sent at once: pages, and the notes about who is on them. */
export const SIZES = { online: { pages: 40_000, notes: 40_000 }, own: { pages: 3_000, notes: 2_500 } }
type Size = (typeof SIZES)['online']

const textOf = (html: string) => toParagraphs(html).join('\n')

/** Scenes whose words changed since the notes were last held against them. */
export const freshScenes = (project: Project) =>
  scenesOf(project).filter(s => textOf(s.html).trim() && !isSame(project.noticed?.[s.id], s))

export interface Batch {
  text: string
  /** Scenes and entries by the short names the AI sees. */
  scenes: Map<string, string>
  entries: Map<string, string>
  /** What each scene looked like, to note once it has been read. */
  stamps: Record<string, string>
}

/** The changed scenes in reading order, a few at a time, each with the notes about who and what is in it. */
export function batchesOf(project: Project, size: Size): Batch[] {
  const fresh = new Set(freshScenes(project).map(s => s.id))
  const chapterOf = new Map(chaptersOf(project).flatMap((c, i) => c.scenes.map(s => [s.id, i + 1] as const)))
  // One that is longer than an AI holds goes in pieces.
  const pieces = scenesOf(project).filter(s => fresh.has(s.id)).flatMap(scene => {
    const parts: string[] = ['']
    for (const p of toParagraphs(scene.html)) {
      if (parts[parts.length - 1] && parts[parts.length - 1].length + p.length > size.pages) parts.push('')
      parts[parts.length - 1] += `${p}\n`
    }
    return parts.map((text, i) => ({ scene, text, last: i === parts.length - 1 }))
  })
  const groups: (typeof pieces)[] = []
  let length = Infinity
  for (const piece of pieces) {
    if (length + piece.text.length > size.pages) {
      groups.push([])
      length = 0
    }
    groups[groups.length - 1].push(piece)
    length += piece.text.length
  }
  return groups.map(group => {
    const scenes = new Map<string, string>()
    const entries = new Map<string, string>()
    const pages = group.map(({ scene, text }, i) => {
      scenes.set(`S${i + 1}`, scene.id)
      return `[S${i + 1}] Chapter ${chapterOf.get(scene.id)}\n${text}`
    })
    let left = size.notes
    const cast = castOf(project, group.map(g => g.text).join('\n'))
    const notes = cast.flatMap(e => {
      const bonds = (e.relationships ?? []).map(r => `${e.name} ${r.verb} ${project.entities.find(o => o.id === r.to)?.name ?? ''}`)
      const said = [`${e.name}${e.aliases.length ? ` (also ${e.aliases.join(', ')})` : ''}`, profile(e), ...bonds].filter(Boolean).join('\n')
      if ((left -= said.length) < 0) return []
      const name = `E${entries.size + 1}`
      entries.set(name, e.id)
      return [`[${name}] ${said}`]
    })
    return {
      text: `<notes>\n${notes.join('\n\n')}\n</notes>\n\n<pages>\n${pages.join('\n\n')}\n</pages>`,
      scenes, entries,
      stamps: Object.fromEntries(group.filter(g => g.last).map(g => [g.scene.id, wordsStamp(g.scene)])),
    }
  })
}

const line = (value: unknown, max = 600) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** The same change to the same entry, however often it is found. */
const keyOf = (u: Pick<NoteUpdate, 'who' | 'ask' | 'learns'>) => JSON.stringify([u.who, u.ask ?? null, u.learns ?? null]).toLowerCase()

/** What an answer suggests. A line whose quote isn't on the page, or that would change nothing, is dropped. */
export function readUpdates(text: string, project: Project, batch: Batch): { updates: NoteUpdate[]; clear: boolean; lost: number } {
  const updates: NoteUpdate[] = []
  const known = new Set([...(project.updates ?? []).map(keyOf), ...(project.unwanted ?? [])])
  let clear = false
  let lost = 0
  for (const l of text.split('\n')) {
    let said: Record<string, unknown>
    try {
      said = JSON.parse(l.slice(l.indexOf('{'), l.lastIndexOf('}') + 1))
    } catch {
      continue
    }
    if (said.done === true) {
      clear = true
      continue
    }
    if (typeof said.do !== 'string') continue
    const scene = batch.scenes.get(line(said.s))
    const excerpt = scene ? excerptOf(project, scene, line(said.q)) : null
    const who = batch.entries.get(line(said.who)) ?? line(said.who, 80)
    if (!excerpt || !who) {
      lost++
      continue
    }
    const base = { id: uid('update'), who, why: line(said.why, 300), excerpt }
    let update: NoteUpdate | undefined
    if (said.do === 'learn') {
      const chapter = chaptersOf(project).findIndex(c => c.scenes.some(s => s.id === scene)) + 1
      const text = line(said.text, 300)
      const person = project.entities.find(e => e.id === who)
      if (text && person && ![...(person.knows ?? []), ...(person.learns ?? []).map(x => x.text)].includes(text)) update = { ...base, learns: { text, chapter } }
    } else if (['change', 'add', 'bond'].includes(said.do)) {
      const { do: what, kind, set, add, drop, text } = said
      const to = batch.entries.get(line(said.to)) ?? said.to
      const ask = Object.fromEntries(Object.entries({
        do: what, ...(what === 'add' ? { kind, name: line(said.name ?? said.who, 80) } : { who }), set, add, drop,
        ...(what === 'bond' && { to, text }),
      }).filter(([, v]) => v !== undefined))
      if (plan(project, [ask], true).puts.length) update = { ...base, ask }
    }
    if (!update) {
      lost++
      continue
    }
    if (known.has(keyOf(update))) continue
    known.add(keyOf(update))
    updates.push(update)
  }
  return { updates, clear, lost }
}

/** The key by which a suggestion the author turned down is not made again. */
export const refusalOf = keyOf

const FIELDS: [keyof Entity, string][] = [
  ['name', 'Name'], ['role', 'Role'], ['summary', 'About'], ['past', 'Before the story'], ['wants', 'Wants'], ['speech', 'How they talk'],
  ['traits', 'Traits'], ['aliases', 'Other names'], ['knows', 'Knows'], ['unaware', 'Doesn’t know'],
]
const words = (value: unknown) => (Array.isArray(value) ? value.join(', ') : typeof value === 'string' ? value : '')

/** What a suggestion would change, field by field, worked out from the notes as they are now. Empty when it no longer applies. */
export function changesOf(project: Project, update: NoteUpdate): { label: string; was: string; now: string }[] {
  if (update.learns) return project.entities.some(e => e.id === update.who)
    ? [{ label: `Finds out in chapter ${update.learns.chapter}`, was: '', now: update.learns.text }] : []
  if (!update.ask) return []
  const { puts, done } = plan(project, [update.ask], true)
  if (update.ask.do === 'bond') return done[0]?.failed ? [] : [{ label: 'Relationship', was: '', now: done[0].text }]
  return puts.filter(p => p.list === 'entities').flatMap(p => {
    const [was, now] = [p.was as Entity | undefined, p.now as Entity | undefined]
    if (!now) return []
    return FIELDS.flatMap(([field, label]) => {
      const [a, b] = [words(was?.[field]), words(now[field])]
      return a === b || (!was && field === 'name') ? [] : [{ label, was: a, now: b }]
    })
  })
}
