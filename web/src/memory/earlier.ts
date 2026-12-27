import { relatedBooks, wayTo, type Related } from '@/store/series'
import { alike } from '@/store/sync'
import { nameTest } from '@/utils/names'
import { chaptersOf, firstName, toParagraphs } from '@/utils/text'
import type { Entity, Follows, Layer, Project, Scene } from '@/utils/types'
import { gently, namesFor, RUMOUR } from './chunks'

/**
 * Books that belong together. Finds which book a new one may continue, and brings its people, places and things along
 * once they are mentioned. Needs no AI. The other book is only ever read.
 */

type Books = Record<string, Project>
export const keyOf = (book: string, id: string) => `${book}/${id}`

const MOST_KNOWN = 10
const short = (text: string) => (text.length > 240 ? `${text.slice(0, text.lastIndexOf(' ', 239))}…` : text)

/** What a book says about someone, and what the books before it said. */
export function layersOf(book: Project, e: Entity, follows: Follows): Layer[] {
  const nameOf = (id: string) => book.entities.find(o => o.id === id)?.name
  const known = [
    ...(book.plans ?? [])
      // What readers may never learn isn't common knowledge in the next book either.
      .filter(p => p.who?.includes(e.id) && (p.status ?? 'confirmed') === 'confirmed' && p.reveal !== 0 &&
        ['death', 'twist', 'event'].includes(p.kind ?? 'event'))
      .sort((a, b) => Number(b.kind === 'death') - Number(a.kind === 'death'))
      .map(p => p.text),
    ...book.facts.filter(f => f.entity === e.id && f.status === 'canon').map(f => `${f.rumour ? RUMOUR : ''}${f.text}`),
    ...book.events.filter(v => v.who.includes(e.id)).map(v => [v.title, v.detail].filter(Boolean).join(': ')),
    ...(e.arc ?? []).map(a => a.text),
  ]
  const own: Layer = {
    book: book.id, title: book.title, way: wayTo(follows, book.id), id: e.id, name: e.name, aliases: e.aliases, role: e.role, summary: e.summary,
    traits: e.traits,
    ...(e.past && { past: e.past }), ...(e.wants && { wants: e.wants }), ...(e.speech && { speech: e.speech }),
    bonds: (e.relationships ?? []).flatMap(r => { const to = nameOf(r.to); return to ? [`${r.verb} ${to}`] : [] }),
    known: [...new Set(known.map(short))].slice(0, MOST_KNOWN),
  }
  return [own, ...(e.from ?? []).map(l => ({ ...l, way: wayTo(follows, l.book) }))]
}

const lower = (names: string[]) => names.map(n => n.toLowerCase())
const person = (e: Entity) => e.kind === 'character'
/** Everything someone is called in full, here and in other books. */
const fullNames = (e: Entity) => lower([e.name, ...e.aliases, ...(e.from ?? []).flatMap(l => [l.name, ...l.aliases])])

/** First names that only one person in a book has. */
function lone(entities: Entity[]) {
  const times = new Map<string, number>()
  entities.filter(person).forEach(e => {
    const first = firstName(e.name).toLowerCase()
    times.set(first, (times.get(first) ?? 0) + 1)
  })
  return new Set([...times].filter(([, n]) => n === 1).map(([first]) => first))
}

/** Says whether two entries of different books can be the same one: “Wren” and “Wren Abbot”, but not two surnames. */
function matcher(mine: Entity[], theirs: Entity[]) {
  const [ours, others] = [lone(mine), lone(theirs)]
  return (a: Entity, b: Entity) => {
    const names = fullNames(b)
    if (fullNames(a).some(n => names.includes(n))) return true
    if (!person(a) || !person(b)) return false
    const [one, two] = [firstName(a.name).toLowerCase(), firstName(b.name).toLowerCase()]
    const bare = one === a.name.toLowerCase() || two === b.name.toLowerCase()
    return one === two && bare && ours.has(one) && others.has(two)
  }
}

/** Names that are also words, and often start a sentence. */
const WORDS = new Set('will may mark rose grace hope faith joy art bill frank dawn summer autumn hunter chance miles drew pat sue rich'.split(' '))
const texts = new WeakMap<Scene, string>()
const mentions = new WeakMap<Scene, Map<string, boolean>>()

function textOf(scene: Scene) {
  let text = texts.get(scene)
  if (text === undefined) texts.set(scene, (text = toParagraphs(scene.html).join('\n')))
  return text
}

/** Whether a scene names someone. An ordinary word only counts where its capital has to mean a name. */
function isNamed(scene: Scene, e: Entity, names: string[]) {
  const key = `${person(e)} ${names.join('|')}`
  const kept = mentions.get(scene) ?? new Map<string, boolean>()
  mentions.set(scene, kept)
  let answer = kept.get(key)
  if (answer === undefined) {
    const text = textOf(scene)
    answer = names.some(name => {
      const { source } = nameTest([name])
      if (name.includes(' ')) return new RegExp(source, person(e) ? 'u' : 'iu').test(text)
      const word = name.toLowerCase()
      const ordinary = WORDS.has(word) || (word !== name && nameTest([word]).test(text))
      return new RegExp(ordinary ? `(?<=[\\p{L},;] )${source}` : source, 'u').test(text)
    })
    kept.set(key, answer)
  }
  return answer
}

/** Brings what the other books say up to date. What a deleted book said stays as it was. */
function refreshed(from: Layer[], follows: Follows, related: Related[]): Layer[] {
  const live = (l: Layer) => {
    const book = related.find(r => r.book.id === l.book)?.book
    const entity = book?.entities.find(e => e.id === l.id)
    return book && entity && layersOf(book, entity, follows)
  }
  const layers = new Map<string, Layer>()
  const add = (l: Layer) => {
    if (layers.has(l.book)) return
    const now = live(l)
    layers.set(l.book, now ? now[0] : { ...l, way: wayTo(follows, l.book) })
    now?.slice(1).forEach(add)
  }
  from.forEach(add)
  const place = (l: Layer) => related.findIndex(r => r.book.id === l.book) + 1 || Infinity
  return [...layers.values()].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)))
}

/** Pairs that were told apart, here or in a book further back. */
const apartIn = (project: Project, related: Related[]) =>
  new Set([project, ...related.map(r => r.book)].flatMap(p => p.follows?.apart ?? []))

/** Entries that are already here learn what the other books say about them. */
function matched(project: Project, start: Entity[], related: Related[]): Entity[] {
  const follows = project.follows!
  const apart = apartIn(project, related)
  const entities = start.map(e => (e.from ? { ...e, from: refreshed(e.from, follows, related) } : e))
  const taken = new Set(entities.flatMap(e => (e.from ?? []).map(l => keyOf(l.book, l.id))))
  for (const { book } of related) {
    const same = matcher(entities, book.entities)
    for (const theirs of book.entities) {
      if (taken.has(keyOf(book.id, theirs.id)) || apart.has(keyOf(book.id, theirs.id))) continue
      const i = entities.findIndex(e => !e.from?.some(l => l.book === book.id) && same(e, theirs))
      if (i < 0) continue
      const from = refreshed([...(entities[i].from ?? []), ...layersOf(book, theirs, follows)], follows, related)
      from.forEach(l => taken.add(keyOf(l.book, l.id)))
      // The other book was looked after by its writer. This one may only have guessed that a town is a person.
      entities[i] = { ...entities[i], ...(!entities[i].from && { kind: theirs.kind }), from }
    }
  }
  return entities.map((e, i) => (start[i] !== e && alike(start[i], e) ? start[i] : e))
}

/** Who from the other books isn't here yet, and the names that would give them away. */
function missing(project: Project, entities: Entity[], related: Related[]) {
  const known = new Set(entities.flatMap(e => (e.from ?? []).map(l => keyOf(l.book, l.id))))
  const apart = apartIn(project, related)
  // A name that belongs to someone here can't announce someone else.
  const held = new Set(lower(entities.flatMap(namesFor)))
  const found: { book: Project; entity: Entity; names: string[] }[] = []
  for (const { book } of related) {
    const alone = lone(book.entities)
    for (const entity of book.entities) {
      const key = keyOf(book.id, entity.id)
      if (known.has(key)) continue
      const all = lower([entity.name, ...entity.aliases])
      const names = namesFor(entity).filter(n => {
        const name = n.toLowerCase()
        return !held.has(name) && (all.includes(name) || alone.has(name))
      })
      // Whoever is nearer comes first, and brings along what the books before said.
      ;[key, ...(entity.from ?? []).map(l => keyOf(l.book, l.id))].forEach(k => known.add(k))
      if (names.length && !apart.has(key)) found.push({ book, entity, names })
      namesFor(entity).forEach(n => held.add(n.toLowerCase()))
    }
  }
  return found
}

export interface Carried {
  entities: Entity[]
  /** Who was found in which scene. */
  seen: Record<string, string[]>
}

/** The entries of a book after a look at its related books, or null when nothing changes. */
export function carry(project: Project, books: Books): Carried | null {
  const related = relatedBooks(project, books)
  if (!related.length) return null
  let entities = matched(project, project.entities, related)
  const known = entities.length
  const seen: Carried['seen'] = {}
  const chapters = chaptersOf(project)
  for (const { book, entity, names } of missing(project, entities, related)) {
    const scenes = chapters.flatMap((c, i) => c.scenes.filter(s => isNamed(s, entity, names)).map(s => ({ id: s.id, chapter: i + 1 })))
    if (!scenes.length) continue
    // The same id on every device, or two of them would each add their own.
    let { id } = entity
    for (let n = 2; entities.some(e => e.id === id); n++) id = `${entity.id}-${n}`
    entities.push({
      id, kind: entity.kind, name: entity.name, aliases: [], role: '', summary: '', traits: [],
      appears: [...new Set(scenes.map(s => s.chapter))], from: layersOf(book, entity, project.follows!),
    })
    if (person(entity)) scenes.forEach(s => (seen[s.id] ??= []).push(id))
  }
  // Whoever joined may be in a book further back too.
  if (entities.length > known) entities = matched(project, entities, related)
  const same = entities.length === project.entities.length && entities.every((e, i) => e === project.entities[i])
  return same ? null : { entities, seen }
}

/** Does the slow part of `carry`, reading the pages, without holding up the writer. */
export async function readAhead(project: Project, books: Books) {
  const related = relatedBooks(project, books)
  if (!related.length) return
  const wanted = missing(project, matched(project, project.entities, related), related)
  await gently(
    chaptersOf(project).flatMap(c => c.scenes).flatMap(scene => wanted.map(w => ({ scene, ...w }))),
    ({ scene, entity, names }) => isNamed(scene, entity, names),
  )
}

export interface Guess {
  book: Project
  /** Who and what both books have, people first. */
  names: string[]
}

/** The book that a new one most likely belongs with, going by the names they share. */
export function guessBook(title: string, entities: Entity[], books: Books): Guess | undefined {
  const candidates = Object.values(books)
    // The same book, brought in again.
    .filter(b => b.title.trim().toLowerCase() !== title.trim().toLowerCase())
    .map(book => {
      const same = matcher(entities, book.entities)
      const shared = book.entities.filter(o => entities.some(e => same(e, o))).sort((a, b) => Number(person(b)) - Number(person(a)))
      // One John proves nothing, but one John Hale does.
      const sure = shared.some(o => person(o) && o.name.includes(' ') && entities.some(e => fullNames(e).includes(o.name.toLowerCase())))
      return { book, shared, sure, names: shared.map(e => e.name) }
    })
    .filter(c => c.shared.length)
  const best = candidates
    // Many books are set in London. Its people are what makes a book the same world.
    .filter(({ shared, sure }) => sure || (shared.some(person) && shared.length > 1) || shared.length > 3)
    .sort((a, b) => b.names.length - a.names.length || b.book.editedAt - a.book.editedAt)[0]
  if (!best) return
  // Of a series, the last one, which leads to all the others.
  const length = (book: Project) => relatedBooks(book, books).length
  const last = Object.values(books)
    .filter(b => b.title.trim().toLowerCase() !== title.trim().toLowerCase() && relatedBooks(b, books).some(r => r.book.id === best.book.id))
    .sort((a, b) => length(b) - length(a))[0]
  return { book: last ?? best.book, names: best.names }
}

/** Entries of another book that share a name with something the writer said doesn't belong here. */
export const apartFrom = (book: Project, entities: Entity[], dropped: string[]) => {
  const gone = entities.filter(e => dropped.includes(e.name))
  const same = matcher(entities, book.entities)
  return book.entities.filter(o => gone.some(e => same(e, o))).map(o => keyOf(book.id, o.id))
}
