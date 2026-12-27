import { namedIn, namesFor, profile, remember, RUMOUR } from '@/memory/chunks'
import { isPast, sideOf } from '@/store/series'
import type { Decision, Entity, Fact, Overview, Project, Scene } from '@/utils/types'
import { chaptersOf, countWords, locate, plansOf, toPlain } from '@/utils/text'

export interface Piece {
  id: string
  name: string
  detail: string
  /** Exactly what is sent. */
  text: string
  group: 'Your rules' | 'Story so far' | 'People and places' | 'This page'
}

/** The writer can turn this off too, but it depends on the question, so it has no text yet. */
export const PASSAGES = 'passages'
/** The same goes for the book this one belongs with. */
export const BOOKS = 'books'

export const words = (text: string) => text.split(/(?<=\s)(?=\S)/)
export const lastWords = (text: string, n: number) => (n > 0 ? words(text).slice(-n).join('') : '')
export const firstWords = (text: string, n: number) => words(text).slice(0, n).join('')
export const list = (items: (string | false | undefined)[]) =>
  items
    .filter(Boolean)
    .map(item => `- ${item}`)
    .join('\n')

/** Scenes carry their id, so an answer can say where it found something. */
export const labelled = (project: Project, scene: Scene, text: string) =>
  `[${scene.id}] Chapter ${locate(project, scene.id)?.chapterNo}, “${scene.title}”\n${text}`

const known = (facts: Fact[]) =>
  facts.filter(f => f.status === 'canon').map(f => `${f.rumour ? RUMOUR : ''}${f.text}${f.scene ? ` [${f.scene}]` : ''}`)

/** Everything the story notes say about someone or something. */
const about = (project: Project, e: Entity, past: boolean) =>
  [profile(e, false, past), list(known(project.facts.filter(f => f.entity === e.id)))].filter(Boolean).join('\n')

const names = (e: Entity, text: string) => namedIn([e], text).length > 0

/** The author's plan, with each event placed before or after the chapter being written. */
function planText(project: Project, chapterNo: number) {
  const when = (chapter?: number) =>
    !chapter
      ? 'Some time'
      : `Chapter ${chapter} (${chapter > chapterNo ? 'still to come' : chapter < chapterNo ? 'earlier' : 'this chapter'})`
  return list(
    plansOf(project).map(
      p => p.status !== 'rejected' && `${when(p.chapter)}: ${p.text}${p.status === 'proposed' ? ' (only an idea so far)' : ''}`,
    ),
  )
}

const OVERVIEW: [keyof Overview, string][] = [
  ['premise', 'What it’s about'],
  ['themes', 'Themes'],
  ['conflicts', 'Main conflicts'],
  ['direction', 'Where it’s going'],
]

/** A decision, saying so when it is no more than an idea. */
export const decided = (d: Decision) =>
  `${d.text}${d.reason ? ` (${d.reason})` : ''}${d.status === 'proposed' ? ' (only an idea so far)' : ''}`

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
  const past = isPast(project, chapter)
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
      style.sentence > 0 && `Sentences: ${style.sentence < 34 ? 'short' : style.sentence < 67 ? 'medium' : 'long'}`,
      style.sample && `Sounds like this: ${style.sample}`,
    ]),
  })
  const { overview } = project
  add({
    id: 'overview',
    group: 'Your rules',
    name: 'The whole story',
    detail: 'What it’s about and where it’s going',
    text: list(OVERVIEW.map(([key, label]) => overview?.[key]?.trim() && `${label}: ${overview[key]}`)),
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
  const decisions = project.decisions.filter(d => d.status !== 'rejected')
  add({
    id: 'decisions',
    group: 'Your rules',
    name: 'Already decided',
    detail: `${decisions.length} ${decisions.length === 1 ? 'decision' : 'decisions'}`,
    text: list(decisions.map(decided)),
  })
  add({
    id: 'plan',
    group: 'Your rules',
    name: 'Your plan',
    detail: 'What is still to come. It won’t give this away',
    text: planText(project, chapterNo),
  })

  const cast = project.entities.filter(e => scene.who.includes(e.id))
  cast.forEach(e =>
    add({
      id: `who-${e.id}`,
      group: 'People and places',
      name: e.name,
      detail: e.mood ?? e.role,
      text: about(project, e, past),
    }),
  )
  const place = project.entities.find(e => e.kind === 'location' && e.name === scene.place)
  if (place)
    add({ id: 'place', group: 'People and places', name: place.name, detail: place.role, text: about(project, place, past) })
  // The rules of a world hold everywhere. The rest matters where it is named.
  const told = chapter.scenes
    .slice(0, sceneNo)
    .map(s => toPlain(s.html))
    .join('\n')
  project.entities
    .filter(e => e.kind !== 'character' && e !== place)
    .filter(e => e.kind === 'lore' || (e.kind === 'item' && e.appears.includes(chapterNo)) || names(e, told))
    .forEach(e =>
      add({
        id: `lore-${e.id}`,
        group: 'People and places',
        name: e.name,
        detail: e.role,
        text: about(project, e, past),
      }),
    )

  const toldBefore = chapters.slice(0, chapterNo - 1).filter(c => c.summary)
  add({
    id: 'summaries',
    group: 'Story so far',
    name: 'What happened before',
    detail: toldBefore.length ? `Chapters 1 to ${toldBefore.length}` : '',
    text: list(chapters.slice(0, chapterNo - 1).map((c, i) => c.summary && `Chapter ${i + 1}: ${c.summary}`)),
  })
  const threads = project.threads.filter(t => t.beats.some(b => b.chapter === chapterNo))
  add({
    id: 'threads',
    group: 'Story so far',
    name: 'Open questions in this chapter',
    detail: threads.map(t => t.name).join(', '),
    text: list(threads.map(t => `${t.question}${t.unclear ? ' (left unclear on purpose: don’t answer it)' : ''}`)),
  })
  pieces.push({
    id: PASSAGES,
    group: 'Story so far',
    name: 'Earlier parts that matter here',
    detail: 'Looked up each time, to fit what you’re doing',
    text: '',
  })
  if (project.follows)
    pieces.push({
      id: BOOKS,
      group: 'Story so far',
      name: project.follows.title,
      detail: sideOf(project.follows.way, past) === 'after' ? 'The book before this one' : 'The book after this one. It won’t give this away',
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

/** Notes an answer can point at, by the label they were sent under. */
const hasNote = (project: Project, id: string) => remember(project).chunks.some(c => c.source === id && c.kind !== 'prose')

/** What a label looks like. An AI may copy a long one wrong, and then it still means nothing to the author. */
const LABEL = /^(?:(?:[\w-]+-)?c\d+s\d+|(?:character|location|item|faction|lore|scene|chapter|plan|fact|event|thread|intent|decision|rule|issue|talk)-(?=[\w-]*\d)[\w-]{5,})$/
const LABELS = /\s*(?:\[([\w-]+(?:[,;]\s*[\w-]+)*)\]|\(([\w-]+(?:[,;]\s*[\w-]+)*)\))/g

/** What a label starts with. The rest may happen to have no number in it, and then it could be a word. */
const START = /^(?:character|location|item|faction|lore|scene|chapter|plan|fact|event|thread|intent|decision|rule|issue|talk)-/
/** The end of a label on its own. */
const END = /^(?=[a-z\d]*\d)[a-z\d]{7,}$/

/**
 * The labels in one pair of brackets, or nothing when it holds something else. An AI may write the start that labels
 * share only once, like [lore-bbwcchm, ze91t8w].
 */
function labelsIn(inside: string, real: (id: string) => boolean = () => false) {
  let before = ''
  const ids = inside.split(/[,;]\s*/).map(id => {
    if (!real(id) && !LABEL.test(id) && before) {
      // The longest start that leads to a note. A note's id can have more than one part.
      const parts = before.split('-').slice(0, -1)
      const starts = parts.map((_, i) => `${parts.slice(0, parts.length - i).join('-')}-`)
      const whole = starts.map(start => start + id).find(real)
      if (whole) return whole
      if (END.test(id)) return before.match(START)![0] + id
    }
    if (START.test(id)) before = id
    return id
  })
  const sure = (id: string) => real(id) || LABEL.test(id)
  // Next to one that can't be anything but a label, one without a number is a label too.
  const loose = ids.some(id => LABEL.test(id))
  return ids.every(id => sure(id) || (loose && START.test(id))) ? ids : undefined
}

/** Square brackets behind some words. At the start of a line they are more likely part of the answer. */
const BEHIND = /(?<=\S)[ \t]*\[([^[\]\n]{1,600})\]/g
const NUMBERED = /^(?:(?:ch(?:apter|\.)?|scene)\s*)?\d{1,3}$/i
/** People found in the pages have their name in their label, like kevin-8gm92kk. */
const PERSON = /^[\p{L}\d-]+-(?=[a-z]*\d)(?=\d*[a-z])[a-z\d]{7}$/u
/** From this length on, the title of a note is a sentence that nobody writes by chance. */
const TELLING = 20

const plainly = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim()

/** Every note by what it is called. */
const titlesOf = (project: Project) =>
  [
    ...project.entities.flatMap(e => namesFor(e).map(name => ({ id: e.id, name }))),
    ...project.threads.map(t => ({ id: t.id, name: t.name })),
    ...project.events.map(e => ({ id: e.id, name: e.title })),
  ].map(t => ({ id: t.id, name: plainly(t.name) }))

/**
 * Takes out sources that an AI wrote its own way, like [the door’s rule, 1] or the title of a note. They are told from
 * the author's own brackets by a label or a bare number in the list, by a long title, or by holding nothing but names
 * of notes. What can be recognized is what the answer rests on.
 */
function withoutMadeUp(text: string, project?: Project, real: (id: string) => boolean = () => false, found?: (id: string) => void) {
  let titles: ReturnType<typeof titlesOf> | undefined
  return text.replace(BEHIND, (whole, inside: string) => {
    titles ??= project ? titlesOf(project) : []
    const all = titles
    const items = inside.split(/[,;]/).map(item => item.trim()).filter(Boolean)
    const labels = items.filter(real)
    const named = items.map(item => labels.includes(item) || all.find(t => t.name === plainly(item))?.id)
    // Titles have commas of their own, and an AI may copy only how one begins.
    const words = plainly(inside)
    const long = all.filter(t => t.name.length >= TELLING && (words.includes(t.name) || t.name.startsWith(words)) && words.length >= TELLING)
    const told = items.some(item => NUMBERED.test(item) || LABEL.test(item) || PERSON.test(item))
    if (!told && !long.length && !(items.length && named.every(Boolean))) return whole
    new Set([...labels, ...named.filter((id): id is string => typeof id === 'string'), ...long.map(t => t.id)]).forEach(id => found?.(id))
    return ''
  })
}

/** Words without labels, for answers that were saved with some. */
export const unlabelled = (text: string, project?: Project) =>
  withoutMadeUp(text.replace(LABELS, (whole, a?: string, b?: string) => (labelsIn((a ?? b)!) ? '' : whole)), project)

/** Takes the labels out of an answer: scenes to open, and notes it rests on. */
export function takeCites(answer: string, project: Project) {
  const cites = new Set<string>()
  const refs = new Set<string>()
  const real = (id: string) => Boolean(locate(project, id)) || hasNote(project, id)
  const rest = (id: string) => void (locate(project, id) ? cites : refs).add(id)
  const known = answer
    .replace(LABELS, (whole, square?: string, round?: string) => {
      // Round brackets are the author's own, unless what is in them can't be anything but a label.
      if (round && !labelsIn(round)) return whole
      const ids = labelsIn((square ?? round)!, real)
      if (!ids) return whole
      ids.filter(real).forEach(rest)
      return ''
    })
  const text = withoutMadeUp(known, project, real, rest)
    // A label still on its way in.
    .replace(/\s*\[[^[\]\n]{0,600}$/, '')
  return { text, cites: [...cites], ...(refs.size && { refs: [...refs] }) }
}
