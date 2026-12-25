import { findPassages } from '@/utils/cowriter'
import type { Fact, Project, Scene } from '@/utils/types'
import { chaptersOf, countWords, locate, toParagraphs, toPlain } from '@/utils/text'

export interface Piece {
  id: string
  name: string
  detail: string
  /** Exactly what is sent. */
  text: string
  group: 'Your rules' | 'Story so far' | 'People and places' | 'This page'
}

/** The writer can turn this off too, but it depends on the question, so it has no text yet. */
const PASSAGES = 'passages'
/** Below this many words, a question gets the whole story to work from. */
const WHOLE = 8_000

const words = (text: string) => text.split(/(?<=\s)(?=\S)/)
const lastWords = (text: string, n: number) => (n > 0 ? words(text).slice(-n).join('') : '')
const firstWords = (text: string, n: number) => words(text).slice(0, n).join('')
const list = (items: (string | false | undefined)[]) =>
  items
    .filter(Boolean)
    .map(item => `- ${item}`)
    .join('\n')

/** Scenes carry their id, so an answer can say where it found something. */
const labelled = (project: Project, scene: Scene, text: string) =>
  `[${scene.id}] Chapter ${locate(project, scene.id)?.chapterNo}, “${scene.title}”\n${text}`

const known = (facts: Fact[]) =>
  facts.filter(f => f.status === 'canon').map(f => `${f.text} [${f.scene}]`)

/** What the co-writer is sent for this scene, largest groups last. */
export function contextFor(
  project: Project,
  sceneId: string,
  reach: number,
  /** The scene up to where the writing goes, when that isn’t all of it. */
  page?: string,
): Piece[] {
  const at = locate(project, sceneId)
  if (!at) return []
  const { scene, chapterNo, sceneNo, chapter } = at
  const chapters = chaptersOf(project)
  const plain = page ?? toPlain(scene.html)
  const pieces: Piece[] = []
  const add = (piece: Piece) => piece.text.trim() && pieces.push(piece)

  const { style } = project
  add({
    id: 'style',
    group: 'Your rules',
    name: 'Your writing style',
    detail: [style.pov, `${style.tense.toLowerCase()} tense`, ...style.tone.map(t => t.toLowerCase())].join(', '),
    text: list([
      `Point of view: ${style.pov}`,
      `Tense: ${style.tense}`,
      style.tone.length > 0 && `Tone: ${style.tone.join(', ')}`,
      style.dialogue && `Dialogue: ${style.dialogue}`,
      style.description && `Description: ${style.description}`,
      style.exposition && `Exposition: ${style.exposition}`,
      style.sentence > 0 && `Average sentence: ${style.sentence} words`,
      style.sample && `Sounds like this: ${style.sample}`,
    ]),
  })
  const rules = project.rules.filter(r => r.on)
  add({
    id: 'rules',
    group: 'Your rules',
    name: 'Things to avoid',
    detail: `${rules.length} ${rules.length === 1 ? 'rule' : 'rules'}`,
    text: list(rules.map(r => r.text)),
  })
  const intents = project.intents.filter(i => !i.until || i.until > chapterNo)
  add({
    id: 'intents',
    group: 'Your rules',
    name: 'Secrets to keep',
    detail: `${intents.length} it won’t give away`,
    text: list(intents.map(i => i.text)),
  })

  const cast = project.entities.filter(e => scene.who.includes(e.id))
  cast.forEach(e =>
    add({
      id: `who-${e.id}`,
      group: 'People and places',
      name: e.name,
      detail: e.mood ?? e.role,
      text: list([
        e.role,
        e.summary,
        e.traits.length > 0 && `Traits: ${e.traits.join(', ')}`,
        e.mood && `Mood now: ${e.mood}`,
        ...(e.knows ?? []).map(k => `Knows: ${k}`),
        ...(e.unaware ?? []).map(k => `Doesn’t know: ${k}`),
        ...known(project.facts.filter(f => f.entity === e.id)),
      ]),
    }),
  )
  const place = project.entities.find(e => e.kind === 'location' && e.name === scene.place)
  if (place)
    add({ id: 'place', group: 'People and places', name: place.name, detail: place.role, text: place.summary })
  project.entities
    .filter(e => ['item', 'lore'].includes(e.kind) && e.appears.includes(chapterNo))
    .forEach(e =>
      add({ id: `lore-${e.id}`, group: 'People and places', name: e.name, detail: e.role, text: e.summary }),
    )

  const past = chapters.slice(0, chapterNo - 1).filter(c => c.summary)
  add({
    id: 'summaries',
    group: 'Story so far',
    name: 'What happened before',
    detail: past.length ? `Chapters 1 to ${past.length}` : '',
    text: list(chapters.slice(0, chapterNo - 1).map((c, i) => c.summary && `Chapter ${i + 1}: ${c.summary}`)),
  })
  const threads = project.threads.filter(t => t.beats.some(b => b.chapter === chapterNo))
  add({
    id: 'threads',
    group: 'Story so far',
    name: 'Open questions in this chapter',
    detail: threads.map(t => t.name).join(', '),
    text: list(threads.map(t => t.question)),
  })
  pieces.push({
    id: PASSAGES,
    group: 'Story so far',
    name: 'Parts that match your question',
    detail: 'Only when you ask in chat',
    text: '',
  })

  const room = Math.max(0, reach - countWords(plain))
  const earlier = chapter.scenes.slice(0, sceneNo - 1)
  const before = Math.min(
    earlier.reduce((sum, s) => sum + countWords(toPlain(s.html)), 0),
    room,
  )
  let left = before
  const previous = [...earlier]
    .reverse()
    .map(s => {
      const text = lastWords(toPlain(s.html), left)
      left -= countWords(text)
      return text && labelled(project, s, text)
    })
    .reverse()
    .filter(Boolean)
  add({
    id: 'before',
    group: 'This page',
    name: 'The scene before this one',
    detail: `${before} words`,
    text: previous.join('\n\n'),
  })
  const now = lastWords(plain, reach)
  add({
    id: 'now',
    group: 'This page',
    name: 'This scene',
    detail: `${countWords(now)} words`,
    text: now && labelled(project, scene, now),
  })
  return pieces
}

/** Everything the co-writer may read for this scene, as one text. Leaves out what the writer turned off. */
export function contextText(
  project: Project,
  sceneId: string,
  reach: number,
  off: string[],
  page?: { before: string; after: string },
) {
  const pieces = contextFor(project, sceneId, reach, page?.before).filter(
    p => p.text && !off.includes(p.id),
  )
  const after = off.includes('now') ? '' : firstWords(page?.after.trim() ?? '', 300)
  return [
    `# ${project.title}${project.genre ? ` (${project.genre})` : ''}`,
    ...pieces.map(p => `## ${p.name}\n${p.text}`),
    after && `## What comes after the new lines\n${after}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** What a question needs beyond the open scene: the whole story when it is short, else what matches. */
export function passagesFor(
  project: Project,
  question: string,
  sceneId: string,
  reach: number,
  off: string[],
) {
  if (off.includes(PASSAGES)) return ''
  const at = locate(project, sceneId)
  const chapters = chaptersOf(project)
  const scenes = chapters.flatMap(c => c.scenes)
  const skip = new Set<string>()
  if (at) {
    if (off.includes('now') || countWords(toPlain(at.scene.html)) <= reach) skip.add(sceneId)
    if (off.includes('before'))
      at.chapter.scenes.slice(0, at.sceneNo - 1).forEach(s => skip.add(s.id))
  }
  const total = scenes.reduce((sum, s) => sum + countWords(toPlain(s.html)), 0)
  const found = new Map<string, string[]>()
  if (total <= WHOLE) scenes.forEach(s => found.set(s.id, toParagraphs(s.html)))
  else
    findPassages(project, question, 60)
      .filter(p => !skip.has(p.scene))
      .slice(0, 16)
      .forEach(p => found.set(p.scene, [...(found.get(p.scene) ?? []), p.paragraph]))

  const later = off.includes('summaries') ? [] : chapters.slice(at ? at.chapterNo - 1 : 0)
  const first = chapters.length - later.length
  const summaries = list(later.map((c, i) => c.summary && `Chapter ${first + i + 1}: ${c.summary}`))
  const passages = scenes
    .filter(s => !skip.has(s.id) && found.get(s.id)?.length)
    .map(s => labelled(project, s, found.get(s.id)!.join('\n\n')))
  return [
    summaries && `## This chapter and later\n${summaries}`,
    passages.length > 0 && `## Parts of the story that may help\n${passages.join('\n\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** Takes the scene labels out of an answer and returns them on their own. */
export function takeCites(answer: string, project: Project) {
  const cites = new Set<string>()
  const text = answer
    .replace(/\s*\[([\w-]+(?:[,;]\s*[\w-]+)*)\]/g, (whole, inside: string) => {
      const ids = inside.split(/[,;]\s*/)
      if (!ids.every(id => locate(project, id))) return whole
      ids.forEach(id => cites.add(id))
      return ''
    })
    // A label still on its way in.
    .replace(/\s*\[[\w-]*$/, '')
  return { text, cites: [...cites] }
}
