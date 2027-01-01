import { emptyProject } from '@/data'
import { freeId } from '@/store/sync'
import type { Finding, Kept, Review } from '@/review/types'
import { aiList, type Made } from './ais'
import { cleanHtml } from './prose'
import { chaptersOf, countWords, scenesOf, toPlain, uid } from './text'
import type {
  Chapter,
  Checked,
  Decision,
  Entity,
  Excerpt,
  Fact,
  Follows,
  Intent,
  Issue,
  Knower,
  Layer,
  Learned,
  NoteUpdate,
  Origin,
  Overview,
  Part,
  Plan,
  Project,
  Recalled,
  Relationship,
  Rule,
  Ruling,
  Scene,
  SceneTime,
  Snapshot,
  Spot,
  StateTrack,
  StoryEvent,
  StyleBible,
  Thread,
} from './types'

/**
 * Brings a story back from its full copy. The file may be damaged, older than this app or made
 * to do harm, so nothing in it is taken as it is: every field is read by name, and anything
 * without a reader here is left behind.
 */

/** Something wrong with the file, in words for the writer. */
export class BadCopy extends Error {
  name = 'BadCopy'
}

const NOT_A_COPY =
  'That isn’t a full copy of a story. Look for a file whose name ends in “full-copy.json”.'
const DAMAGED = 'That full copy is damaged, so I left it alone. Try another copy if you have one.'

/** Reads one value. Undefined when it can't be used. */
type Read<T> = (value: unknown) => T | undefined
/** What to do with every field of a T. Adding a field to a type fails here until it has a reader. */
type Fields<T> = {
  [K in keyof T]-?: object extends Pick<T, K> ? Read<T[K]> : Read<T[K]> & { must: true }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Names every object already answers to. As the key of a record, they reach into its insides. */
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype'])

const text: Read<string> = v => (typeof v === 'string' ? v : undefined)
const yes: Read<boolean> = v => (typeof v === 'boolean' ? v : undefined)
const number: Read<number> = v => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const count: Read<number> = v => (number(v) !== undefined && (v as number) >= 0 ? (v as number) : undefined)
const html: Read<string> = v => (typeof v === 'string' ? cleanHtml(v) : undefined)
/** A made-up id for something that lost its own. */
const id = (prefix: string) => or(v => (text(v) && !UNSAFE.has(v as string) ? (v as string) : undefined), () => uid(prefix))
const one =
  <T extends string>(...allowed: T[]): Read<T> =>
  v =>
    allowed.find(a => a === v)

/** A field that is always there, filled in when the copy lacks it. */
function or<T>(read: Read<T>, fallback: T | (() => T)): Read<T> & { must: true } {
  const get = (v: unknown) =>
    read(v) ?? (typeof fallback === 'function' ? (fallback as () => T)() : fallback)
  return Object.assign(get, { must: true as const })
}
const words = or(text, '')

/** Every usable one. Undefined when there is no list at all. */
const maybeList =
  <T>(read: Read<T>): Read<T[]> =>
  v =>
    Array.isArray(v) ? v.map(read).filter((item): item is T & {} => item !== undefined) : undefined
const list = <T>(read: Read<T>) => or<T[]>(maybeList(read), () => [])

/** Two with one id would be taken for each other, so the second gets a new one. */
const apart = <T extends { id: string }>(items: T[], prefix: string) => {
  const seen = new Set<string>()
  for (const item of items) {
    if (seen.has(item.id)) item.id = uid(prefix)
    seen.add(item.id)
  }
  return items
}
const maybeRecords =
  <T extends { id: string }>(read: Read<T>, prefix: string): Read<T[]> =>
  v => {
    const found = maybeList(read)(v)
    return found && apart(found, prefix)
  }
const records = <T extends { id: string }>(read: Read<T>, prefix: string) =>
  or<T[]>(maybeRecords(read, prefix), () => [])

const record =
  <T>(fields: Fields<T>): Read<T> =>
  v => {
    if (!isObject(v)) return undefined
    const out: Record<string, unknown> = {}
    // In the order of the copy, so a story comes back exactly as it left.
    const names = [...new Set([...Object.keys(v), ...Object.keys(fields)])]
    for (const name of names) {
      if (!Object.hasOwn(fields, name)) continue
      const value = fields[name as keyof T](Object.hasOwn(v, name) ? v[name] : undefined)
      if (value !== undefined) out[name] = value
    }
    return out as T
  }

const map =
  <T>(read: Read<T>): Read<Record<string, T>> =>
  v =>
    isObject(v)
      ? Object.fromEntries(
          Object.entries(v).flatMap(([key, item]) => {
            const found = UNSAFE.has(key) ? undefined : read(item)
            return found === undefined ? [] : [[key, found]]
          }),
        )
      : undefined

const names = list(text)
const made: Read<Made> = v => {
  if (!isObject(v)) return undefined
  const provider = aiList.find(a => a.id === v.provider)?.id
  return provider && typeof v.model === 'string' ? { provider, model: v.model } : undefined
}
const stand = one('after', 'before', 'both')
const standing = one('confirmed', 'proposed', 'rejected')

/** What no story can do without. Guessing at these could lose writing without a word about it. */
const all =
  <T>(read: Read<T>): Read<T[]> & { must: true } =>
    Object.assign(
      (v: unknown) => {
        if (!Array.isArray(v) || !v.every(isObject)) throw new BadCopy(DAMAGED)
        return v.map(item => read(item)!)
      },
      { must: true as const },
    )

const sceneTime = record<SceneTime>({ is: or(one('now', 'past', 'before', 'after', 'same'), 'now'), of: text })
const scene = record<Scene>({
  id: id('scene'),
  title: words,
  html: Object.assign(
    (v: unknown) => {
      if (v !== undefined && typeof v !== 'string') throw new BadCopy(DAMAGED)
      return cleanHtml(v ?? '')
    },
    { must: true as const },
  ),
  // Counted below when it is missing.
  words: or(count, -1),
  place: words,
  who: names,
  when: words,
  status: or(one('outline', 'drafting', 'done'), 'drafting'),
  time: v => {
    const time = sceneTime(v)
    return time && one('now', 'past', 'before', 'after', 'same')((v as SceneTime).is) ? time : undefined
  },
})
const chapter = record<Chapter>({
  id: id('chapter'),
  title: or(text, 'Untitled chapter'),
  summary: words,
  summaryOf: text,
  goal: or(count, 2400),
  archived: yes,
  past: yes,
  held: maybeList(text),
  scenes: all(scene),
})
const part = record<Part>({
  id: id('part'),
  title: or(text, 'Part one'),
  chapters: all(chapter),
})

const layer = record<Layer>({
  book: words,
  title: words,
  way: or(stand, 'after'),
  id: words,
  name: words,
  aliases: names,
  role: words,
  summary: words,
  traits: names,
  past: text,
  wants: text,
  speech: text,
  bonds: names,
  known: names,
})
const learned = record<Learned>({ text: words, chapter: or(count, 1), wrong: yes, belief: yes, until: count })
/** Only a picture held in the copy itself. One from the web would tell its owner when the story is opened. */
const ART = /^data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const picture = (v: unknown) => (typeof v === 'string' && ART.test(v) ? v : undefined)

const entity = record<Entity>({
  portrait: picture,
  id: id('entry'),
  kind: or(one('character', 'location', 'item', 'faction', 'lore'), 'character'),
  name: or(text, 'No name'),
  aliases: names,
  role: words,
  summary: words,
  past: text,
  wants: text,
  speech: text,
  values: text,
  fears: text,
  triggers: text,
  pressure: text,
  hides: text,
  humour: text,
  traits: names,
  appears: list(number),
  now: text,
  mood: text,
  tracks: maybeList(
    record<StateTrack>({
      label: words,
      points: list(
        record<StateTrack['points'][number]>({
          chapter: or(count, 1),
          level: or(number, 0),
          word: words,
          note: words,
        }),
      ),
    }),
  ),
  knows: maybeList(text),
  unaware: maybeList(text),
  learns: maybeList(learned),
  arc: maybeList(
    record<NonNullable<Entity['arc']>[number]>({ stage: words, chapter: or(count, 1), text: words }),
  ),
  relationships: maybeList(record<Relationship>({ to: words, verb: words, since: words })),
  from: maybeList(layer),
  ai: made,
})
const fact = record<Fact>({
  id: id('fact'),
  entity: words,
  text: words,
  status: or(one('canon', 'proposed', 'draft', 'conflict', 'retconned'), 'proposed'),
  scene: words,
  quote: words,
  confidence: or(number, 1),
  rumour: yes,
})
const excerpt = or(
  record<Excerpt>({ scene: words, before: words, mark: words, after: words }),
  () => ({ scene: '', before: '', mark: '', after: '' }),
)
const noteUpdate = record<NoteUpdate>({
  id: id('update'),
  who: words,
  why: words,
  excerpt,
  // Read again, piece by piece, by what carries it out.
  ask: v => (isObject(v) ? v : undefined),
  learns: learned,
  ai: made,
})
const issue = record<Issue>({
  id: id('issue'),
  kind: or(one('World rule', 'Character', 'Knowledge', 'Location', 'Timeline', 'Object'), 'Character'),
  title: words,
  why: words,
  earlier: excerpt,
  now: excerpt,
  note: record<NonNullable<Issue['note']>>({ id: words, name: words }),
  canon: words,
  fix: words,
  status: or(one('open', 'ignored', 'intentional', 'canon-updated', 'fixed'), 'open'),
  ai: made,
})
const spot = record<Spot>({ scene: words, quote: text })
const thread = record<Thread>({
  id: id('thread'),
  name: words,
  question: words,
  status: or(one('active', 'unresolved', 'dormant', 'resolved'), 'active'),
  beats: list(record<Thread['beats'][number]>({ chapter: or(count, 1), text: words })),
  payoff: count,
  unclear: yes,
  planted: spot,
  touched: maybeList(spot),
  paid: spot,
  note: words,
  ai: made,
})
const review = record<Review>({
  read: or(map(text), () => ({})),
  facts: records(record<Kept>({ id: id('fact'), text: words, scene: words, quote: words, open: yes, closed: text }), 'fact'),
  findings: records(
    record<Finding>({
      id: id('finding'),
      area: or(one('voice', 'dialogue', 'plot', 'telling', 'pacing'), 'plot'),
      kind: or(one('mistake', 'craft', 'taste', 'good'), 'taste'),
      text: words,
      at: excerpt,
      against: v => (isObject(v) ? excerpt(v) : undefined),
      loose: yes,
      who: text,
      idea: text,
      status: or(one('open', 'meant', 'ignored', 'gone'), 'open'),
      ai: made,
    }),
    'finding',
  ),
  meant: names,
  finished: yes,
  at: count,
  lost: count,
  ai: made,
})
const event = record<StoryEvent>({
  id: id('event'),
  title: words,
  detail: words,
  year: number,
  season: one('Winter', 'Spring', 'Summer', 'Autumn'),
  day: words,
  chapter: or(count, 1),
  who: names,
  place: words,
  because: text,
  ai: made,
})
const snapshot = record<Snapshot>({
  id: id('snap'),
  scene: words,
  at: or(count, 0),
  label: words,
  by: or(one('you', 'ai'), 'you'),
  ai: made,
  html: or(html, ''),
})
const plan = record<Plan>({
  id: id('plan'),
  text: words,
  chapter: count,
  kind: one('event', 'death', 'twist', 'secret', 'foreshadowing', 'outline'),
  status: standing,
  who: maybeList(text),
  reveal: count,
  knows: maybeList(record<Knower>({ who: words, from: count })),
  why: text,
})
const origin = record<Origin>({
  import: words,
  proposal: words,
  doc: words,
  section: words,
  quote: text,
  talk: text,
  message: text,
  at: count,
  as: one('canon', 'explanation', 'correction', 'idea', 'hypothesis', 'belief', 'rumour', 'mystery', 'decision'),
  was: map<string | string[] | number>(v => text(v) ?? number(v) ?? maybeList(text)(v)),
  why: one('changed', 'lied', 'corrected'),
})
const recalled = record<Recalled>({
  id: id('talk'),
  who: words,
  at: or(count, 0),
  scene: words,
  lines: list(record<Recalled['lines'][number]>({ from: or(one('you', 'them'), 'you'), text: words })),
})
const follows = record<Follows>({
  book: words,
  title: words,
  way: or(stand, 'after'),
  rest: map(stand),
  apart: maybeList(text),
})

const blank = emptyProject('', '', '', 0)
const project = record<Project>({
  id: words,
  title: or(text, 'Untitled story'),
  binned: count,
  genre: words,
  author: text,
  art: picture,
  target: or(count, blank.target),
  planned: or(count, blank.planned),
  dailyGoal: or(count, blank.dailyGoal),
  days: map(count),
  due: v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined),
  editedAt: or(count, Date.now),
  current: words,
  parts: all(part),
  entities: records(entity, 'entry'),
  facts: records(fact, 'fact'),
  issues: records(issue, 'issue'),
  checked: record<Checked>({ at: or(count, 0), stamp: words, read: map(text), known: maybeList(record<NonNullable<Checked['known']>[number]>({ text: words, scene: words, quote: words })), lost: count, ai: made }),
  threads: records(thread, 'thread'),
  events: records(event, 'event'),
  snapshots: records(snapshot, 'snap'),
  style: or(
    record<StyleBible>({
      pov: or(text, blank.style.pov),
      tense: or(text, blank.style.tense),
      tone: names,
      dialogue: or(text, blank.style.dialogue),
      description: or(text, blank.style.description),
      exposition: or(text, blank.style.exposition),
      sentence: or(number, blank.style.sentence),
      sample: words,
    }),
    () => ({ ...blank.style }),
  ),
  rules: records(record<Rule>({ id: id('rule'), text: words, on: or(yes, true) }), 'rule'),
  intents: records(record<Intent>({ id: id('intent'), text: words, until: count, about: words }), 'intent'),
  decisions: records(
    record<Decision>({ id: id('decision'), text: words, reason: words, date: words, status: standing }),
    'decision',
  ),
  overview: record<Overview>({
    premise: text,
    themes: text,
    conflicts: text,
    direction: text,
    ending: text,
  }),
  plans: maybeRecords(plan, 'plan'),
  follows: v => {
    const link = follows(v)
    return link?.book ? link : undefined
  },
  origins: map(list(origin)),
  recalled: maybeList(recalled),
  leave: maybeList(record<{ scene: string; text: string }>({ scene: words, text: words })),
  noticed: map(text),
  updates: maybeRecords(noteUpdate, 'update'),
  unwanted: maybeList(text),
  summaries: one('auto', 'off'),
  reading: one('auto', 'off'),
  rulings: maybeRecords(record<Ruling>({
    id: id('ruling'), item: words, text: words, says: or(one('right', 'wrong', 'knows', 'unaware'), 'right'), who: text, from: text,
  }), 'ruling'),
  review,
})

/** More than any story needs, and still quick to read. */
const MOST = 60_000_000

/** Reads a full copy. Throws a BadCopy, with words for the writer, when it isn't one. */
export function readCopy(source: string): Project {
  if (source.length > MOST) throw new BadCopy('That file is too big to be a full copy of a story.')
  let data: unknown
  try {
    data = JSON.parse(source)
  } catch {
    throw new BadCopy(
      source.trimStart().startsWith('{') ? DAMAGED : NOT_A_COPY,
    )
  }
  if (!isObject(data)) throw new BadCopy(NOT_A_COPY)
  if (!Object.hasOwn(data, 'parts'))
    throw new BadCopy(
      Object.hasOwn(data, 'entries') && Object.hasOwn(data, 'threads')
        ? 'That file has only the notes of a story. To bring a story back, choose its full copy.'
        : NOT_A_COPY,
    )
  const story = project(data)!

  // Scenes and chapters are looked up across the whole story, so no two may share an id.
  const chapters = apart(story.parts, 'part').flatMap(p => p.chapters)
  for (const c of chapters)
    if (!c.scenes.length) c.scenes.push(scene({ title: 'Scene 1', status: 'outline' })!)
  const scenes = apart(chapters, 'chapter').flatMap(c => c.scenes)
  for (const s of apart(scenes, 'scene')) if (s.words < 0) s.words = countWords(toPlain(s.html))
  if (!scenesOf(story).length) {
    // Every chapter may have been put away. The writing is still there.
    if (!chapters.length) throw new BadCopy(DAMAGED)
    delete chapters[0].archived
  }
  if (!scenesOf(story).some(s => s.id === story.current)) story.current = chaptersOf(story)[0].scenes[0].id
  return story
}

/** Ids end up in addresses, so an odd one is made from the title instead. */
const PLAIN_ID = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,99}$/u
const slug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .slice(0, 60)
    .replace(/^-|-$/g, '') || 'restored'

/** The copy as a story of its own. One that is already here always keeps its place. */
export function asNew(copy: Project, stories: Record<string, Project>): Project {
  const wanted = PLAIN_ID.test(copy.id) ? copy.id : slug(copy.title)
  // `in` also sees the names every object has, which can't be used either.
  const id = freeId(wanted, taken => taken in stories)
  const story = { ...copy, id }
  // Someone who brings a story in doesn't want it in the bin.
  delete story.binned
  // A story can't come after itself.
  if (story.follows?.book === id) delete story.follows
  return story
}
