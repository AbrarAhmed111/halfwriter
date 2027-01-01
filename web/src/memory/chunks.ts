import { sideOf } from '@/store/series'
import { NATURE } from '@/utils/nature'
import { dateOf } from '@/utils/events'
import { nameTest } from '@/utils/names'
import { chaptersOf, firstName, locate, toParagraphs, writtenChapters } from '@/utils/text'
import type { Entity, EntityKind, Knower, Layer, Project, Scene, Talk, StoryEvent } from '@/utils/types'

export type ChunkKind =
  | 'prose' | 'summary' | 'person' | 'place' | 'thing' | 'group' | 'rule' | 'fact' | 'bond'
  | 'event' | 'plan' | 'secret' | 'question' | 'decision' | 'style' | 'overview' | 'talk'

/** written: on the page. canon: the author's word. The rest are ideas, and never treated as true. */
export type ChunkStatus = 'written' | 'canon' | 'proposed' | 'rejected' | 'talk'

/** One thing a story knows, small enough to be found and sent on its own. */
export interface Chunk {
  id: string
  kind: ChunkKind
  /** The scene, entry, plan or talk it came from. */
  source: string
  title: string
  body: string
  chapter?: number
  scene?: string
  /** Paragraphs of the scene, counted from 1. */
  first?: number
  last?: number
  /** Entries it names. */
  who: string[]
  status: ChunkStatus
  /** Readers learn it in this chapter. 0 is never. Undefined means it is no secret. */
  reveal?: number
  knows: Knower[]
  /** Only a secret in chapters set before the other book. */
  pastOnly?: boolean
  /** Changes when anything above does. */
  stamp: string
}

export interface Link {
  from: string
  to: string
  kind: string
  note: string
}

export interface Memory {
  chunks: Chunk[]
  links: Link[]
  byId: Map<string, Chunk>
  /** Letters in everything the story knows, to say how much of it a request left out. */
  letters: number
}

/** A short name for a text. Two texts sharing one is a one in billions chance. */
export function stampOf(text: string) {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

const stamps = new WeakMap<Pick<Scene, 'html'>, string>()
/** Changes with the words of a scene. How they look doesn't count: an AI never sees that, so it has no reason to read again. */
export function wordsStamp(scene: Pick<Scene, 'html'>) {
  let stamp = stamps.get(scene)
  if (!stamp) stamps.set(scene, (stamp = stampOf(toParagraphs(scene.html).join('\n'))))
  return stamp
}

/** Whether a scene still reads as it did. Older stamps were made of the page with its looks, and still count. */
export const isSame = (stamp: string | undefined, scene: Pick<Scene, 'html'>) =>
  Boolean(stamp) && (stamp === wordsStamp(scene) || stamp === stampOf(scene.html))

const wordsIn = (text: string) => text.split(/\s+/).length
const spoken = (text: string) => /^[“"‘—–-]/.test(text)
const BREAK = /^\W*(?:[*#~•·—–-]\s*){1,5}$/

/** Words a piece of prose aims for, and the most it may hold. */
const AIM = 180
const MOST = 320

const LITTLE = new Set('the and a an of to in on at for with from by it its he she his her they them was were is are had has have that this but not as be been so then there when what who into out up down over'.split(' '))
const contentOf = (text: string) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{N}’']+/gu) ?? []).filter(w => w.length > 2 && !LITTLE.has(w)))

/**
 * Groups paragraphs into pieces that hold together. A piece ends where the subject changes: at a break in the
 * scene, or near the aimed length where two paragraphs share the fewest words. It never ends inside a
 * conversation if there is a better place. Paragraphs are never cut.
 */
export function splitProse(paragraphs: string[]): { first: number; last: number }[] {
  const pieces: { first: number; last: number }[] = []
  const sizes = paragraphs.map(wordsIn)
  let start = 0
  while (start < paragraphs.length) {
    if (BREAK.test(paragraphs[start])) {
      start++
      continue
    }
    let size = 0
    let end = start
    let best = -1
    let bestCost = Infinity
    for (; end < paragraphs.length && !BREAK.test(paragraphs[end]); end++) {
      if (size && size + sizes[end] > MOST) break
      size += sizes[end]
      const next = paragraphs[end + 1]
      if (size < AIM * 0.6 || !next || BREAK.test(next)) continue
      const here = contentOf(paragraphs[end])
      const there = contentOf(next)
      const shared = [...there].filter(w => here.has(w)).length / Math.max(1, Math.min(here.size, there.size))
      const talking = spoken(paragraphs[end]) && spoken(next) ? 0.6 : 0
      const cost = shared + talking + Math.abs(size - AIM) / AIM
      if (cost < bestCost) [best, bestCost] = [end, cost]
    }
    const rest = sizes.slice(start, end).reduce((sum, n) => sum + n, 0)
    const whole = (end === paragraphs.length || BREAK.test(paragraphs[end])) && rest <= AIM * 1.4
    const last = whole || best < 0 ? end - 1 : best
    pieces.push({ first: start, last })
    start = last + 1
  }
  return pieces
}

const seal = (chunk: Omit<Chunk, 'stamp'>): Chunk => {
  const { id: _, ...told } = chunk
  return { ...chunk, stamp: stampOf(JSON.stringify(told)) }
}

/** Who a text names. */
export function namedIn(entities: Entity[], text: string) {
  return entities.filter(e => testOf(e).test(text)).map(e => e.id)
}

/** Not names by themselves: “the” in “The Old Man”. */
const NOT_A_NAME = /^(?:the|a|an|my|our|old|young|big|little|mr|mrs|ms|miss|aunt|uncle|sister|brother|father|mother|saint|st|van|von|de)\.?$/i

/** The names someone goes by. The page says John long before the notes list it as another name of John Hale. */
export const namesFor = (e: Entity) => {
  const first = e.kind === 'character' ? firstName(e.name) : ''
  const elsewhere = (e.from ?? []).flatMap(l => [l.name, ...l.aliases])
  return [...new Set([e.name, ...e.aliases, ...elsewhere, ...(first.length > 1 && !NOT_A_NAME.test(first) ? [first] : [])])]
    .filter(n => n.trim())
}

const tests = new WeakMap<Entity, RegExp>()
function testOf(e: Entity) {
  let test = tests.get(e)
  // “Silver Ring” in the notes is often “the silver ring” on the page, but Will is not “will”.
  if (!test) {
    const names = namesFor(e)
    const { source } = nameTest(names.length ? names : ['\u0000'])
    tests.set(e, (test = new RegExp(source, e.kind === 'character' ? 'u' : 'iu')))
  }
  return test
}

/** Where a text first names someone or something. */
export function firstNamed(e: Entity, text: string) {
  const found = testOf(e).exec(text)
  return found && { at: found.index, name: found[0] }
}

const proseCache = new WeakMap<Scene, { entities: Entity[]; chapter: number; chunks: Chunk[] }>()

function proseOf(scene: Scene, chapter: number, entities: Entity[]): Chunk[] {
  const kept = proseCache.get(scene)
  if (kept && kept.entities === entities && kept.chapter === chapter) return kept.chunks
  const paragraphs = toParagraphs(scene.html)
  const here = new Set(namedIn(entities, paragraphs.join('\n')))
  const cast = entities.filter(e => here.has(e.id))
  const seen = new Map<string, number>()
  const chunks = splitProse(paragraphs).map(({ first, last }) => {
    const body = paragraphs.slice(first, last + 1).join('\n')
    // Named after its words, so an edit renames only what it touched.
    const name = `${scene.id}:${stampOf(body)}`
    const again = seen.get(name) ?? 0
    seen.set(name, again + 1)
    return seal({
      id: again ? `${name}-${again + 1}` : name,
      kind: 'prose',
      source: scene.id,
      title: scene.title,
      body,
      chapter,
      scene: scene.id,
      first: first + 1,
      last: last + 1,
      who: namedIn(cast, body),
      status: 'written',
      knows: [],
    })
  })
  proseCache.set(scene, { entities, chapter, chunks })
  return chunks
}

/** How long work may hold the page before it lets clicks and typing through. */
const SLICE = 8

/** Goes through a list without ever holding the page. */
export async function gently<T>(items: T[], work: (item: T) => void) {
  let due = performance.now() + SLICE
  for (const item of items) {
    if (performance.now() > due) {
      await new Promise(done => setTimeout(done, 0))
      due = performance.now() + SLICE
    }
    work(item)
  }
}

/** Gets a story ready for `remember`. The first time through a whole novel takes about a second of work. */
export const readThrough = (project: Project) =>
  gently(
    memories.has(project) ? [] : chaptersOf(project).flatMap((c, i) => c.scenes.map(scene => ({ scene, chapter: i + 1 }))),
    ({ scene, chapter }) => proseOf(scene, chapter, project.entities),
  )

const kindOf: Record<EntityKind, ChunkKind> = {
  character: 'person',
  location: 'place',
  item: 'thing',
  faction: 'group',
  lore: 'rule',
}

const join = (lines: (string | false | undefined)[]) => lines.filter(Boolean).join('\n')

/**
 * What the notes say about someone or something. `short` keeps only what tells them apart. `past` is for a chapter
 * set before the other book.
 */
export function profile(e: Entity, short = false, past = false, written = Infinity) {
  // Only what is behind them. What a later book tells is kept as a secret, below.
  const before = (e.from ?? []).filter(l => sideOf(l.way, past) === 'after')
  if (short)
    return join([
      [e.role || before[0]?.role, e.summary || before[0]?.summary].filter(Boolean).join('. ').replace(/\.\.\s/g, '. ') ||
        e.traits.join(', '),
    ])
  const person = e.kind === 'character'
  return join([
    e.role,
    e.summary,
    e.past && `Before the story: ${e.past}`,
    e.wants && `Wants: ${e.wants}`,
    e.traits.length > 0 && `${person ? 'Traits' : 'Details'}: ${e.traits.join(', ')}`,
    e.speech && `Talks like this: ${e.speech}`,
    ...NATURE.map(n => e[n.id] && `${n.label}: ${e[n.id]}`),
    e.mood && `Mood now: ${e.mood}`,
    ...(e.knows ?? []).map(k => `Knows: ${k}`),
    ...(e.unaware ?? []).map(k => `Doesn’t know: ${k}`),
    ...(e.learns ?? []).filter(l => l.chapter <= written).map(l =>
      l.wrong || l.belief
        ? `Believes from chapter ${l.chapter} on, ${l.wrong ? 'but it isn’t true' : 'and the story leaves open whether it is so'}: ${l.text}`
        : `Finds out in chapter ${l.chapter}, and doesn’t know it before: ${l.text}`),
    before.length > 0 && 'From the books before this one. Where they differ, what is above is right:',
    ...(e.from ?? []).map(l => layerText(l, person, past)),
  ])
}

function layerText(l: Layer, person: boolean, past: boolean) {
  const nature = [
    l.traits.length > 0 && `${person ? 'Traits' : 'Details'}: ${l.traits.join(', ')}`,
    l.speech && `Talks like this: ${l.speech}`,
  ]
  if (sideOf(l.way, past) === 'before') return join([...nature, l.past && `Before “${l.title}” begins: ${l.past}`])
  return join([
    `In “${l.title}”: ${[l.role, l.summary].filter(Boolean).join('. ').replace(/\.\.\s/g, '. ') || l.name}`,
    ...nature,
    l.past && `Before that: ${l.past}`,
    l.wants && `Wanted: ${l.wants}`,
    ...l.bonds.map(b => `${l.name} ${b}`),
    ...l.known,
  ])
}

/** Said before a rumour wherever an AI reads it, or it would be taken for a fact. */
export const RUMOUR = 'Only a rumour in the story, not known to be true: '

const memories = new WeakMap<Project, Memory>()

/** Everything a story knows, cut into pieces. Costs nothing for the parts that didn't change. */
export function remember(project: Project): Memory {
  const kept = memories.get(project)
  if (kept) return kept
  const { entities } = project
  const chunks: Chunk[] = []
  const links: Link[] = []
  const written = writtenChapters(project)
  const nameOf = (id: string) => entities.find(e => e.id === id)?.name ?? id
  const add = (
    kind: ChunkKind,
    id: string,
    source: string,
    title: string,
    body: string | undefined,
    more: Partial<Chunk> = {},
  ) => {
    if (!body?.trim()) return
    const text = body.trim().slice(0, 20_000)
    const who = more.who ?? namedIn(entities, `${title}\n${text}`)
    chunks.push(seal({
      id, kind, source, body: text, title: title.slice(0, 400), knows: [], status: 'canon', ...more, who: [...new Set(who)],
    }))
  }
  const tie = (from: string, to: string, kind: string, note = '') => {
    if (from && to && from !== to) links.push({ from, to, kind, note: note.slice(0, 400) })
  }

  const chapters = chaptersOf(project)
  chapters.forEach((chapter, i) => {
    add('summary', `summary:${chapter.id}`, chapter.id, `Chapter ${i + 1}: ${chapter.title}`, chapter.summary, {
      chapter: i + 1,
      status: i < written ? 'written' : 'canon',
    })
    chapter.scenes.forEach(scene => chunks.push(...proseOf(scene, i + 1, entities)))
  })

  for (const e of entities) {
    add(kindOf[e.kind], `entry:${e.id}`, e.id, e.name, profile(e, false, false, written) || e.name, {
      who: [e.id, ...namedIn(entities, `${e.summary} ${e.past ?? ''}`)],
    })
    for (const r of e.relationships ?? []) {
      add('bond', `bond:${e.id}:${r.to}:${stampOf(r.verb)}`, e.id, `${e.name} and ${nameOf(r.to)}`,
        `${e.name} ${r.verb} ${nameOf(r.to)}${r.since ? ` (${r.since})` : ''}`, { who: [e.id, r.to] })
      tie(e.id, r.to, 'bond', r.verb)
    }
    // A prequel may not tell what the book after it does. One at a time, so a rewrite is checked against each.
    for (const l of e.from ?? []) {
      if (l.way === 'after') continue
      const told = [[l.role, l.summary].filter(Boolean).join('. '), l.wants && `Wants: ${l.wants}`, ...l.bonds.map(b => `${l.name} ${b}`), ...l.known]
      for (const text of told)
        if (text) add('secret', `later:${e.id}:${stampOf(l.book + text)}`, e.id, `Later, in “${l.title}”`, text, {
          who: [e.id, ...namedIn(entities, text)], reveal: 0, ...(l.way === 'both' && { pastOnly: true }),
        })
    }
    // What someone only finds out in a chapter that isn't written yet is still ahead for readers too.
    for (const l of e.learns ?? [])
      if (l.chapter > written) add('plan', `learns:${e.id}:${stampOf(l.text + l.chapter)}`, e.id, `What ${e.name} ${l.wrong ? 'wrongly believes' : l.belief ? 'believes' : 'finds out'}`, l.text, {
        chapter: l.chapter, reveal: l.chapter, who: [e.id, ...namedIn(entities, l.text)], knows: [{ who: e.id, from: l.chapter }],
      })
    // How someone changes later on is as much a secret as any plot.
    for (const a of e.arc ?? [])
      add('plan', `arc:${e.id}:${stampOf(a.stage + a.chapter)}`, e.id, `How ${e.name} changes`, a.text, {
        chapter: a.chapter,
        who: [e.id],
        ...(a.chapter > written && { reveal: a.chapter }),
        status: a.chapter > written ? 'canon' : 'written',
      })
  }

  for (const f of project.facts) {
    if (f.status === 'conflict') continue
    add('fact', `fact:${f.id}`, f.id, nameOf(f.entity), `${f.rumour ? RUMOUR : ''}${f.text}`, {
      chapter: locate(project, f.scene)?.chapterNo,
      scene: f.scene,
      who: [...(entities.some(e => e.id === f.entity) ? [f.entity] : []), ...namedIn(entities, f.text)],
      status: f.status === 'canon' ? 'canon' : f.status === 'retconned' ? 'rejected' : 'proposed',
    })
  }

  // What took the place of something else. Only the author knows whether it changed in the story or never was so.
  for (const [record, list] of Object.entries(project.origins ?? {}))
    list.forEach((o, i) => {
      if (!o.was || !o.why || o.why === 'corrected') return
      const of = entities.find(e => e.id === record)
      const old = Object.values(o.was).flat().join('. ')
      add('fact', `was:${record}:${i}`, record, of?.name ?? '',
        o.why === 'changed' ? `Earlier in the story this was so, and it has changed since: ${old}` : `Said in the story, and a lie or a mistake of someone in it: ${old}`,
        { ...(of && { who: [of.id] }) })
    })

  const causeOf = (e: StoryEvent) => {
    const cause = e.because && project.events.find(o => o.id === e.because)
    return cause && `Because of: ${cause.title}`
  }
  for (const e of project.events) {
    add('event', `event:${e.id}`, e.id, e.title, join([e.detail, [dateOf(e), e.place].filter(Boolean).join(', '), causeOf(e), ...project.events.filter(o => o.because === e.id).map(o => `It leads to: ${o.title}`)]), {
      chapter: e.chapter,
      who: [...e.who, ...namedIn(entities, `${e.title} ${e.detail} ${e.place}`)],
      status: e.chapter <= written ? 'written' : 'canon',
      ...(e.chapter > written && { reveal: e.chapter }),
    })
    e.who.forEach(id => tie(id, e.id, 'event', e.title))
    if (e.because) tie(e.because, e.id, 'event', `“${e.title}” happens because of it`)
  }

  for (const t of project.threads) {
    const past = t.beats.filter(b => b.chapter <= written)
    add('question', `question:${t.id}`, t.id, t.name,
      join([t.question, t.unclear && 'The author leaves this unclear on purpose.', ...past.map(b => `Chapter ${b.chapter}: ${b.text}`)]), { chapter: past[past.length - 1]?.chapter })
    const later = t.beats.filter(b => b.chapter > written).map(b => `Chapter ${b.chapter}: ${b.text}`)
    if (t.note || later.length || (t.payoff && t.payoff > written))
      add('plan', `payoff:${t.id}`, t.id, `${t.name}: where it leads`,
        join([t.question, t.note, ...later, t.payoff && t.payoff > written ? `The answer comes in chapter ${t.payoff}.` : '']),
        { chapter: t.payoff, reveal: t.payoff && t.payoff > written ? t.payoff : undefined })
    namedIn(entities, `${t.name} ${t.question}`).forEach(id => tie(id, t.id, 'question', t.name))
  }

  for (const p of project.plans ?? []) {
    const who = [...(p.who ?? []), ...namedIn(entities, p.text)]
    add(p.kind === 'secret' || p.reveal !== undefined ? 'secret' : 'plan', `plan:${p.id}`, p.id, '',
      join([p.text, p.why && `Because: ${p.why}`]), {
        chapter: p.chapter,
        who,
        // Without a word on it, readers learn a thing when it happens.
        reveal: p.reveal ?? (p.kind === 'secret' ? (p.chapter ?? 0) : p.chapter),
        knows: p.knows ?? [],
        status: p.status === 'proposed' || p.status === 'rejected' ? p.status : 'canon',
      })
    new Set(who).forEach(id => tie(id, p.id, p.kind ?? 'plan', p.text))
  }
  for (const i of project.intents) {
    const who = [...(i.about ? [i.about] : []), ...namedIn(entities, i.text)]
    add('secret', `intent:${i.id}`, i.id, '', i.text, { who, reveal: i.until ?? 0 })
    new Set(who).forEach(id => tie(id, i.id, 'secret', i.text))
  }
  for (const d of project.decisions)
    add('decision', `decision:${d.id}`, d.id, '', join([d.text, d.reason && `Because: ${d.reason}`]), {
      status: d.status === 'proposed' || d.status === 'rejected' ? d.status : 'canon',
    })

  const overview = project.overview ?? {}
  const parts = { premise: 'What it’s about', themes: 'Themes', conflicts: 'Main conflicts', direction: 'Where it’s going' } as const
  for (const [key, title] of Object.entries(parts))
    add('overview', `overview:${key}`, 'overview', title, overview[key as keyof typeof parts])
  add('secret', 'overview:ending', 'overview', 'How it ends', overview.ending, {
    chapter: Math.max(project.planned, chapters.length),
    reveal: Math.max(project.planned, chapters.length),
  })
  add('style', 'style:sample', 'style', 'How you write', project.style.sample, { who: [] })

  // Two notes can say the same about the same thing, and an id may only be used once.
  const byId = new Map(chunks.map(c => [c.id, c]))
  const ties = new Map(links.map(l => [`${l.from} ${l.to} ${l.kind}`, l]))
  const memory: Memory = {
    chunks: [...byId.values()],
    links: [...ties.values()],
    byId,
    letters: chunks.reduce((sum, c) => sum + c.body.length, 0),
  }
  memories.set(project, memory)
  return memory
}

const talkCache = new WeakMap<Talk, Chunk[]>()

/** A saved conversation, one question with its answer at a time. It can be found, but it is never canon. */
export function rememberTalk(talk: Talk, entities: Entity[]): Chunk[] {
  const kept = talkCache.get(talk)
  if (kept) return kept
  const chunks = talk.messages.filter(m => !m.gone).flatMap((m, i, all) => {
    const reply = all[i + 1]
    if (m.from !== 'you' || reply?.from !== 'ai' || reply.failed || !reply.text.join('')) return []
    const body = `Author: ${m.text.join('\n')}\nCo-writer: ${reply.text.join('\n')}`.slice(0, 6_000)
    return [seal({
      id: `talk:${talk.id}:${m.id}`, kind: 'talk', source: talk.id, title: talk.title, body,
      who: namedIn(entities, body), status: 'talk', knows: [],
    })]
  })
  talkCache.set(talk, chunks)
  return chunks
}
