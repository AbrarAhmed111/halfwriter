import { stampOf, type Chunk } from '@/memory/chunks'
import { findEntity } from '@/memory/notes'
import { termsOf } from '@/memory/search'
import type { Entity, Plan, Project } from '@/utils/types'
import { line, names, objectsIn, share, type Loose } from './facts'
import { entryFields, type Batch, type Target } from './targets'
import type { BibleFact, Category, Change, Conflict, Fields, Proposal, Verdict } from './types'

export const TEXTS = ['role', 'summary', 'past', 'wants', 'speech'] as const
export const LISTS = ['traits', 'aliases', 'knows', 'unaware'] as const
const VERDICTS: Verdict[] = ['new', 'same', 'updated', 'conflict', 'detail', 'unsure']
const NATURES: Conflict['nature'][] = ['contradiction', 'development', 'timeline', 'narrator', 'secret', 'outdated']
const HOWS: Change['how'][] = ['added', 'clarified', 'changed', 'kept']

export function categoryOf(t: Pick<Target, 'kind' | 'sort'>): Category {
  switch (t.kind) {
    case 'entry':
      return ({ character: 'people', location: 'places', item: 'world', faction: 'world', lore: 'rules' } as Record<string, Category>)[t.sort!] ?? 'other'
    case 'bond': return 'bonds'
    case 'overview': return 'plot'
    case 'plan': return t.sort === 'secret' ? 'secrets' : 'plot'
    case 'thread': return 'secrets'
    case 'event': return 'timeline'
    case 'style': return 'rules'
    case 'decision': return 'decisions'
    default: return 'other'
  }
}

const isEmpty = (value: Fields[string]) => value === undefined || value === '' || (Array.isArray(value) && !value.length)
export const alikeField = (a: Fields[string], b: Fields[string]) =>
  (isEmpty(a) && isEmpty(b)) || JSON.stringify(a) === JSON.stringify(b)
const both = (a: string[] = [], b: string[] = []) => {
  const seen = new Set(a.map(v => v.toLowerCase()))
  return [...a, ...b.filter(v => !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()))]
}
/** Adds what the document says to what the AI made of it, where that isn't in there in nearly the same words. */
function withNew(saved: string[], given: string[], plain: string[] = []) {
  let out = both(saved, given)
  const holds = (a: string, b: string) => {
    const has = new Set(termsOf(a))
    const terms = [...new Set(termsOf(b))]
    return terms.length > 2 && terms.filter(t => has.has(t)).length >= terms.length * 0.8
  }
  for (const v of plain) {
    if (out.some(o => o.toLowerCase() === v.toLowerCase() || holds(o, v))) continue
    // The document's own sentence says more than the short version of it.
    out = [...out.filter(o => saved.includes(o) || !holds(v, o)), v]
  }
  return out
}
const nameOf = (project: Project, id: string) => project.entities.find(e => e.id === id)?.name ?? ''

/** Saved notes that a kind of fact can update. Anything else that is alike only says that it is known. */
const HOME: Partial<Record<BibleFact['kind'], string>> = { plan: 'plan', decision: 'decision', thread: 'question', event: 'event' }

const planFields = (project: Project, p: Plan): Fields => ({
  text: p.text, chapter: p.chapter, reveal: p.reveal, why: p.why,
  who: (p.who ?? []).map(id => nameOf(project, id)).filter(Boolean),
  knows: (p.knows ?? []).map(k => nameOf(project, k.who)).filter(Boolean),
})

/** What the story says now about the record a proposal is for. Undefined when there is none. */
export function fieldsNow(project: Project, p: Pick<Proposal, 'kind' | 'record' | 'sort' | 'pair'>): Fields | undefined {
  if (p.kind === 'overview') return { text: project.overview?.[p.sort as 'premise'] ?? '' }
  if (p.kind === 'bond') {
    const [from, to] = p.pair!.map(n => entityNamed(project, n))
    const verbs = (from?.relationships ?? []).filter(r => r.to === to?.id).map(r => r.verb)
    return verbs.length ? { text: verbs.join('; ') } : undefined
  }
  if (!p.record) return undefined
  if (p.kind === 'entry') {
    const e = project.entities.find(e => e.id === p.record)
    return e && entryFields(e)
  }
  if (p.kind === 'plan') {
    const plan = project.plans?.find(o => o.id === p.record)
    return plan && planFields(project, plan)
  }
  if (p.kind === 'decision') {
    const d = project.decisions.find(d => d.id === p.record)
    return d && { text: d.text, why: d.reason }
  }
  if (p.kind === 'thread') {
    const t = project.threads.find(t => t.id === p.record)
    return t && { text: t.question }
  }
  if (p.kind === 'event') {
    const e = project.events.find(e => e.id === p.record)
    return e && { text: e.detail }
  }
  return undefined
}

export const entityNamed = (project: Project, name: string): Entity | undefined => {
  const is = (n: string) => n.trim().toLowerCase() === name.trim().toLowerCase()
  return project.entities.find(e => is(e.name)) ?? project.entities.find(e => e.aliases.some(is))
}

/** The parts of a proposal that rest on the facts alone. */
function basis(target: Target, facts: BibleFact[], project: Project, saved?: Chunk) {
  const home = HOME[target.kind]
  const record = target.entity?.id ?? (home && saved?.id.startsWith(`${home}:`) ? saved.source : undefined)
  const pair = target.kind === 'bond' ? ([target.facts[0].name!, target.facts[0].to!] as [string, string]) : undefined
  const about = { kind: target.kind, sort: target.sort, record, pair }
  const now = fieldsNow(project, about)
  const [first] = facts
  const extra: Fields = {}
  if (!['entry', 'bond', 'overview'].includes(target.kind)) {
    const last = <T,>(pick: (f: BibleFact) => T | undefined) => facts.map(pick).find(v => v !== undefined)
    // “John” is the John Hale the plan already names.
    const full = (said: string[]) => said.map(n => (entityNamed(project, n) ?? findEntity(project, n))?.name ?? n)
    Object.assign(extra, {
      why: line(now?.why) || last(f => f.why), chapter: last(f => f.chapter), reveal: last(f => f.reveal),
      year: last(f => f.year), season: last(f => f.season), place: last(f => f.place),
      who: both(now?.who as string[], full(facts.flatMap(f => f.who ?? []))), knows: both(now?.knows as string[], full(facts.flatMap(f => f.knows ?? []))),
    })
  }
  return {
    ...about, now, extra, home: Boolean(record && now),
    base: {
      id: `p-${stampOf(target.key)}`,
      category: categoryOf(target), name: target.name || first.name || '',
      standing: first.standing, facts: [...new Set(facts.map(f => f.id))], state: 'waiting' as const,
      kind: target.kind, ...(target.sort && { sort: target.sort }), ...(pair && { pair }), ...(record && now && { record }),
    },
  }
}

/** What the facts say, put together without an AI: every sentence, each once. */
function plainly(target: Target, facts: BibleFact[]): Fields {
  if (target.text && facts.length === target.facts.length) return { text: target.text }
  if (target.kind !== 'entry') return { text: [...new Set(facts.map(f => f.text))].join(target.kind === 'bond' ? ', ' : ' ') }
  const of = (field: string) => [...new Set(facts.filter(f => f.field === field).map(f => f.text))]
  return Object.fromEntries([
    ...TEXTS.map(f => [f, f === 'role' ? (of(f)[0] ?? '') : of(f).join(' ')]),
    ...LISTS.map(f => [f, of(f)]),
  ].filter(([, v]) => v.length))
}

function conflictsIn(value: unknown, target: Target, now: Fields | undefined, after: Fields, project: Project): Conflict[] {
  const scenes = new Set(project.parts.flatMap(p => p.chapters).flatMap(c => c.scenes).map(s => s.id))
  const found: Conflict[] = []
  for (const c of Array.isArray(value) ? (value as Loose[]) : []) {
    const field = target.kind !== 'entry' ? 'text' : (TEXTS.find(f => f === c?.field) ?? 'summary')
    const existing = line(c?.existing, 500)
    const imported = line(c?.imported, 500)
    if (!existing || !imported || found.some(o => o.field === field)) continue
    const was = line(now?.[field], 4_000)
    const will = line(after[field], 4_000)
    const where = line(c.where, 200).replace(/[[\]]/g, '')
    found.push({
      field, existing, imported,
      ...(scenes.has(where) && { scene: where }),
      nature: NATURES.find(n => n === c.nature) ?? 'contradiction',
      question: line(c.question, 400) || `Your story says: ${existing} The story bible says: ${imported} Which one is right?`,
      use: line(c.use, 4_000) || [will, imported].filter(Boolean).join(' '),
      keep: line(c.keep, 4_000) || was || existing,
      both: line(c.both, 4_000),
    })
  }
  return found
}

/** AIs like to write where they saw something into the text itself. */
const unlabelled = (project: Project, value: unknown, max: number) => {
  let text = line(value, max)
  if (/scene|\[|\bc\d+s\d+|\bE\d/i.test(text))
    for (const id of [...project.parts.flatMap(p => p.chapters).flatMap(c => c.scenes).map(s => s.id), 'c\\d+s\\d+', 'E\\d+'])
      text = text.replace(new RegExp(`,?\\s*\\(?(?:(?:as )?(?:seen|shown|mentioned|described|told) in\\s+)?\\[?\\b${id}\\b\\]?\\)?`, 'g'), '')
  return text.trim()
}

/** “Careful, logical” is two traits, and “calm and careful” says nothing new once both are there. */
function traitsOf(had: string[], more: string[]) {
  const out = [...had]
  for (const t of more.flatMap(t => t.split(/\s*[,;]\s*/)).filter(Boolean)) {
    const said = new Set(out.flatMap(o => termsOf(o)))
    const terms = termsOf(t)
    if (!out.some(o => o.toLowerCase() === t.toLowerCase()) && !(terms.length && terms.every(w => said.has(w)))) out.push(t)
  }
  return out
}

/** Turns one answer into a proposal. Whatever the AI leaves out or gets wrong, no fact is lost and nothing is overruled. */
function proposalOf(target: Target, facts: BibleFact[], answer: Loose | undefined, project: Project, saved: Batch['saved'], { strange = [], unexplained = [] }: { strange?: string[]; unexplained?: string[] } = {}): Proposal {
  const as = line(answer?.as, 60).replace(/[[\]]/g, '')
  const like = saved.get(as)
  // What a finished chapter tells already doesn't have to be planned.
  const written = target.kind === 'plan' && target.sort === 'event' && project.parts.some(p => p.chapters.some(c => c.scenes.some(s => s.id === as)))
  const { now, extra, base } = basis(target, facts, project, like)
  const given = (answer?.fields && typeof answer.fields === 'object' ? answer.fields : {}) as Loose
  const plain = plainly(target, facts)
  const known = Boolean(now && Object.values(now).some(v => !isEmpty(v)))
  let verdict = VERDICTS.find(v => v === answer?.verdict) ?? (known ? 'unsure' : 'new')

  let after: Fields = {}
  if (target.kind === 'entry') {
    for (const f of TEXTS) {
      const text = unlabelled(project, given[f], 4_000)
      if (text) after[f] = text
      // A new entry has to hold everything. For a known one, the AI saw that the story says it already.
      else if (!known && plain[f]) after[f] = plain[f]
    }
    for (const f of LISTS) after[f] = withNew((now?.[f] ?? []) as string[], names(given[f], 300), plain[f] as string[])
    after.traits = traitsOf((now?.traits ?? []) as string[], after.traits as string[])
    after.aliases = (after.aliases as string[]).filter(a => a.toLowerCase() !== target.name.toLowerCase())
  } else {
    const text = unlabelled(project, given.text, 4_000)
    after = { ...extra, text: text || (verdict === 'same' && known ? now!.text : plain.text) }
  }

  const conflicts = conflictsIn(answer?.conflicts, target, now, after, project)
  // When the plan and the document name different chapters, only the author can tell which.
  for (const f of ['chapter', 'reveal'] as const) {
    const [a, b] = [now?.[f], after[f]]
    if (target.kind !== 'plan' || typeof a !== 'number' || typeof b !== 'number' || a === b) continue
    const say = (n: number) => (n ? `Chapter ${n}` : 'Never')
    conflicts.push({
      field: f, existing: say(a), imported: say(b), nature: 'timeline', use: String(b), keep: String(a), both: '',
      question: f === 'chapter' ? `Does this happen in chapter ${a} or in chapter ${b}?` : 'When do readers find out?',
    })
  }
  if (verdict === 'conflict' && !conflicts.length) {
    // It saw a contradiction but didn't say which. The author gets both versions whole.
    const field = Object.keys(after).find(f => typeof after[f] === 'string' && !isEmpty(now?.[f]) && !alikeField(now?.[f], after[f]))
    if (field)
      conflicts.push({
        field, existing: String(now![field]), imported: String(plain[field] || after[field]), nature: 'contradiction',
        question: 'These two don’t go together. Which one is right?',
        use: String(after[field]), keep: String(now![field]), both: '',
      })
    else verdict = 'unsure'
  }
  // A name of the story that makes way for one it never heard of is a contradiction, whether the AI noticed or not.
  for (const f of target.kind === 'entry' ? TEXTS : (['text'] as const)) {
    const [was, will] = [line(now?.[f], 4_000), line(after[f], 4_000)]
    const fresh = strange.find(n => will.includes(n) && !was.includes(n))
    const gone = fresh && project.entities.flatMap(e => [e.name, ...e.aliases]).find(n => was.includes(n) && !will.includes(n) && n !== target.name && !target.entity?.aliases.includes(n))
    if (!gone || conflicts.some(c => c.field === f)) continue
    conflicts.push({
      field: f, existing: was, imported: line(plain[f], 4_000) || will, nature: 'contradiction', use: will, keep: was, both: '',
      question: `Your story says “${gone}”. The story bible says “${fresh}”. Which one is right?`,
    })
  }
  // And one that got lost on the way is not “already there”.
  const lost = known ? unexplained.filter(n => !JSON.stringify([after, conflicts]).includes(n)) : []
  if (lost.length && !conflicts.length) verdict = 'unsure'
  if (conflicts.length) verdict = 'conflict'
  // Unsure, and nothing proposed: the author has to see what the document says to answer anything.
  if (verdict === 'unsure' && target.kind === 'entry')
    for (const f of TEXTS) if (plain[f] && (!after[f] || lost.some(n => line(plain[f], 4_000).includes(n)))) after[f] = [now?.[f], plain[f]].filter(Boolean).join(f === 'role' ? ', ' : ' ')

  const disputed = new Set(conflicts.map(c => c.field))
  const differs = Object.fromEntries(Object.entries(after).filter(([f, v]) => !isEmpty(v) && !disputed.has(f) && !alikeField(v, now?.[f])))
  const changed = Object.keys(differs).length > 0
  if (verdict === 'same' && !known && !like && !written) verdict = 'new'
  // Something alike is saved, but as another kind of note. The author still sees where it stands.
  if (!conflicts.length && verdict !== 'unsure') {
    if (known && !changed) verdict = 'same'
    else if (!known && verdict !== 'same') verdict = 'new'
    else if (known && (verdict === 'new' || verdict === 'same')) verdict = 'detail'
  }

  const changes = (Array.isArray(answer?.changes) ? (answer.changes as Loose[]) : [])
    .map(c => ({ how: HOWS.find(h => h === c?.how) ?? 'added', text: line(c?.text, 200) }) as Change)
    .filter(c => c.text)
    .slice(0, 6)
  for (const f of TEXTS) {
    const was = termsOf(line(now?.[f], 4_000))
    const will = new Set(termsOf(line(differs[f], 4_000)))
    if (was.length > 5 && will.size && was.filter(t => will.has(t)).length < was.length / 2)
      changes.push({ how: 'changed', text: 'Much of the old wording is gone. Check that nothing you need is missing.' })
  }

  const ask = lost.length
    ? `“${lost[0]}” is nowhere in your story yet. Is it something new, or another name for something you have?`
    : line(answer?.ask, 400)
  const before = Object.fromEntries([...Object.keys(differs), ...disputed].map(f => [f, now?.[f]]).filter(([, v]) => !isEmpty(v as Fields[string])))
  const sure = facts.reduce((n, f) => n + f.sure, 0) / facts.length
  return {
    ...base, verdict, before, after: verdict === 'same' ? {} : differs, conflicts, changes,
    why: line(answer?.why, 400), sure: Math.round(Math.min(sure, answer ? share(answer.c, 0.8) : 0.5) * 100) / 100,
    ...(!conflicts.length && (ask || verdict === 'unsure') && { ask: ask || 'I couldn’t tell how this fits your story. Is it right as it stands here?' }),
  }
}

/** The tasks an answer left out. */
export const missing = (batch: Batch, reply: string) => {
  const told = new Set(objectsIn(reply).flatMap(o => [line(o.t, 10), ...names(o.also)]))
  return [...batch.tasks].filter(([id]) => !told.has(id)).map(([, t]) => t.target)
}

export function proposalsIn(batch: Batch, reply: string, project: Project): Proposal[] {
  const answers = new Map(objectsIn(reply).map(o => [line(o.t, 10), o]))
  const taken = new Set<string>()
  const out: Proposal[] = []
  for (const [id, task] of batch.tasks) {
    const { target } = task
    if (taken.has(id)) continue
    const answer = answers.get(id)
    // Only like goes with like, or a secret could end up in an open note.
    const also = names(answer?.also)
      .filter(o => o !== id && !taken.has(o))
      .flatMap(o => (batch.tasks.get(o) ? [[o, batch.tasks.get(o)!.target] as const] : []))
      .filter(([, t]) => target.kind !== 'entry' && t.kind === target.kind && t.sort === target.sort && t.name === target.name || HOME[target.kind] && t.kind === target.kind && t.sort === target.sort)
      .filter(([, t]) => t.facts[0].standing === target.facts[0].standing)
    also.forEach(([o]) => taken.add(o))
    out.push(proposalOf(target, [...target.facts, ...also.flatMap(([, t]) => t.facts)], answer, project, batch.saved, task))
  }
  return out
}

/** A new tie between two people needs no comparing: nothing is saved between them yet. */
export function plainBond(target: Target, project: Project): Proposal | undefined {
  if (target.kind !== 'bond' || new Set(target.facts.map(f => f.text.toLowerCase())).size > 1) return undefined
  const { now, base } = basis(target, target.facts, project)
  const { text, sure } = target.facts[0]
  if (now && now.text !== text) return undefined
  return {
    ...base, verdict: now ? 'same' : 'new', before: {}, after: now ? {} : { text }, conflicts: [], changes: [],
    why: '', sure,
  }
}

const settled = (c: Conflict) => c.choice && (c.choice !== 'own' || Boolean(c.own?.trim()))
/** Contradictions the author hasn't answered yet. */
export const unanswered = (p: Proposal) => p.conflicts.filter(c => !settled(c))

/** The parts as they will be saved, with the author's answers worked in. */
export function finalFields(p: Proposal): Fields {
  const fields = Object.fromEntries(Object.entries(p.after).filter(([f]) => !p.skip?.includes(f))) as Fields
  for (const c of p.conflicts) {
    const text = c.choice === 'own' ? c.own : c.choice === 'use' ? c.use : c.choice === 'both' ? c.both : c.choice === 'keep' ? c.keep : undefined
    if (text === undefined) continue
    fields[c.field] = c.field === 'chapter' || c.field === 'reveal' ? parseInt(text.replace(/\D/g, ''), 10) || 0 : text
  }
  return fields
}

/** The story changed after the two were compared, so what the author was shown is no longer what is there. */
export function movedOn(project: Project, p: Proposal) {
  // Somebody of that name was added meanwhile.
  if (p.kind === 'entry' && !p.record) return Boolean(entityNamed(project, p.name))
  const now = fieldsNow(project, p)
  if (!now) return Boolean(p.record || Object.keys(p.before).length)
  return [...Object.keys(p.after), ...p.conflicts.map(c => c.field)].some(f => !alikeField(now[f], p.before[f]))
}

/** Can be saved without a closer look. */
export const isPlain = (project: Project, p: Proposal) =>
  p.state === 'waiting' && p.verdict !== 'same' && p.verdict !== 'unsure' && !p.conflicts.length && !movedOn(project, p)
