import {
  BOOKS, contextFor, decided, firstWords, labelled, lastWords, list, PASSAGES, words,
} from '@/components/write/context'
import { chaptersOf, countWords, locate, toParagraphs, toPlain } from '@/utils/text'
import { goesBothWays, isPast, sideOf, type Related as Relation } from '@/store/series'
import type { Chapter, Project, Scene, Way } from '@/utils/types'
import { aimOf, subjectOf } from './ask'
import { namedIn, profile, remember, type Chunk, type ChunkKind } from './chunks'
import { isAhead, isHidden, warning } from './guard'
import { findTerms, findWords, overlap, ready, tellingOf } from './search'

export type JobId =
  | 'polish' | 'rewrite' | 'expand' | 'shorten' | 'describe' | 'tension' | 'emotion' | 'show' | 'dialogue'
  | 'lines' | 'draft' | 'chat' | 'plan' | 'check'

export interface Need {
  job: JobId
  scene: string
  /** The words being changed or checked, or the question. */
  text: string
  /** The scene up to where new lines go, and what follows. */
  page?: { before: string; after: string }
  /** What the writer turned off. */
  off: string[]
  /** The author's own question, when `text` also holds a quote. It says what the answer is about. */
  ask?: string
  /** The conversation this belongs to. What was said in it before `recent` can be looked up, and `older` sums that up. */
  talk?: { id: string; recent: string[]; older: string[] }
}

/** One thing for the server to weigh. See Piece in llm/src/app/schemas/writer.py. */
export interface Piece {
  id: string
  name: string
  text: string
  /** Sent instead when there is no room for all of it. */
  brief?: string
  tier: 'story' | 'scene' | 'found'
  score: number
  must?: boolean
}

export interface Gathered {
  pieces: Piece[]
  /** Letters in everything the story knows. */
  whole: number
  /** Why each piece was looked up, in words for the writer. */
  why: Record<string, string>
  /** Which pages and chapters the pieces hold, to tell the writer what was read. */
  pages: Page[]
}

/** What one piece holds of the manuscript. */
export interface Page {
  piece: string
  chapter: number
  scene?: string
  /** full: a scene, or a part of one, word for word. sum: a summary. ends: only how the chapter begins and ends. */
  how: 'full' | 'sum' | 'ends'
  /** Sent short, it still tells this much. */
  brief?: 'sum' | 'ends'
  /** The question is about it. */
  asked?: boolean
}

/** What the account's search found. The server ranks by words, by meaning, by people and by ties. */
export interface Hit {
  id: string
  by_words: number | null
  by_meaning: number | null
  by_people: number | null
  by_links: number | null
  closeness: number | null
}
export type Search = (ask: {
  text: string
  people: string[]
  kinds: ChunkKind[]
  near: number
}) => Promise<Hit[]>

/** How deep to go for each kind of work. Fixing a comma needs no plot, and planning needs nearly all of it. */
interface Depth {
  /** Words of the scene around the passage. */
  around: number
  cast: 'names' | 'short' | 'full'
  /** What is still to come: kept out, sent as a warning, or talked about openly. */
  future: 'out' | 'warn' | 'open'
  /** Pieces to look up. */
  found: number
  /** Pieces to look up in the books this one belongs with. */
  books?: number
  /** Summaries of the chapters before: none, the last few, or all of them. */
  before: 0 | 3 | 'all'
  kinds: ChunkKind[]
}

const PROSE: ChunkKind[] = ['prose', 'fact', 'bond', 'event']
const ALL: ChunkKind[] = [
  'prose', 'summary', 'person', 'place', 'thing', 'group', 'rule', 'fact', 'bond', 'event', 'plan', 'secret',
  'question', 'decision', 'overview',
]
const edit: Depth = { around: 450, cast: 'short', future: 'warn', found: 3, before: 0, kinds: PROSE }
const depths: Record<JobId, Depth> = {
  polish: { around: 60, cast: 'names', future: 'out', found: 0, before: 0, kinds: [] },
  shorten: { around: 200, cast: 'names', future: 'out', found: 0, before: 0, kinds: [] },
  rewrite: edit,
  show: edit,
  describe: { ...edit, kinds: ['prose', 'place', 'thing', 'rule', 'fact'] },
  expand: { ...edit, cast: 'full', found: 4 },
  tension: { ...edit, cast: 'full', found: 4 },
  emotion: { ...edit, cast: 'full', found: 4 },
  dialogue: { ...edit, cast: 'full', found: 6, before: 3 },
  lines: { around: 2000, cast: 'full', future: 'warn', found: 5, before: 'all', kinds: [...PROSE, 'question'] },
  draft: { around: 5000, cast: 'full', future: 'warn', found: 8, before: 'all', kinds: [...PROSE, 'question'] },
  // Both get what the question is about in full. See `subject` below.
  chat: { around: 0, cast: 'full', future: 'open', found: 14, books: 6, before: 'all', kinds: [...ALL, 'talk'] },
  plan: { around: 0, cast: 'short', future: 'open', found: 22, books: 8, before: 'all', kinds: [...ALL, 'talk'] },
  check: { around: 300, cast: 'full', future: 'open', found: 16, books: 6, before: 'all', kinds: ALL },
}

/** Looking something up may never hold the writer up for longer than this. */
const PATIENCE = 1_500
/** A piece has to be at least this relevant, or it is only noise. */
const WORTH = 0.3
/** What holds everywhere is worth more than a scene nobody asked about, which a broad question brings several of. */
const KEPT = 0.8
/** Words up to which a piece is only a line, like a fact or a tie. */
const LINE = 40
const HERE = '[…the passage goes here…]'

const reasons = { by_words: 'It uses the same words', by_meaning: 'It is about the same thing', by_people: 'The same people are in it', by_links: 'It is tied to someone here' } as const

/** A book of the same series, as seen from one chapter. */
type Related = Relation<Way>

/** Where this book stands, said even when the other ones are gone. */
function standing(project: Project, related: Relation[], here: string) {
  const { follows } = project
  if (!follows) return ''
  const past = chaptersOf(project).flatMap((c, i) => (isPast(project, c) ? [i + 1] : []))
  const all = related.length ? related.map(r => ({ title: r.book.title, way: r.way })) : [follows]
  return [
    ...all.map(({ title, way }) => way === 'after'
      ? `It comes after “${title}”. What happened there has happened.`
      : way === 'before'
        ? `It comes before “${title}”. Nothing that happens there has happened yet.`
        : `It takes place both before and after “${title}”. ${past.length ? `Set before it: chapter ${past.join(', ')}. The others are set after it.` : 'No chapter is marked as set before it yet.'}`),
    here,
  ].filter(Boolean).map(l => `\n${l}`).join('')
}

/** The part of a scene around a passage. The passage itself is sent once, not twice. */
function surroundings(scene: string, passage: string, around: number) {
  const first = passage.split('\n').find(l => l.trim())?.trim() ?? ''
  const last = passage.trimEnd().split('\n').pop()?.trim() ?? ''
  const from = first ? scene.indexOf(first) : -1
  const to = from < 0 ? -1 : scene.indexOf(last, from)
  if (to < 0) return lastWords(scene, around)
  const before = lastWords(scene.slice(0, from), Math.ceil(around * 0.7))
  const after = firstWords(scene.slice(to + last.length), Math.floor(around * 0.3))
  return before.trim() || after.trim() ? `${before}${HERE}${after}` : ''
}

/** Words of one scene sent as one piece. A longer scene goes in parts, so that a small AI gets some of it whole. */
const PART = 1_500

/** A scene in parts that end between paragraphs. Nearly always one. */
function partsOf(scene: Scene) {
  const parts: string[][] = [[]]
  let size = 0
  for (const paragraph of toParagraphs(scene.html)) {
    const n = countWords(paragraph)
    if (size && size + n > PART) {
      parts.push([])
      size = 0
    }
    parts[parts.length - 1].push(paragraph)
    size += n
  }
  return parts.map(p => p.join('\n')).filter(Boolean)
}

const wordsOf = (chapter: Chapter) => chapter.scenes.reduce((n, s) => n + countWords(toPlain(s.html)), 0)

/** How a text begins and ends, for when there is no summary of it. */
function endsOf(text: string, each: number) {
  if (countWords(text) <= each * 2) return text
  return `${firstWords(text, each).trim()} […] ${lastWords(text, each).trim()}`
}

interface Ranked {
  chunk: Chunk
  score: number
  why: string
}

/**
 * Merges what was found by words, by meaning, by people and by ties, then ranks it for this work: chapters the
 * question points at, scenes the same people share, and what is nearby in the story. Drops repeats.
 */
function rank(project: Project, need: Need, depth: Depth, people: string[], aim: ReturnType<typeof aimOf>, hits: Hit[], talks: Chunk[], chapter: number, later: (c: Chunk) => boolean, read: Set<string>): Ranked[] {
  const memory = remember(project)
  const kinds = new Set(depth.kinds)
  const all = talks.length && kinds.has('talk') ? [...memory.chunks, ...talks] : memory.chunks
  const byId = new Map(talks.map(t => [t.id, t]))
  const open = all.filter(c => {
    if (!kinds.has(c.kind) || read.has(c.source) || later(c)) return false
    if (need.off.some(id => id === `who-${c.source}` || id === `lore-${c.source}`)) return false
    // An editor sees no later page: words from it could slip into this one.
    return depth.future === 'open' || !(isAhead(c, chapter) || isHidden(c, chapter) || c.status === 'proposed' || c.status === 'rejected')
  })
  const allowed = new Set(open.map(c => c.id))
  const scores = new Map<string, { score: number; why: keyof typeof reasons; best: number }>()
  const vote = (id: string, place: number | null, weight: number, why: keyof typeof reasons) => {
    if (place === null || !allowed.has(id)) return
    const points = weight / (50 + place)
    const now = scores.get(id) ?? { score: 0, why, best: 0 }
    scores.set(id, { score: now.score + points, ...(points > now.best ? { why, best: points } : { why: now.why, best: now.best }) })
  }

  // The words of the passage, and who is in it. For a question, its words matter more than its cast.
  findWords(open, need.text).forEach(({ chunk }, i) => vote(chunk.id, i + 1, 1, 'by_words'))
  const met = open
    .map(chunk => ({ chunk, n: chunk.who.filter(w => people.includes(w)).length }))
    .filter(m => m.n > 0)
    .sort((a, b) => b.n - a.n || Math.abs((a.chunk.chapter ?? chapter) - chapter) - Math.abs((b.chunk.chapter ?? chapter) - chapter))
    .slice(0, 60)
  met.forEach(({ chunk }, i) => vote(chunk.id, i + 1, 0.7, 'by_people'))
  const ties = new Set(
    memory.links.flatMap(l => (people.includes(l.from) ? [l.to] : people.includes(l.to) ? [l.from] : [])),
  )
  open.filter(c => ties.has(c.source)).slice(0, 40).forEach((c, i) => vote(c.id, i + 1, 0.4, 'by_links'))
  // Meaning comes only from the account. What it says about words and people is known here already.
  hits.forEach(h => {
    if (h.by_meaning !== null && (h.closeness ?? 0) >= 0.25) vote(h.id, h.by_meaning, 1.3, 'by_meaning')
  })
  open.filter(c => c.chapter && aim.chapters.includes(c.chapter) && c.kind !== 'fact')
    .forEach(c => vote(c.id, 1, c.kind === 'summary' ? 3 : 2, 'by_words'))

  const both = people.length > 1
  const ranked = [...scores]
    .map(([id, { score, why }]) => {
      const chunk = memory.byId.get(id) ?? byId.get(id)!
      let worth = score
      if (aim.kinds.includes(chunk.kind)) worth *= 1.35
      if (both && chunk.who.filter(w => people.includes(w)).length > 1) worth *= 1.4
      if (chunk.chapter) worth *= 1 + 0.15 / (1 + Math.abs(chunk.chapter - chapter) / 5)
      if (chunk.status === 'proposed' || chunk.kind === 'talk') worth *= 0.7
      return { chunk, score: worth, why: aim.chapters.includes(chunk.chapter ?? 0) ? 'You mentioned its chapter' : reasons[why] }
    })
    .sort((a, b) => b.score - a.score || (a.chunk.id < b.chunk.id ? -1 : 1))

  const top = ranked[0]?.score || 1
  const kept: Ranked[] = []
  // Lines have places of their own. They are many and nearly free, and would leave none for the pages.
  const places = { line: depth.found, page: depth.found }
  for (const r of ranked) {
    if (!places.line && !places.page) break
    const score = Math.min(1, r.score / top)
    if (score < WORTH) break
    const size = countWords(r.chunk.body) <= LINE ? 'line' : 'page'
    if (!places[size]) continue
    if (kept.some(k => k.chunk.kind === r.chunk.kind && overlap(k.chunk, r.chunk) > 0.8)) continue
    places[size]--
    kept.push({ ...r, score })
  }
  return kept
}

/** Scenes a second look may add. Each comes from a scene of its own, because clues are scattered. */
const TRAIL = 8

/** Scenes that share telling words with the best of what was found, or hold the question's own words in yet another chapter. */
function trail(chunks: Chunk[], need: Need, found: Ranked[], open: (c: Chunk) => boolean): Ranked[] {
  const prose = chunks.filter(c => c.kind === 'prose' && open(c))
  const seen = new Set(found.filter(f => f.chunk.kind === 'prose').map(f => f.chunk.source))
  const kept: Ranked[] = []
  const take = (list: { chunk: Chunk; score: number }[], most: number, why: string) => {
    for (const { chunk } of list) {
      if (!most) return
      if (seen.has(chunk.source)) continue
      seen.add(chunk.source)
      most--
      kept.push({ chunk, score: 0.55 - kept.length * 0.02, why })
    }
  }
  take(findWords(prose, need.text), TRAIL / 2, reasons.by_words)
  const best = [...found].sort((a, b) => b.score - a.score).filter(f => f.chunk.kind !== 'talk' && f.chunk.kind !== 'summary').slice(0, 8)
  take(findTerms(prose, tellingOf(chunks, best)), TRAIL - kept.length, 'It belongs to the same thing')
  return kept
}

/** The same for a related book, which only has its words and its people to go by. */
function rankBook({ book }: Related, project: Project, need: Need, depth: Depth, people: string[]): Ranked[] {
  const kinds = new Set(depth.kinds)
  const open = remember(book).chunks.filter(c => kinds.has(c.kind) && (c.status === 'written' || c.status === 'canon'))
  const theirs = new Set(project.entities.filter(e => people.includes(e.id))
    .flatMap(e => (e.from ?? []).filter(l => l.book === book.id).map(l => l.id)))
  const scores = new Map<Chunk, number>()
  const vote = (chunk: Chunk, place: number, weight: number) => scores.set(chunk, (scores.get(chunk) ?? 0) + weight / (50 + place))
  findWords(open, need.text).forEach(({ chunk }, i) => vote(chunk, i + 1, 1))
  open.map(chunk => ({ chunk, n: chunk.who.filter(w => theirs.has(w)).length }))
    .filter(m => m.n > 0).sort((a, b) => b.n - a.n).slice(0, 60)
    .forEach(({ chunk }, i) => vote(chunk, i + 1, 0.7))
  const ranked = [...scores].sort(([a, x], [b, y]) => y - x || (a.id < b.id ? -1 : 1))
  const top = ranked[0]?.[1] || 1
  const kept: Ranked[] = []
  for (const [chunk, score] of ranked) {
    if (kept.length >= depth.books!) break
    if (kept.some(k => k.chunk.kind === chunk.kind && overlap(k.chunk, chunk) > 0.8)) continue
    kept.push({ chunk, score: score / top, why: `From “${book.title}”` })
  }
  return kept.filter(k => k.score >= WORTH)
}

/** No label: an answer can only point at the book that is open. */
function bookHeading({ book, way }: Related, c: Chunk) {
  const where = [`“${book.title}”`, c.chapter && `chapter ${c.chapter}`, c.title && `“${c.title}”`].filter(Boolean).join(', ')
  return `From ${way === 'after' ? 'an earlier book' : 'a book set later'}, ${where}`
}

const numbers = new WeakMap<Project, number>()
let count = 0
/** A number for each version of a book. Store objects never mutate, so another object is another version. */
const versionOf = (book: Project) => {
  if (!numbers.has(book)) numbers.set(book, ++count)
  return numbers.get(book)
}

const ordered = (chunk: Chunk) => chunk.chapter ?? 0

/** What a found piece is called when it is sent. The label lets an answer say what it rests on. */
function heading(project: Project, c: Chunk) {
  const label = `[${c.kind === 'prose' ? c.source : c.kind === 'fact' && c.scene ? c.scene : c.source}]`
  const chapter = c.chapter ? `Chapter ${c.chapter}` : ''
  switch (c.kind) {
    case 'prose': return `${label} ${chapter}, “${c.title}”`
    case 'talk': return `From an earlier talk, “${c.title}”. Only what was said, nothing in it is settled`
    case 'summary': return c.title
    default: {
      const sure = c.status === 'proposed' ? ' (only an idea so far)' : c.status === 'rejected' ? ' (ruled out by the author)' : ''
      const names = { fact: 'Worth remembering', bond: 'How they are tied', event: c.status === 'canon' ? 'Planned, not written yet' : 'What happens', plan: 'Planned', secret: 'Secret', question: 'Open question', decision: 'Decided', overview: 'The whole story' } as Partial<Record<ChunkKind, string>>
      return `${label} ${[names[c.kind], c.title, c.kind === 'fact' ? '' : chapter].filter(Boolean).join(': ')}${sure}`
    }
  }
}

const quick = <T,>(work: Promise<T>, instead: T) =>
  Promise.race([work.catch(() => instead), new Promise<T>(done => setTimeout(() => done(instead), PATIENCE))])

const answers = new WeakMap<Project, Map<string, Promise<Gathered>>>()

/**
 * Finds what the story knows that matters to this piece of work. Asking the same thing about an unchanged story
 * costs nothing the second time.
 */
export function gather(project: Project, need: Need, search?: Search, talks: Chunk[] = [], books: Relation[] = []): Promise<Gathered> {
  const key = JSON.stringify([need, Boolean(search), talks.length, talks[talks.length - 1]?.id, books.map(b => [versionOf(b.book), b.way])])
  const kept = answers.get(project) ?? new Map<string, Promise<Gathered>>()
  answers.set(project, kept)
  let answer = kept.get(key)
  if (!answer) {
    if (kept.size > 20) kept.clear()
    kept.set(key, (answer = collect(project, need, search, talks, books)))
  }
  return answer
}

async function collect(project: Project, need: Need, search: Search | undefined, talks: Chunk[], related: Relation[]): Promise<Gathered> {
  const depth = depths[need.job]
  const at = locate(project, need.scene)
  await ready(project)
  const memory = remember(project)
  const pieces: Piece[] = []
  const why: Record<string, string> = {}
  const { off } = need
  const chapters = chaptersOf(project)
  // Planning is about the whole book, wherever it was left open.
  const past = need.job !== 'plan' && isPast(project, at?.chapter)
  const books: Related[] = off.includes(BOOKS) ? [] : related.map(r => ({ ...r, way: sideOf(r.way, past) }))
  const isLater = (n?: number) => past && Boolean(n) && !chapters[n! - 1]?.past
  /** What a chapter in the past can't know: the rest of this book, and secrets that are only secrets there. */
  const unknown = (c: Chunk) => {
    if (c.pastOnly) return !past
    if (depth.future === 'open' || !past) return false
    return isLater(c.chapter) || (c.id.startsWith('entry:') && Boolean(project.entities.find(e => e.id === c.source)?.from?.some(l => l.way === 'both')))
  }
  const add = (piece: Piece, reason = '') => {
    if (!piece.text.trim() || off.includes(piece.id)) return
    pieces.push(piece)
    if (reason) why[piece.id] = reason
  }
  const chapter = at?.chapterNo ?? Math.max(1, chaptersOf(project).length)
  const plain = at ? toPlain(at.scene.html) : ''
  const editing = depth.future !== 'open'
  const passage = need.page ? need.page.before : need.job === 'chat' || need.job === 'plan' ? '' : need.text

  // Who this is about: the people in the passage, then the ones in the scene. A question names its own.
  const talking = need.job === 'chat' || need.job === 'plan'
  const drafting = need.job === 'draft'
  const asked = talking || need.job === 'lines'
  // Only an author's own words point at chapters. “The silver ring” in a scene is a ring, not the chapter named after it.
  const aim = { ...aimOf(project, need.text, chapter), ...(!asked && { chapters: [], kinds: [] }) }
  const nothing = { chapter: false, ending: false, book: false, flow: false }
  const question = need.ask ?? need.text
  const about = talking ? subjectOf(question, need.ask === undefined ? aim : aimOf(project, question, chapter)) : nothing
  const pages: Page[] = []
  const scene = at && need.job !== 'plan' ? [...at.scene.who, ...namedIn(project.entities, need.page?.before ?? plain)] : []
  /* What the author has planned for the chapter that is being written. It is there to be told, not kept back. */
  const beats = drafting && !off.includes('plan')
    ? remember(project).chunks.filter(c => c.chapter === chapter && c.status !== 'proposed' && c.status !== 'rejected' && !isHidden(c, chapter) &&
        (c.kind === 'plan' || c.kind === 'secret' || c.kind === 'event'))
    : []
  const near = new Set(drafting
    ? [...beats.flatMap(b => b.who), ...aim.who, ...namedIn(project.entities, lastWords(passage, 600))]
    : passage ? namedIn(project.entities, need.page ? lastWords(passage, 300) : passage) : aim.who)
  const people = [...near].length ? [...near] : [...new Set(scene)]
  const present = [...new Set([...near, ...scene])]

  const base = new Map(
    at ? contextFor(project, need.scene, drafting ? depth.around : 2000, need.page?.before).map(p => [p.id, p]) : [],
  )
  const from = (id: string, more: Omit<Piece, 'id' | 'name' | 'text'>, text = base.get(id)?.text) =>
    text && add({ id, name: base.get(id)?.name ?? id, text, ...more })

  /* What holds for the whole story. The same for every request, so it goes first and gets reused. */
  add({
    id: 'title', name: 'The book', tier: 'story', score: 1, must: true,
    text: `${project.title}${project.genre ? ` (${project.genre})` : ''}${standing(project, related, past ? 'The page that is open is set in the past. People there know nothing of what comes later.' : '')}`,
  })
  from('style', { tier: 'story', score: 1, must: true })
  from('rules', { tier: 'story', score: 1, must: true })
  if (depth.cast !== 'names') {
    from('overview', { tier: 'story', score: talking ? KEPT : 0.75, brief: project.overview?.premise })
    const settled = project.decisions.filter(d => d.status !== 'rejected')
    // A long list is searched like everything else, so only what matters here is sent.
    if (settled.length <= 12) from('decisions', { tier: 'story', score: 0.95, must: true })
    else {
      const best = findWords(memory.chunks.filter(c => c.kind === 'decision'), `${need.text} ${passage}`, 8).map(f => f.chunk.source)
      const some = settled.filter((d, i) => i < 4 || best.includes(d.id))
      from('decisions', { tier: 'found', score: 0.95, must: true }, list(some.map(decided)))
    }
  }

  /* The books it belongs with. Their people come with the people below. */
  if (depth.cast !== 'names') {
    const here = new Set(project.entities.map(e => e.name.toLowerCase()))
    for (const { book, way } of books) {
      const rules = book.entities.filter(e => e.kind === 'lore' && !here.has(e.name.toLowerCase()))
      add({
        id: `rules:${book.id}`, name: `Rules of this world, from “${book.title}”`, tier: 'story', score: 0.5,
        text: list(rules.map(e => `${e.name}: ${profile(e, true) || e.name}`)),
      }, 'It is the same world')
      if (!depth.before || (way === 'before' && editing)) continue
      const sums = chaptersOf(book).map((c, i) => c.summary && `Chapter ${i + 1}: ${c.summary}`)
      add({
        id: `summaries:${book.id}`, name: way === 'after' ? `What happened before this book, in “${book.title}”` : `What happens after this book, in “${book.title}”`,
        tier: 'story', score: 0.6, text: list(sums), ...(sums.length > 6 && { brief: list(sums.slice(-5)).slice(0, 4_000) }),
      }, 'So the books fit together')
    }
  }

  /* The people and the place. Those in the passage in full, the others in a line. */
  const cast = project.entities.filter(e => present.includes(e.id) && !(talking && e.kind === 'lore'))
  /* In a conversation, what depends on the question goes next to it. Everything before stays the same from one question
     to the next, so that the AI has it ready and doesn't have to read it again. */
  const beside = talking ? 'found' : 'scene'
  if (depth.cast === 'names') {
    add({ id: 'names', name: 'Names, spelled right', tier: 'scene', score: 0.9, text: cast.filter(e => near.has(e.id)).map(e => e.name).join(', ') })
  } else {
    for (const e of cast) {
      const id = e.kind === 'character' ? `who-${e.id}` : at?.scene.place === e.name ? 'place' : `lore-${e.id}`
      const full = [profile(e, false, past), list(project.facts.filter(f => f.entity === e.id && f.status === 'canon' && !(editing && ((locate(project, f.scene)?.chapterNo ?? 0) > chapter || isLater(locate(project, f.scene)?.chapterNo)))).map(f => f.text))]
        .filter(Boolean).join('\n')
      const close = near.has(e.id)
      const brief = profile(e, true, past)
      const detailed = close && (depth.cast === 'full' || !editing)
      add({
        id, name: `${e.name} [${e.id}]`, tier: near.size && !close ? 'found' : beside,
        text: detailed ? full : brief || full, ...(detailed && brief !== full && { brief }),
        score: close ? 0.96 : id === 'place' ? 0.8 : 0.45,
      }, close ? 'They are in it' : 'They are in this scene')
    }
    // The rules of a world hold everywhere.
    const lore = project.entities.filter(e => e.kind === 'lore' && (talking || !present.includes(e.id)))
    const few = talking && lore.reduce((n, e) => n + profile(e, false, past).length, 0) <= 12_000
    lore.forEach(e => {
      const id = `lore-${e.id}`
      const close = near.has(e.id)
      add({ id, name: `${e.name} [${e.id}]`, tier: 'story', score: close ? 0.96 : few ? KEPT : 0.55, text: profile(e, false, past), brief: profile(e, true, past) })
      if (talking && present.includes(e.id) && !off.includes(id))
        add({
          id: `more-${e.id}`, name: `More about ${e.name} [${e.id}]`, tier: 'found', score: close ? 0.96 : 0.45,
          text: list(project.facts.filter(f => f.entity === e.id && f.status === 'canon' && !isLater(locate(project, f.scene)?.chapterNo)).map(f => f.text)),
        }, close ? 'You asked about it' : 'It is in this scene')
    })
    // How two people stand to each other matters more than either of them alone.
    const bonds = memory.chunks.filter(c => c.kind === 'bond' && c.who.every(w => present.includes(w)) && !off.some(o => c.who.some(w => o === `who-${w}`)))
    add({ id: 'bonds', name: 'How they stand to each other', tier: beside, score: 0.94, text: list(bonds.map(b => b.body)) }, 'Both of them are here')
  }

  /* All there is to change, so a request can point at it, even when it is nowhere near this scene. */
  if (need.job === 'chat') {
    const all = project.entities.filter(e => !off.some(id => id === `who-${e.id}` || id === `lore-${e.id}`))
    const sorts = { character: 'person', location: 'place', item: 'thing', faction: 'group', lore: 'rule' }
    const names = (e: (typeof all)[number]) => `[${e.id}] ${[e.name, ...e.aliases].join(', also ')}`
    const short = list(all.map(names))
    add({
      id: 'entries', name: 'Everyone and everything in the notes', tier: 'story', score: 0.97,
      // Without any, there is still something to add to.
      text: list(all.map(e => `${names(e)} (${sorts[e.kind]})${e.role ? `: ${e.role}` : ''}`)) || 'Nothing yet.',
      ...(short && { brief: short.slice(0, 4_000).replace(/\n[^\n]*$/, '') }),
    })
  }

  /* What is still to come. */
  const told = new Set<string>()
  const later = memory.chunks.filter(c => (c.kind === 'plan' || c.kind === 'secret') && c.status === 'canon' && !(c.pastOnly && !past))
  if (depth.future === 'warn') {
    const close = new Set(findWords(later, `${passage} ${need.text}`, 6).map(f => f.chunk.id))
    // One about nobody here can't slip out, so it isn't mentioned. One about nobody at all might.
    const matters = later.filter(c => !beats.includes(c)).filter(c =>
      (isHidden(c, chapter) || isAhead(c, chapter) || c.chapter === chapter) &&
      (c.chapter === chapter || close.has(c.id) || c.who.some(w => present.includes(w)) || (!c.who.length && c.kind === 'secret')))
    const lines = (kind: ChunkKind, id: string) =>
      off.includes(id) ? '' : list(matters.filter(c => c.kind === kind).sort((a, b) => ordered(b) - ordered(a)).map(c => warning(project, c, chapter, present)))
    add({ id: 'intents', name: 'Secrets to keep', tier: 'scene', score: 1, must: true, text: lines('secret', 'intents') }, 'So nothing slips out early')
    add({ id: 'plan', name: 'Still to come', tier: 'scene', score: 1, must: true, text: lines('plan', 'plan') }, 'So this fits what happens later')
    beats.forEach(c => told.add(c.id))
    if (drafting) {
      // An event says who and what by its title, and the rest in its text.
      const line = (c: Chunk) => [c.title, c.body.replace(/\n/g, '. ')].filter(Boolean).join(': ')
      const goal = !plain.trim() && at?.chapter.summary
      add({ id: 'beats', name: 'What happens in this chapter', tier: 'scene', score: 1, must: true, text: list([goal, ...beats.map(line)]) }, 'You planned it for this chapter')
      // A chapter begins where the one before it stopped, and a summary doesn't say how that sounded.
      const earlier = at?.sceneNo === 1 ? chapters[chapter - 2] : undefined
      add({ id: 'last', name: 'How the chapter before this one ends', tier: 'scene', score: 0.95, text: earlier ? lastWords(earlier.scenes.map(s => toPlain(s.html)).filter(Boolean).join('\n\n'), 700) : '' }, 'This goes on from there')
      const next = chapters[chapter]
      const opening = next && (next.summary || firstWords(next.scenes.map(s => toPlain(s.html)).join('\n\n').trim(), 200))
      add({ id: 'next', name: 'The chapter after this one, already written. Lead up to it, and tell none of it', tier: 'scene', score: 0.93, text: opening ?? '' }, 'So this fits what comes after')
    }
  } else if (need.job === 'plan' || about.ending || about.book) {
    // Planning starts from the plan itself, all of it, shortened when the story is long.
    const line = (c: Chunk) => `[${c.source}] ${warning(project, c, chapter, [])}`
    add({ id: 'plan', name: 'Your plan', tier: need.job === 'plan' ? 'story' : 'found', score: 0.97, text: off.includes('plan') ? '' : list([...later].sort((a, b) => ordered(a) - ordered(b)).map(line)) })
  } else if (need.job === 'chat') {
    // The reason behind someone is often a secret, worded nothing like the question. So it is never left to a search.
    const theirs = later.filter(c => c.who.some(w => near.has(w)) && !off.includes(c.kind === 'secret' ? 'intents' : 'plan')).slice(-24)
    theirs.forEach(c => told.add(c.id))
    add({
      id: 'secrets-of', name: 'Secret or planned, about who you asked about', tier: 'found', score: 0.95,
      text: list(theirs.sort((a, b) => ordered(a) - ordered(b)).map(c => `[${c.source}] ${warning(project, c, chapter, [])}`)),
    }, 'You asked about them')
  }
  if (talking) {
    const no = [...(project.plans ?? []).filter(p => p.status === 'rejected').map(p => p.text), ...project.decisions.filter(d => d.status === 'rejected').map(decided)]
    add({ id: 'ruled-out', name: 'Ruled out by the author', tier: 'story', score: 0.9, text: list(no.slice(-30)) })
  }

  /* What readers are left wondering, and what is meant to stay that way. */
  if (depth.cast !== 'names') {
    const unclear = project.threads.filter(t => t.unclear && t.status !== 'resolved')
    add({ id: 'unclear', name: 'Meant to be unclear', tier: 'story', score: 0.93, text: list(unclear.map(t => `[${t.id}] ${t.name}: ${t.question}`)) }, 'You left it open on purpose')
    if (about.ending || about.book) {
      const open = project.threads.filter(t => !t.unclear && t.status !== 'resolved')
      add({ id: 'questions', name: 'Open questions, not answered yet', tier: 'found', score: 0.92, text: list(open.map(t => `[${t.id}] ${t.name}: ${t.question}${t.payoff ? ` (planned for chapter ${t.payoff})` : ''}`)) }, 'They matter for the whole book')
    }
  }

  /* What has happened. Chapters far back only by their summaries. */
  if (depth.before) {
    const sums = memory.chunks.filter(c => c.kind === 'summary' && (depth.future === 'open' || (c.chapter ?? 0) < chapter))
    const some = depth.before === 'all' ? sums : sums.slice(-depth.before)
    // Told earlier isn't always happened earlier.
    const when = (n: number) => !goesBothWays(project.follows) || Boolean(chapters[n - 1]?.past) === past ? '' : past ? ' (set later, nobody here knows it yet)' : ' (set in the past)'
    const text = (all: Chunk[]) => list(all.map(c => `Chapter ${c.chapter}${when(c.chapter!)}: ${c.body}`))
    const closest = [...sums].sort((a, b) => Math.abs(a.chapter! - chapter) - Math.abs(b.chapter! - chapter)).slice(0, 6).sort((a, b) => a.chapter! - b.chapter!)
    // The last of what holds for the whole story, because it grows with every chapter.
    const tier = talking ? 'story' : 'scene'
    if (!(about.book || about.flow || about.ending)) {
      add({ id: 'summaries', name: 'What happens in each chapter', tier, score: 0.85, text: text(some), ...(some.length > 6 && { brief: text(closest).slice(0, 4_000) }) })
      if (talking || need.job === 'check') some.forEach(c => pages.push({ piece: 'summaries', chapter: c.chapter!, how: 'sum', ...(closest.includes(c) && { brief: 'sum' as const }) }))
    } else if (!off.includes('summaries')) {
      // No words of a broad question lead anywhere, so it starts from every chapter there is.
      const told = chapters.map((c, i) => ({ c, n: i + 1, words: wordsOf(c) })).filter(t => t.words || t.c.summary)
      const bare = off.includes(PASSAGES) ? 0 : told.filter(t => !t.c.summary).length
      const each = Math.min(120, Math.max(25, Math.floor(2_500 / Math.max(1, bare))))
      const line = ({ c, n, words }: (typeof told)[number]) => {
        const what = c.summary || (bare ? `(No summary yet. It begins and ends like this:) ${endsOf(c.scenes.map(s => toParagraphs(s.html).join(' ')).join(' '), each)}` : '(No summary yet.)')
        return `Chapter ${n}, “${c.title}”${when(n)}, ${words ? `${words} words` : 'not written yet'}: ${what}`
      }
      const room = Math.floor(3_900 / Math.max(1, told.length)) - 3
      // The summaries stay word for word what any other question gets. What only this one needs comes after them.
      add({
        id: 'summaries', name: 'What happens in each chapter', tier, score: 0.98, text: text(some),
        brief: list(told.filter(t => t.c.summary).map(t => line(t).slice(0, Math.max(40, room)))).slice(0, 4_000),
      }, 'You asked about more than one page')
      add({
        id: 'outline', name: 'Every chapter there is', tier: 'found', score: 0.98,
        text: list(told.map(t => (t.c.summary ? line(t).slice(0, -t.c.summary.length - 2) : line(t)))),
        brief: list(told.map(t => (t.c.summary ? `Chapter ${t.n}, “${t.c.title}”` : line(t)).slice(0, Math.max(40, room)))).slice(0, 4_000),
      }, 'You asked about more than one page')
      told.filter(t => t.c.summary || bare).forEach(t => pages.push({ piece: t.c.summary ? 'summaries' : 'outline', chapter: t.n, how: t.c.summary ? 'sum' : 'ends', brief: t.c.summary ? 'sum' : 'ends' }))
    }
  }
  if (editing && depth.cast !== 'names') from('threads', { tier: 'scene', score: 0.5 })

  /* The page. */
  if (at && depth.around) {
    if (need.page) {
      from('before', { tier: 'scene', score: 0.8 })
      from('now', { tier: 'scene', score: 1, must: true })
      if (!off.includes('now'))
        add({ id: 'after', name: 'What comes after the new lines', tier: 'scene', score: 0.9, text: firstWords(need.page.after.trim(), 200) })
    } else {
      const text = surroundings(plain, need.text, depth.around)
      add({ id: 'now', name: 'Around the passage', tier: 'found', score: 1, must: true, text: text && labelled(project, at.scene, text) })
    }
  }

  /* What the question is about: every word of it, or as much as the AI can hold. */
  const read = new Set<string>(talking ? [] : [need.scene])
  if (talking) {
    /** Puts a whole scene in, in parts if it is long. Whatever doesn't fit is sent short, and says so. */
    const whole = (n: number, one: Scene, score: number, asked: boolean, reason: string) => {
      const open = one.id === need.scene
      if (read.has(one.id) || off.includes(open ? 'now' : PASSAGES)) return
      const parts = partsOf(one)
      if (!parts.length) return
      read.add(one.id)
      const { summary, scenes } = chapters[n - 1]
      parts.forEach((text, i) => {
        const id = open ? (i ? `now:${i + 1}` : 'now') : `${one.id}:part-${i + 1}`
        const part = parts.length > 1 ? `, part ${i + 1} of ${parts.length}` : ''
        const sum = Boolean(summary) && !i && one === scenes[0]
        add({
          id, name: `${open ? 'The scene that is open' : `Chapter ${n}, “${one.title}”`}${part}`.slice(0, 400), tier: open ? 'scene' : 'found',
          // While writing, the end of the open scene is the nearest. Elsewhere reading starts at the start.
          score: Math.max(0, score - 0.0001 * (open ? parts.length - i : i)),
          text: `[${one.id}] Chapter ${n}, “${one.title}”${part}\n${text}`,
          ...(countWords(text) > 150 && {
            brief: `[${one.id}] Chapter ${n}, “${one.title}”${part}\n${sum
              ? `(There was no room for this text. This is only a summary of the chapter.) ${summary.slice(0, 1_500)}`
              : `(There was no room for all of this text. This is only how it begins and ends.) ${endsOf(text.replace(/\n/g, ' '), 60).slice(0, 1_500)}`}`,
          }),
        }, reason)
        pages.push({ piece: id, chapter: n, scene: one.id, how: 'full', brief: countWords(text) > 150 ? (sum ? 'sum' : 'ends') : undefined, ...(asked && { asked }) })
      })
    }
    const chapterIn = (n: number, score: number, asked: boolean, reason: string) =>
      chapters[n - 1]?.scenes.forEach(s => whole(n, s, score, asked, reason))

    const last = Math.max(1, chapters.reduce((most, c, i) => (wordsOf(c) ? i + 1 : most), 0))
    const elsewhere = aim.chapters.some(n => n !== chapter) || about.ending || about.book
    aim.chapters.filter(n => n !== chapter).forEach((n, i) => chapterIn(n, 0.99 - i * 0.002, true, 'You mentioned its chapter'))
    if (about.ending) chapterIn(last, 0.99, true, 'It is how your story ends so far')
    // The open page is where the author is. It matters less when they ask about another one.
    if (at) whole(chapter, at.scene, elsewhere ? 0.8 : 0.995, !elsewhere && need.job === 'chat', 'It is the page you have open')
    if (at && (about.chapter || aim.chapters.includes(chapter))) chapterIn(chapter, 0.99, true, 'You asked about this chapter')
    if (about.book) chapterIn(last, 0.79, false, 'It is where your story stands now')
    if (at && about.flow) [chapter - 1, chapter + 1].forEach(n => chapterIn(n, 0.78, false, 'It is next to the chapter you asked about'))
  }

  // After the open scene, because it changes whenever the conversation moves on.
  if (talking && need.talk?.older.length)
    add({
      id: 'conversation', name: 'What the author asked earlier in this conversation', tier: 'scene', score: 0.88,
      text: list(need.talk.older), brief: list(need.talk.older.slice(-15)).slice(0, 4_000),
    }, 'You talked about it before')

  /* What has to be looked up. */
  if (depth.found && !off.includes(PASSAGES)) {
    const short = !editing && remember(project).chunks.reduce((n, c) => n + (c.kind === 'prose' ? countWords(c.body) : 0), 0) <= 3_000
    const text = need.job === 'lines' || drafting ? `${need.text} ${lastWords(passage, 200)}` : need.text
    const looked = { ...need, text }
    const hits = search ? await quick(search({ text, people, kinds: depth.kinds, near: chapter }), []) : []
    const sent = new Set(pieces.map(p => p.id))
    // Of its own conversation, only what is too far back to be sent along.
    const said = talks.filter(c => (c.source === need.talk?.id ? !need.talk.recent.some(id => c.id.endsWith(`:${id}`)) : need.job === 'plan'))
    const ranked = rank(project, looked, depth, people, aim, hits, said, chapter, unknown, read)
    if (talking && !short) ranked.push(...trail(memory.chunks, need, ranked, c => !read.has(c.source) && !unknown(c)))
    // Should a long scene not fit, the passages in it that answer the question still might.
    if (talking && !short)
      findWords(memory.chunks.filter(c => c.kind === 'prose' && read.has(c.source)), need.text, 5).forEach(({ chunk }, i) =>
        ranked.push({ chunk, score: 0.7 - i * 0.02, why: reasons.by_words }))
    if (short) {
      // A story this small is quicker to read than to search. What the question is about still comes first, for an AI
      // that can't hold even this much.
      const best = new Map<string, (typeof ranked)[number]>()
      ranked.filter(r => r.chunk.kind === 'prose' && r.score > (best.get(r.chunk.source)?.score ?? 0)).forEach(r => best.set(r.chunk.source, r))
      chaptersOf(project).forEach((c, i) => c.scenes
        .filter(s => !(talking && read.has(s.id)) && !(s.id === need.scene && off.includes('now')))
        .forEach(s => {
          const hit = best.get(s.id)
          add({
            id: `scene:${s.id}`, name: `Chapter ${i + 1}, “${s.title}” [${s.id}]`, tier: 'found', text: toParagraphs(s.html).join('\n'),
            score: hit ? hit.score * 0.93 : 0.2 / (1 + Math.abs(i + 1 - chapter)),
          }, hit?.why ?? 'Your story is short, so all of it was read')
          if (talking && s.html) pages.push({ piece: `scene:${s.id}`, chapter: i + 1, scene: s.id, how: 'full' })
        }))
    }
    ranked
      .filter(({ chunk: c }) => !(short && c.kind === 'prose'))
      // Already there in another form.
      .filter(({ chunk: c }) => !(c.kind === 'summary' && sent.has('summaries') && !aim.chapters.includes(c.chapter!)))
      .filter(({ chunk: c }) => !(c.kind === 'bond' && sent.has('bonds') && c.who.every(w => present.includes(w))))
      .filter(({ chunk: c }) => !told.has(c.id) && !((c.kind === 'plan' || c.kind === 'secret') && need.job === 'plan'))
      .filter(({ chunk: c }) => !(c.kind === 'decision' && sent.has('decisions') && c.status === 'canon'))
      .filter(({ chunk: c }) => ![`who-${c.source}`, `lore-${c.source}`].some(id => sent.has(id)))
      .filter(({ chunk: c }) => !(c.kind === 'fact' && c.who.some(w => sent.has(`who-${w}`) && near.has(w)) && c.status === 'canon'))
      .filter(({ chunk: c }) => !((c.kind === 'secret' && off.includes('intents')) || (c.kind === 'plan' && off.includes('plan'))))
      .sort((a, b) => ordered(a.chunk) - ordered(b.chunk))
      .forEach(({ chunk: c, score, why }) =>
        add({
          id: c.id, name: heading(project, c), tier: 'found', score: score * 0.93,
          text: (c.kind === 'plan' || c.kind === 'secret') && c.status === 'canon' ? warning(project, c, chapter, present) : c.body,
          ...(words(c.body).length > 120 && { brief: firstWords(c.body, 60).trim() + '…' }),
        }, why))
    ranked.filter(r => r.chunk.kind === 'prose' && !short).forEach(({ chunk: c }) => pages.push({ piece: c.id, chapter: c.chapter!, how: 'full' }))
  }
  if (depth.books && !off.includes(PASSAGES))
    for (const one of books) {
      await ready(one.book)
      rankBook(one, project, need, depth, people)
        .filter(({ chunk: c }) => !(c.kind === 'summary' && pieces.some(p => p.id === `summaries:${one.book.id}`)))
        .sort((a, b) => ordered(a.chunk) - ordered(b.chunk))
        .forEach(({ chunk: c, score, why }) =>
          add({
            id: `${one.book.id}/${c.id}`.slice(0, 200), name: bookHeading(one, c).slice(0, 400), tier: 'found', score: score * 0.75, text: c.body,
            ...(words(c.body).length > 120 && { brief: firstWords(c.body, 60).trim() + '…' }),
          }, why))
    }
  return { pieces: pieces.slice(0, 300), whole: memory.letters, why, pages }
}
