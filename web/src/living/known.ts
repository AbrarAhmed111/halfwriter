import { ledgerOf, type Ledger, type Place } from '@/ledger/ledger'
import { byAsk, latestMoment, mindAt, pointOf, standAt, type Dark, type Known, type Mind } from '@/ledger/mind'
import { PAST } from '@/ledger/time'
import type { Reads } from '@/ledger/types'
import { namedIn, remember, stampOf } from '@/memory/chunks'
import type { Gathered, Piece } from '@/memory/gather'
import { termsOf } from '@/memory/search'
import { sideOf } from '@/store/series'
import { chaptersOf, firstName, writtenChapters } from '@/utils/text'
import { NATURE } from '@/utils/nature'
import type { Basis, Entity, Meeting, Moment, Plan, Project } from '@/utils/types'
import { linesIn } from './voice'

/** Letters of memory sent with a question. Models on the writer's own computer hold far less. */
export const ROOM = { online: 36_000, own: 6_000 }

/** How many words must be shared with a secret to give it away. A long one shares a few with nearly anything. */
const enough = (secret: string[]) => (secret.length <= 2 ? 1 : Math.max(2, Math.ceil(secret.length / 5)))

/** Notes about others that say outright they are hidden from somebody. */
const HUSHED = /\b(?:secret|hid(?:e|es|ing|den)?|lie[sd]?|lying|deceiv|decept|betray|cheat|pretend|conceal|never (?:told|tells)|know(?:s|ing)? nothing|unaware|without (?:his|her|their|\p{Lu}\p{L}+[’']s) knowledge|(?:doesn|don|didn)[’']t know|(?:does|do|did) not (?:\w+ )?know)/iu

/** A shared upbringing, which both sides remember. Anything else in a note may be yet to come, or only for the author. */
const UPBRINGING = /\b(?:parents|raised|grew up|growing up|brought up|childhood|adopted|orphan(?:ed)?|took (?:\S+ )?in|taken in|as (?:children|kids|boys|girls)|(?:at|in) school|schoolmates?|classmates?)\b/iu
/** Ends that nobody can speak of while they live. */
const DOOM = /\b(?:kill|murder|mourn|griev|dead|death|dies|avenge|haunt)/iu
/** What people often don't know about themselves, whatever the notes on them say. */
const UNKNOWABLE = /\b(?:(?:real|true|birth|actual|biological) (?:father|mother|parents?|name|identity)|(?:son|daughter|child|heir|descendant|reincarnation) of|prophecy|destin(?:y|ed)|chosen one|fated|curse[ds]?)\b/iu

const sentences = (text: string) => text.match(/[^.!?…]+(?:[.!?…]+[”"’']?|$)\s*/g) ?? []

/** Leaves out the sentences of a note that say something they don't know. An AI can't give away what it never gets. */
export function without(text: string | undefined, dark: string[], names: Set<string>) {
  const secrets = dark.map(d => [...new Set(termsOf(d))].filter(t => !names.has(t))).filter(s => s.length)
  return sentences(text ?? '')
    .filter(s => {
      const said = new Set(termsOf(s))
      return !secrets.some(secret => secret.filter(t => said.has(t)).length >= enough(secret))
    })
    .join('')
    .trim()
}

/** What the telling of a scene gives away of later, although nobody in it knows. */
const LOOKS_AHEAD = /\b(?:little did|(?:didn[’']t|did not) (?:yet )?know (?:it )?(?:yet|then|that|it)|would (?:later|one day|never|not) (?:learn|know|find out|remember|see)|(?:years|months|weeks|days|hours) later|for the last time)\b/iu

const noteId = (kind: string, text: string) => `note:${kind}:${stampOf(text)}`

/** A part of who someone is. The lower its place, the longer it stays when there is little room. */
interface About {
  place: number
  text: string
}

interface Notes {
  about: About[]
  known: Known[]
  dark: Dark[]
}

/** The point in story time of the end of a chapter. One that isn't written yet lies ahead of everything. */
const endOfChapter = (ledger: Ledger, no: number) => ledger.clock.chapters[no - 1]?.hi ?? 5e5 + no
const startOfChapter = (ledger: Ledger, no: number) => ledger.clock.chapters[no - 1]?.lo ?? 5e5 + no
/** The last chapter of the book that has begun for someone at this point. */
export const chapterAt = (ledger: Ledger, at: number) => ledger.clock.chapters.reduce((last, c, i) => (c.lo <= at && c.lo > PAST.hi ? i + 1 : last), 0)

/** What the author's own notes say a person knows at a point. The notes name chapters, not scenes. */
function notesOf(project: Project, ledger: Ledger, person: Entity, at: number, present: boolean, meeting: Partial<Meeting>): Notes {
  const me = person.id
  const names = new Set(project.entities.flatMap(e => termsOf([e.name, ...e.aliases].join(' '))))
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name ?? 'someone'
  const reached = (no: number) => endOfChapter(ledger, no) <= at
  const known: Known[] = []
  const dark: Dark[] = []
  const allow = new Set(meeting.allow)
  const hide = new Set(meeting.hide)
  /** The author's answer about this one note, when they were asked. */
  const ruled = (id: string) => {
    const r = project.rulings?.find(r => r.who === me && r.item === id)
    return r && (r.says === 'knows' && (!r.from || (ledger.clock.scenes.get(r.from)?.hi ?? Infinity) <= at) ? 'knows' : 'unaware')
  }
  const knows = (kind: string, text: string, more: Partial<Known> = {}) => {
    const id = noteId(kind, text)
    if (hide.has(id) || ruled(id) === 'unaware') dark.push({ id, text, why: 'unaware' })
    else known.push({ id, text, how: 'always', stance: 'knows', at: PAST.hi, ...more })
  }
  const doesnt = (kind: string, text: string, why: Dark['why']) => {
    const id = noteId(kind, text)
    if (allow.has(id) || ruled(id) === 'knows') known.push({ id, text, how: 'always', stance: 'knows', at })
    else dark.push({ id, text, why: ruled(id) ?? why } as Dark)
  }

  ;(person.knows ?? []).forEach(text => knows('knows', text))
  ;(person.unaware ?? []).forEach(text => doesnt('unaware', text, 'unaware'))
  for (const l of person.learns ?? []) {
    if (!reached(l.chapter)) doesnt('learns', l.text, 'later')
    else if (!l.until || !reached(l.until)) knows('learns', l.text, { how: 'told', stance: l.wrong || l.belief ? 'believes' : 'knows', at: startOfChapter(ledger, l.chapter) })
  }

  /** Secrets with them in it that never say whether they know. The author is asked, and nothing of it is sent. */
  const unclear: Plan[] = []
  for (const p of project.plans ?? []) {
    if (p.status === 'rejected') continue
    const knower = p.knows?.find(k => k.who === me)
    if (knower) {
      if (p.status === 'proposed') continue
      if (!knower.from || reached(knower.from)) knows('plan', p.text, { hides: true })
      else doesnt('plan', p.text, 'later')
      continue
    }
    const theirs = p.who?.includes(me) || namedIn([person], p.text).length > 0
    const secret = p.kind === 'secret' || p.reveal !== undefined
    if (p.chapter && !reached(p.chapter) && !secret) doesnt('plan', p.text, 'later')
    else if (secret && theirs && !p.knows) {
      const said = ruled(noteId('plan', p.text))
      if (!said) unclear.push(p)
      doesnt('plan', p.text, 'unclear')
    } else if (secret) doesnt('plan', p.text, 'others')
    else if (p.chapter && !reached(p.chapter)) doesnt('plan', p.text, 'later')
  }
  const ahead: Dark[] = [
    ...(person.arc ?? []).filter(a => !reached(a.chapter)).map(a => ({ id: noteId('arc', a.text), text: a.text, why: 'later' as const })),
    ...(project.overview?.ending ? [{ id: 'note:ending', text: project.overview.ending, why: 'later' as const }] : []),
    ...project.intents.map(i => ({ id: noteId('intent', i.text), text: i.text, why: i.about === me ? ('unclear' as const) : ('others' as const) })),
  ]
  dark.push(...ahead)

  // Their own notes may tell what they don't know, so that is taken out. When readers learn a thing is no reason to.
  const about = new Set(unclear.map(p => p.text))
  const sure = dark.filter(d => !about.has(d.text) && d.why !== 'unclear').map(d => d.text)
  const doubtful = [...unclear.map(p => p.text), ...project.intents.filter(i => i.about === me).map(i => i.text)].filter(t => UNKNOWABLE.test(t) || HUSHED.test(t) || DOOM.test(t))
  const mine = (text?: string) => without(text, sure, names)
  const open = (text?: string) => without(text, [...sure, ...doubtful], names)
  const label = (name: string, text: string) => (text ? `${name}: ${text}` : '')
  const list = (title: string, lines: string[]) => {
    const some = lines.filter(Boolean)
    return some.length ? `${title}\n${some.map(l => `- ${l}`).join('\n')}` : ''
  }

  const later = (since: string) => {
    const no = Number(/\d+/.exec(since)?.[0] ?? 0)
    return no > 0 && startOfChapter(ledger, no) > at
  }
  const bonds = (person.relationships ?? []).filter(r => {
    if (!later(r.since)) return true
    dark.push({ id: noteId('bond', `${r.to}${r.verb}`), text: `${person.name} ${r.verb} ${nameOf(r.to)}`, why: 'later' })
    return false
  })
  const changed = (person.arc ?? []).filter(a => reached(a.chapter)).sort((a, b) => a.chapter - b.chapter).slice(-3)
  const states = (person.tracks ?? []).flatMap(t => {
    const point = [...t.points].filter(p => reached(p.chapter)).sort((a, b) => a.chapter - b.chapter).pop()
    return point ? [`${t.label}: ${[point.word, point.note].filter(Boolean).join('. ')}`] : []
  })
  const books = (person.from ?? []).filter(l => sideOf(l.way, at <= PAST.hi) === 'after')

  return {
    known, dark,
    about: ([
      [0, `Your name: ${person.name}${person.aliases.length ? ` (also called ${person.aliases.join(', ')})` : ''}`],
      [1, label('Who you are', open([person.role, person.summary].filter(Boolean).join('. ')))],
      [7, label('Before the story', mine(person.past))],
      [2, label('What you want', open(person.wants))],
      [2, label('How you talk', open(person.speech))],
      [3, list('What you are like:', person.traits.map(open))],
      ...NATURE.map(n => [3, label(n.you, open(person[n.id]))]),
      // These say how things stand on the last page, not earlier.
      [1, present ? label('How you are now', open([person.now, person.mood].filter(Boolean).join('. '))) : ''],
      [5, list('How you have changed by now:', changed.map(a => open(a.text)))],
      [5, list('How it stands with you:', states.map(open))],
      [4, list('People in your life:', bonds.map(r => open(`You: ${r.verb} ${nameOf(r.to)}`)))],
      [8, list('What other notes say about you:', [...new Set(toldOf(project, ledger, person, at, later))].map(open))],
      ...books.map(l => [9, list(`From your life before this book, in “${l.title}”:`, [l.past ?? '', ...l.bonds.map(b => `You: ${b}`), ...l.known].filter(t => !HUSHED.test(t) && !DOOM.test(t)).map(open))]),
    ] as [number, string][]).filter(([, text]) => text).map(([place, text]) => ({ place, text })),
  }
}

/** What the notes on everyone else say about this person. A shared past is often only written down on one side. */
function toldOf(project: Project, ledger: Ledger, person: Entity, at: number, later: (since: string) => boolean) {
  const names = (text: string) => namedIn([person], text).length > 0
  const others = project.entities.filter(e => e.id !== person.id && e.kind === 'character')
  return [
    ...others.flatMap(e => [
      ...(e.relationships ?? []).filter(r => r.to === person.id && !later(r.since) && !DOOM.test(r.verb)).map(r => `${e.name} ${r.verb} ${person.name}`),
      ...[e.past, e.summary].flatMap(text => sentences(text ?? '')).filter(s => names(s) && UPBRINGING.test(s)).map(s => `About ${e.name}: ${s.trim()}`),
    ]),
    ...project.facts
      .filter(f => f.status === 'canon' && (f.entity === person.id || names(f.text)) && (ledger.clock.scenes.get(f.scene)?.hi ?? Infinity) <= at)
      .map(f => f.text),
  ].filter(text => !HUSHED.test(text))
}

const HOW: Record<Known['how'], string> = {
  lived: 'You lived this', saw: 'You saw this', told: 'You were told this', read: 'You read this', 'worked out': 'You worked this out', always: 'You know this',
}

/** One thing they know, in words that keep a memory apart from hearsay, and a belief from a fact. */
function worded(k: Known, nameOf: (id: string) => string, me: string) {
  if (k.by === me) return `You have said this yourself, true or not: ${k.text}`
  const how = k.how === 'told' && k.by ? `${nameOf(k.by)} told you this` : HOW[k.how]
  const sure = { knows: '', believes: ', and you believe it', suspects: ', and you only suspect it', doubts: ', and you doubt it', unaware: '' }[k.stance]
  return `${how}${sure}${k.part ? ', and know only this much' : ''}${k.hides ? '. You keep it to yourself unless you have a reason not to' : ''}: ${k.text}`
}

/** The same for the author, who may look up why someone knows a thing. */
export function whyOf(k: Known, nameOf: (id: string) => string, me: string) {
  if (k.by === me) return 'They said so themself'
  const how = {
    lived: 'They lived it', saw: 'They saw it', told: k.by ? `${nameOf(k.by)} told them` : 'They were told', read: 'They read it',
    'worked out': 'They worked it out', always: 'They know it',
  }[k.how]
  const sure = { knows: '', believes: ', and believe it', suspects: ', and only suspect it', doubts: ', and doubt it', unaware: '' }[k.stance]
  return `${how}${sure}${k.hides ? '. They keep it to themselves' : ''}`
}

export interface Prepared {
  /** Who they are and how it stands with them. Always sent. */
  context: string
  /** What this question needs, best first, for the server to fit. */
  read: Gathered
  mind: Mind
  /** Chapters they were in that nobody has read closely yet. */
  unread: number[]
}

/** All there is to know about a person at a moment: what the pages told an AI, and what the author wrote in the notes. */
export function wholeMind(project: Project, reads: Reads | undefined, person: Entity, meeting: Partial<Meeting> = {}) {
  const ledger = ledgerOf(project, reads)
  const mind = mindAt(project, reads, person, meeting)
  const { at: latest } = standAt(ledger, person.id)
  const notes = notesOf(project, ledger, person, mind.at, mind.at >= latest, meeting)
  const known = [...notes.known, ...mind.known]
  const ids = new Set(known.map(k => k.id))
  return { ledger, mind: { ...mind, known, dark: [...notes.dark, ...mind.dark].filter(d => !ids.has(d.id)) }, about: notes.about }
}

/** Where a moment is, in words for the author. */
export function momentName(project: Project, ledger: Ledger, moment: Moment): string {
  if ('event' in moment) {
    const item = ledger.byId.get(moment.event)
    return item ? `${moment.edge === 'before' ? 'Just before' : 'Just after'}: ${item.text}` : 'Now'
  }
  const place = ledger.places.find(p => p.scene.id === moment.scene)
  if (!place) return 'Now'
  const scenes = chaptersOf(project)[place.chapter - 1].scenes
  const last = scenes[scenes.length - 1].id === moment.scene
  return `${moment.edge === 'end' ? 'End' : 'Start'} of chapter ${place.chapter}${last && moment.edge === 'end' ? '' : `, “${place.scene.title}”`}`
}

const clean = (text: string) => sentences(text).filter(s => !LOOKS_AHEAD.test(s)).join('').trim()

/** The start of a text, up to the end of a line or a sentence that still fits. */
function begun(text: string, room: number) {
  if (text.length <= room) return text
  const cut = text.slice(0, Math.max(0, room))
  const end = Math.max(cut.lastIndexOf('\n'), ...['. ', '! ', '? ', '… '].map(e => cut.lastIndexOf(e) + 1))
  return end > 60 ? cut.slice(0, end).trimEnd() : ''
}

/** As much of someone as there is room for. What matters least is shortened first, and all of it stays in its order. */
export function within(parts: About[], room: number): string[] {
  let left = room
  const kept = new Map<About, string>()
  for (const part of [...parts].sort((a, b) => a.place - b.place)) {
    const text = begun(part.text, left - 1)
    if (!text) continue
    kept.set(part, text)
    left -= text.length + 1
  }
  return parts.flatMap(p => kept.get(p) ?? [])
}

/** Letters of earlier talks that are sent along. */
const RECALLED = 2_400

/** What they remember of earlier talks with the author. Somebody earlier in the story hasn't had them yet. */
function recalledBy(project: Project, ledger: Ledger, person: Entity, at: number) {
  const talks = (project.recalled ?? []).filter(t => t.who === person.id && (ledger.clock.scenes.get(t.scene)?.hi ?? Infinity) <= at)
  let text = ''
  for (const line of talks.flatMap(t => t.lines).reverse()) {
    const next = `${line.from === 'you' ? 'The author' : 'You'}: ${line.text.replace(/\s+/g, ' ').slice(0, 400)}`
    if (text.length + next.length > RECALLED) break
    text = text ? `${next}\n${text}` : next
  }
  return text && `Talks you remember, the latest last:\n${text}`
}

/** What a character has to go on for one question. Whatever they can't know was left out before anything is chosen. */
export function prepare(project: Project, reads: Reads | undefined, person: Entity, meeting: Partial<Meeting>, ask: string, room: number): Prepared {
  const { ledger, mind, about } = wholeMind(project, reads, person, meeting)
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name ?? 'someone'
  const people = project.entities.filter(e => e.kind === 'character')
  const named = new Set(namedIn(project.entities, ask))
  const here = mind.lived[mind.lived.length - 1]
  const chapter = chapterAt(ledger, mind.at)

  // How someone has talked so far says more than any note. The latest lines are part of who they are, the same for
  // every question, so that an AI can reuse them. Lines from scenes with whoever is asked about come with the question.
  const saidIn = (places: Place[]) => [...new Set(places.flatMap(p => linesIn(people, p.scene).filter(l => l.who === person.id && l.said.length > 11 && l.said.length < 260).map(l => l.said)))]
  const some = room < 10_000 ? 3 : 8
  const lately = [...mind.lived].reverse()
  const spoken = saidIn(lately).slice(0, some)
  const near = saidIn(lately.filter(p => p.here.some(h => h.who !== person.id && named.has(h.who)))).slice(0, some).filter(l => !spoken.includes(l))
  const towards = mind.towards.map(m => `Towards ${nameOf(m.to!)}: ${m.text}${m.because ? `, because ${m.because}` : ''}`)
  const list = (title: string, lines: string[]) => (lines.length ? `${title}\n${lines.map(l => `- ${l}`).join('\n')}` : '')
  const now = [
    mind.mood ? `How you feel right now: ${mind.mood.text}${mind.mood.because ? `, because ${mind.mood.because}` : ''}` : '',
    meeting.told?.trim() ? `For this talk you also know: ${meeting.told.trim()}` : '',
  ].filter(Boolean)
  const where = [
      chapter ? `It is chapter ${chapter} of your life in the story.` : 'It is before the story begins.',
      here?.scene.place && `You were last at: ${here.scene.place}.`, here?.scene.when && `It is: ${here.scene.when}.`,
  ].filter(Boolean).join(' ')
  // The moment they are in is never what gives way, and neither is what the author set up for this talk.
  const fixed = ['<you>', ...now, '</you>', where].join('\n').length + 2
  const context = [
    '<you>',
    ...within([
      ...about,
      { place: 4, text: list('What you feel for others now:', towards) },
      { place: 6, text: list('Things you have said, to show how you talk:', spoken) },
      { place: 6, text: recalledBy(project, ledger, person, mind.at) },
    ].filter(a => a.text), Math.max(0, Math.floor(room * 0.6) - fixed)),
    ...now,
    '</you>',
    where,
  ].join('\n')

  const pieces: Piece[] = []
  const why: Record<string, string> = {}
  const pages: Gathered['pages'] = []
  const voice = near.map(l => `- ${l}`).join('\n')
  if (voice) {
    pieces.push({ id: 'voice', name: 'Things you have said around whoever this is about', text: voice, tier: 'found', score: 0.95 })
    why.voice = 'It is how they talk'
  }
  // Where there is room, how they talk takes nothing from what they know.
  let left = room - context.length - (room < 10_000 ? voice.length : 0)
  // Half of what is left is for what they know, so that long pages can't push it out.
  let forKnown = Math.floor(left / 2)
  // A handful to a piece, so that the server can leave out the least useful ones when a model holds little.
  let lines: string[] = []
  const flush = () => {
    if (!lines.length) return
    const id = `known:${pieces.length + 1}`
    pieces.push({ id, name: 'What you know', text: lines.join('\n'), tier: 'found', score: Math.max(0.3, 1 - pieces.length / 20) })
    why[id] = 'They know it'
    lines = []
  }
  for (const k of byAsk(mind.known, ask)) {
    const text = `- ${worded(k, nameOf, person.id)}`
    if (text.length > forKnown) break
    forKnown -= text.length
    left -= text.length
    lines.push(text)
    if (lines.join('\n').length > 1_200) flush()
  }
  flush()

  const passages = passagesOf(project, person, mind.lived.filter(p => !meeting.only || meeting.only.includes(p.chapter)), people)
  const ranked = byAsk(passages, ask)
  const place = new Map(ranked.map((p, i) => [p.id, i]))
  // What was asked about comes first, then the latest.
  const order = passages.map((p, i) => ({ p, worth: 1 / (3 + (place.get(p.id) ?? 0)) + 0.4 / (3 + passages.length - i) })).sort((a, b) => b.worth - a.worth)
  for (const [i, { p }] of order.entries()) {
    if (left - p.text.length - 40 < 0) continue
    left -= p.text.length + 40
    pieces.push({ id: p.id, name: p.name, text: p.text, tier: 'found', score: Math.max(0.05, 0.9 - i / 60) })
    why[p.id] = 'They were there'
    pages.push({ piece: p.id, chapter: p.chapter, scene: p.scene, how: 'full' })
  }
  const unread = [...new Set(mind.lived.filter(p => !p.read).map(p => p.chapter))]
  return { context, read: { pieces: pieces.slice(0, 290), whole: remember(project).letters, why, pages }, mind, unread }
}

interface Passage {
  id: string
  name: string
  text: string
  chapter: number
  scene: string
}

/** The pages someone may read of their own life: whole where they tell it, and else only what they could hear. */
function passagesOf(project: Project, person: Entity, lived: Place[], people: Entity[]): Passage[] {
  const chunks = new Map<string, ReturnType<typeof remember>['chunks']>()
  for (const c of remember(project).chunks) if (c.kind === 'prose') chunks.set(c.scene!, [...(chunks.get(c.scene!) ?? []), c])
  return lived.flatMap((p): Passage[] => {
    const base = { chapter: p.chapter, scene: p.scene.id }
    const name = `Chapter ${p.chapter}, where you were`
    if (p.read && p.pov !== person.id) {
      const lines = linesIn(people, p.scene).map(l => `${l.who === person.id ? 'You' : people.find(e => e.id === l.who)!.name}: “${l.said}”`)
      return lines.length ? [{ ...base, id: `said:${p.scene.id}`, name: `${name}, and what was said`, text: lines.join('\n').slice(0, 6_000) }] : []
    }
    return (chunks.get(p.scene.id) ?? []).filter(c => p.read || c.who.includes(person.id))
      .map(c => ({ ...base, id: c.id, name, text: clean(c.body) })).filter(c => c.text)
  })
}

/** What an answer seems to rest on, best first, to show the author when they ask. */
export function basisOf(project: Project, me: string, mind: Mind, asked: string, answer: string): Basis[] {
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name ?? 'someone'
  const said = new Set(termsOf(`${answer} ${asked}`))
  return byAsk(mind.known, `${answer} ${asked}`).filter(k => termsOf(k.text).some(t => said.has(t))).slice(0, 5).map(k => ({
    id: k.id, text: k.text, how: whyOf(k, nameOf, me), ...(k.scene && { scene: k.scene }), ...(k.quote && { quote: k.quote }), ...(k.unsure && { unsure: true }),
  }))
}

/** Words of an answer that touch something the character can't know, to tell the author about. */
export function letsSlip(project: Project, mind: Pick<Mind, 'known' | 'dark'>, about: string, asked: string, answer: string) {
  const names = new Set(project.entities.flatMap(e => termsOf([e.name, ...e.aliases].join(' '))))
  // What the author brought up themself is no slip, and neither is what they know all the same.
  const theirs = new Set([asked, about, ...mind.known.map(k => k.text)].flatMap(termsOf))
  const fresh = new Set(termsOf(answer).filter(t => !theirs.has(t)))
  return mind.dark.find(d => {
    const telling = [...new Set(termsOf(d.text))].filter(t => !names.has(t))
    const hit = telling.filter(t => fresh.has(t)).length
    // The record holds far more than the notes, so its lines have to match more closely.
    const needed = d.id.startsWith('note:') ? enough(telling) : Math.max(2, Math.ceil(telling.length / 2))
    return telling.length > 0 && hit >= needed
  })?.text
}

/** Things they can't know that an answer comes near, for a closer look. Whether it tells them is for an AI to say. */
export function nearby(project: Project, mind: Pick<Mind, 'known' | 'dark'>, asked: string, answer: string, most = 12): Dark[] {
  const names = new Set(project.entities.flatMap(e => termsOf([e.name, ...e.aliases].join(' '))))
  const words = new Set(termsOf(answer))
  const said = new Set(namedIn(project.entities, answer))
  return mind.dark
    .map(d => {
      const telling = [...new Set(termsOf(d.text))].filter(t => !names.has(t))
      const about = namedIn(project.entities, d.text).filter(id => said.has(id)).length
      return { d, near: telling.filter(t => words.has(t)).length * 2 + about }
    })
    // What the author wrote down as unknown to them is little, and said in other words it shares none. Such notes are few and weigh the most, so they are always looked at.
    .filter(({ d, near }) => near > 0 || d.id.startsWith('note:'))
    .sort((a, b) => b.near - a.near)
    .slice(0, most)
    .map(({ d }) => d)
}

/** Chapters someone can be met at the end of. */
export const chaptersToMeet = (project: Project) =>
  chaptersOf(project).slice(0, writtenChapters(project)).map((c, i) => ({ no: i + 1, title: c.title }))

/** The end of a chapter as a moment: of its own present, not of a look back at its end. */
export function endOfChapterNo(project: Project, reads: Reads | undefined, no: number): Moment | undefined {
  const ledger = ledgerOf(project, reads)
  const scenes = ledger.places.filter(p => p.chapter === no)
  const last = scenes.reduce<Place | undefined>((best, p) => (!best || p.span.hi >= best.span.hi && p.span.hi < 1e6 ? p : best), undefined)
  return last && { scene: last.scene.id, edge: 'end' }
}

export { latestMoment, pointOf }

/** Questions to start with, from what is on their mind at that moment. */
export function questionsFor(project: Project, person: Entity, mind: Mind): string[] {
  const nameOf = (id: string) => project.entities.find(e => e.id === id)
  const seen = [...mind.lived].reverse().flatMap(p => p.here.map(h => h.who))
  const others = [...new Set([...[...mind.towards].reverse().map(m => m.to!), ...seen])].filter(id => id !== person.id).flatMap(id => nameOf(id) ?? []).slice(0, 2)
  const guarded = mind.known.some(k => k.hides)
  return [
    ...others.map(o => `What do you really think of ${shortName(o)}?`),
    mind.mood ? 'What is weighing on you right now?' : `What do you want most right now, ${shortName(person)}?`,
    guarded ? 'What are you not telling anyone?' : 'What do you remember best from before all this?',
  ]
}

/** Who and what a text names. */
export const castOf = (project: Project, text: string) => {
  const here = new Set(namedIn(project.entities, text))
  return project.entities.filter(e => here.has(e.id))
}

export const shortName = (e: Entity) => (e.kind === 'character' ? firstName(e.name) : e.name)
