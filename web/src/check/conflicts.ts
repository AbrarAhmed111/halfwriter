import { chaptersOf, locate, toParagraphs, uid } from '@/utils/text'
import type { Excerpt, Issue, IssueKind, Project } from '@/utils/types'
import { remember, RUMOUR, type ChunkKind } from '@/memory/chunks'
import { fold } from './quotes'

/** Letters of story sent at once. Models on the writer's own computer hold far less. */
export const SIZES = {
  online: { story: 200_000, known: 60_000, notes: 40_000, facts: 30, settled: 60 },
  own: { story: 4_000, known: 1_500, notes: 1_000, facts: 8, settled: 8 },
}
type Size = (typeof SIZES)['online']

/** Something an earlier part said, kept so that later parts can be held against it. */
export interface Known {
  text: string
  scene: string
  quote: string
}

export interface Turn {
  text: string
  /** Scenes by the short names the AI sees. */
  scenes: Map<string, string>
}

const KINDS: IssueKind[] = ['World rule', 'Character', 'Knowledge', 'Location', 'Timeline', 'Object']

/** The story in reading order, cut between paragraphs into parts an AI can hold. `only` leaves other scenes out. */
export function turnsOf(project: Project, { story }: Pick<Size, 'story'>, only?: Set<string>): Turn[] {
  const turns: Turn[] = []
  let turn: Turn = { text: '', scenes: new Map() }
  let n = 0
  chaptersOf(project).forEach((chapter, c) => {
    const title = `## Chapter ${c + 1}: ${chapter.title}${chapter.past ? ' (set in the past)' : ''}`
    let titled = false
    for (const scene of chapter.scenes) {
      const name = `S${++n}`
      if (only && !only.has(scene.id)) continue
      let open = false
      for (const paragraph of toParagraphs(scene.html)) {
        if (turn.text && turn.text.length + paragraph.length > story) {
          turns.push(turn)
          turn = { text: '', scenes: new Map() }
          titled = open = false
        }
        if (!titled) turn.text += `${title}\n\n`
        if (!open) turn.text += `[${name}]\n`
        titled = open = true
        turn.scenes.set(name, scene.id)
        turn.text += `${paragraph}\n\n`
      }
    }
  })
  return turn.text ? [...turns, turn] : turns
}

const words = (text: string) => new Set(text.toLowerCase().match(/\p{L}{4,}/gu) ?? [])

/** What other parts said, as far as there is room. `mark` adds a word to a line, and `first` lets some go first. */
export function knownLines<T extends Known>(
  project: Project, turn: Turn, known: T[], room: number, mark = (_: T) => '', first = (_: T) => false,
) {
  const here = words(turn.text)
  const lines = known.map((k, i) => ({
    line: `K${i + 1}. Chapter ${locate(project, k.scene)?.chapterNo ?? '?'}: ${mark(k)}${k.text} ("${k.quote}")`,
    // What shares the most words with this part comes first when there isn't room for all.
    near: [...words(k.text)].filter(w => here.has(w)).length + (first(k) ? 1_000 : 0),
  }))
  let left = room
  const kept = new Set([...lines].sort((a, b) => b.near - a.near).filter(l => (left -= l.line.length) >= 0))
  return lines.filter(l => kept.has(l)).map(l => l.line)
}

/** Something the author settled in their notes. */
export interface Noted {
  /** The record it is in. */
  id: string
  name: string
  text: string
  /** It holds on every page, whatever that is about. */
  always: boolean
}

const NOTED: ChunkKind[] = ['rule', 'person', 'place', 'thing', 'group', 'bond', 'fact', 'event', 'secret', 'plan', 'decision']
/** Every note that is the author's word. Ideas, rumours, and what was only read from the pages are not. */
const settledNotes = (project: Project, kinds = NOTED): Noted[] =>
  remember(project).chunks.flatMap(c => {
    if (!kinds.includes(c.kind) || c.status !== 'canon' || c.body.startsWith(RUMOUR)) return []
    const when = c.kind === 'plan' || c.kind === 'secret' || c.kind === 'event' ? [c.chapter && `in chapter ${c.chapter}`, c.kind === 'secret' && 'a secret'].filter(Boolean).join(', ') : ''
    return [{ always: c.kind === 'rule', id: c.source, name: c.title, text: `${c.body.replace(/\s*\n\s*/g, ' ')}${when ? ` (${when})` : ''}` }]
  })

/** The notes that go with a part, by the short names the AI sees. What shares the most words with it comes first. */
export function notesFor(project: Project, turn: Turn, { notes }: Pick<Size, 'notes'>, kinds?: ChunkKind[]): Map<string, Noted> {
  const here = words(turn.text)
  const near = settledNotes(project, kinds).map(note => ({ note, n: [...words(`${note.name} ${note.text}`)].filter(w => here.has(w)).length }))
  let left = notes
  const kept = near.filter(x => x.n || x.note.always).sort((a, b) => b.n - a.n).filter(x => (left -= x.note.text.length) >= 0)
  return new Map(kept.map((x, i) => [`N${i + 1}`, x.note]))
}
export const noteLines = (notes: Map<string, Noted>, label = true) =>
  [...notes].map(([n, { name, text }]) => `${label ? `${n}. ` : '- '}${name && !text.startsWith(name) ? `${name}: ` : ''}${text}`)

/** What the author leaves open on purpose. Nothing about it is a mistake. */
export const unclearIn = (project: Project) =>
  project.threads.filter(t => t.unclear).slice(-20).map(t => `- ${[t.name, t.question].filter(Boolean).join(': ')} (left unclear on purpose)`)

/** What one request says. `last` means nothing follows, so there is nothing to keep for later. */
export function contextOf(project: Project, turn: Turn, known: Known[], last: boolean, size: Size, notes = notesFor(project, turn, size)) {
  const nameOf = new Map([...turn.scenes].map(([name, id]) => [id, name]))
  const lines = knownLines(project, turn, known, size.known)
  const settled = project.issues
    .filter(i => i.status !== 'fixed' && [i.earlier, i.now].some(x => nameOf.has(x.scene)))
    .slice(-size.settled)
    .map(i => `- "${i.earlier.mark}" and "${i.now.mark}"`)
  const meant = unclearIn(project)
  return [
    meant.length && `<meant>\n${meant.join('\n')}\n</meant>`,
    notes.size && `<notes>\n${noteLines(notes).join('\n')}\n</notes>`,
    lines.length && `<known>\n${lines.join('\n')}\n</known>`,
    settled.length && `<settled>\n${settled.join('\n')}\n</settled>`,
    `<story>\n${turn.text.trim()}\n</story>`,
    last ? 'This is the last part.' : `More of the story follows. Add up to ${size.facts} facts for it.`,
  ].filter(Boolean).join('\n\n')
}

const BEFORE = 160

/** Finds quoted words in a scene, and takes them as they are written there. */
export function excerptOf(project: Project, scene: string, quote: string): Excerpt | null {
  const at = locate(project, scene)
  const wanted = fold(quote).trim()
  if (!at || wanted.length < 3) return null
  for (const paragraph of toParagraphs(at.scene.html)) {
    const from = fold(paragraph).indexOf(wanted)
    if (from < 0) continue
    const to = from + wanted.length
    const before = paragraph.slice(0, from)
    const after = paragraph.slice(to)
    return {
      scene,
      before: before.length > BEFORE ? `…${before.slice(-BEFORE).replace(/^\S*\s/, '')}` : before,
      mark: paragraph.slice(from, to),
      after: after.length > BEFORE ? `${after.slice(0, BEFORE).replace(/\s\S*$/, '')}…` : after,
    }
  }
  return null
}

export const line = (value: unknown, max = 600) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** The objects an answer holds, one to a line. Lines that aren't one are passed over. */
export const objectsIn = (text: string) =>
  text.split('\n').flatMap((l): Record<string, unknown>[] => {
    try {
      return [JSON.parse(l.slice(l.indexOf('{'), l.lastIndexOf('}') + 1))]
    } catch {
      return []
    }
  })

export interface Answer {
  issues: Issue[]
  known: Known[]
  /** Conflicts whose words aren't in the story as quoted, so they can't be shown. */
  lost: number
  /** False when the AI said nothing that can be read. That is not the same as finding nothing. */
  clear: boolean
}

/** Reads whole lines of an answer. */
export function readAnswer(text: string, project: Project, turn: Turn, known: Known[], notes = new Map<string, Noted>()): Answer {
  const answer: Answer = { issues: [], known: [], lost: 0, clear: false }
  const passage = (side: unknown) => {
    const { s, q } = (side ?? {}) as Record<string, unknown>
    const from = typeof s === 'string' && /^K\d+$/.test(s) ? known[Number(s.slice(1)) - 1] : undefined
    const scene = from?.scene ?? turn.scenes.get(line(s))
    if (!scene) return null
    return excerptOf(project, scene, line(q)) ?? (from ? excerptOf(project, scene, from.quote) : null)
  }
  /** The words of a note, shown the way a passage is. */
  const noted = (side: unknown) => {
    const { s, q } = (side ?? {}) as Record<string, unknown>
    const note = notes.get(line(s))
    const wanted = fold(line(q)).trim()
    const from = note && wanted.length > 2 ? fold(note.text).indexOf(wanted) : -1
    if (!note || from < 0) return null
    const to = from + wanted.length
    return {
      note: { id: note.id, name: note.name },
      excerpt: { scene: '', before: note.text.slice(0, from).slice(-BEFORE), mark: note.text.slice(from, to), after: note.text.slice(to, to + BEFORE) },
    }
  }
  for (const found of objectsIn(text)) {
    if (found.none === true) answer.clear = true
    else if (found.fact) {
      const scene = turn.scenes.get(line(found.s))
      const excerpt = scene && excerptOf(project, scene, line(found.q))
      answer.clear = true
      if (excerpt) answer.known.push({ text: line(found.fact, 300), scene: excerpt.scene, quote: excerpt.mark })
    } else if (found.title && found.a && found.b) {
      answer.clear = true
      const note = noted(found.a)
      const [earlier, now] = [note?.excerpt ?? passage(found.a), passage(found.b)]
      const [title, why, canon, fix] = [line(found.title, 120), line(found.why), line(found.canon), line(found.fix)]
      const same = earlier && now && earlier.scene === now.scene && earlier.mark === now.mark
      if (!earlier || !now || same || !title || !canon || !fix || fix === now.mark) answer.lost++
      else
        answer.issues.push({
          id: uid('issue'),
          kind: KINDS.find(k => k === found.kind) ?? 'Character',
          title, why, earlier, now, ...(note && { note: note.note }), canon, fix, status: 'open',
        })
    }
  }
  return answer
}

/** Whether two passages share the same words of the same scene. */
export const touch = (a: Excerpt, b: Excerpt) =>
  a.scene === b.scene && (a.mark.includes(b.mark) || b.mark.includes(a.mark))

/** Whether two conflicts are about the same two passages, whichever comes first. */
export const sameIssue = (a: Issue, b: Issue) =>
  (touch(a.earlier, b.earlier) && touch(a.now, b.now)) || (touch(a.earlier, b.now) && touch(a.now, b.earlier))

/** Whether both sides of a conflict are still as they were: on the page, or in the author's notes. */
export const stands = (project: Project, { earlier, now, note }: Pick<Issue, 'earlier' | 'now' | 'note'>) => {
  const onPage = (x: Excerpt) => {
    const at = locate(project, x.scene)
    return at !== null && toParagraphs(at.scene.html).some(p => p.includes(x.mark))
  }
  return onPage(now) && (note ? settledNotes(project).some(n => n.id === note.id && n.text.includes(earlier.mark)) : onPage(earlier))
}
