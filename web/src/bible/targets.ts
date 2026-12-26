import { remember, stampOf, type Chunk } from '@/memory/chunks'
import { findEntity } from '@/memory/notes'
import { findWords, termsOf } from '@/memory/search'
import type { Entity, Project } from '@/utils/types'
import { packed } from './source'
import type { BibleFact, Fields, Joined, Same } from './types'

/** Facts that belong to one record, or could. */
export interface Target {
  /** Stays the same as long as it is about the same thing. */
  key: string
  kind: BibleFact['kind']
  sort?: BibleFact['sort']
  name: string
  /** The entry it is about, when the story has it already. */
  entity?: Entity
  facts: BibleFact[]
  /** All its facts in one wording. */
  text?: string
}

const low = (text: string) => text.trim().toLowerCase()

/** Everyone and everything the facts name, in groups of names that mean the same one. */
export function groupsOf(facts: BibleFact[], pairs: Same[] = []) {
  const parent = new Map<string, string>()
  const root = (name: string): string => {
    const up = parent.get(name)
    if (up === undefined || up === name) return name
    const top = root(up)
    parent.set(name, top)
    return top
  }
  const join = (a: string, b: string) => {
    const [x, y] = [root(low(a)), root(low(b))]
    if (x !== y) parent.set(y, x)
  }
  const entries = facts.filter(f => f.kind === 'entry')
  entries.forEach(f => parent.has(low(f.name!)) || parent.set(low(f.name!), low(f.name!)))
  // “The Nawab” of two families must not become one, so another name only counts when nobody else claims it.
  const claims = new Map<string, Set<string>>()
  const aliases = entries.filter(f => f.field === 'aliases')
  aliases.forEach(f => claims.set(low(f.text), (claims.get(low(f.text)) ?? new Set()).add(low(f.name!))))
  aliases.forEach(f => claims.get(low(f.text))!.size === 1 && join(f.name!, f.text))
  pairs.forEach(p => join(p.a, p.b))

  const groups = new Map<string, { names: string[]; facts: BibleFact[] }>()
  for (const f of entries) {
    const key = root(low(f.name!))
    const group = groups.get(key) ?? { names: [], facts: [] }
    groups.set(key, group)
    if (!group.names.some(n => low(n) === low(f.name!))) group.names.push(f.name!)
    group.facts.push(f)
  }
  /** The names of whoever goes by this one, the most used first. */
  const allOf = (name: string) => {
    const key = root(low(name))
    const known = groups.get(key)?.names ?? []
    const paired = pairs.flatMap(p => [p.a, p.b]).filter(n => root(low(n)) === key)
    return [...new Set([name, ...known, ...paired])]
  }
  return { groups, allOf }
}

const nameIn = (project: Project, all: string[]) => {
  const exact = all.map(n => project.entities.find(e => [e.name, ...e.aliases].some(a => low(a) === low(n)))).find(Boolean)
  // “Jay” may stand for Jahanzaib Khan, but “Khan” in “Mr Khan the grocer” doesn't.
  return exact ?? all.filter(n => !n.includes(' ')).map(n => findEntity(project, n)).find(Boolean)
}

const LINES = (f: BibleFact) => !['entry', 'bond', 'overview'].includes(f.kind)

/** Sorts facts by the record they belong to. The same facts and story always give the same targets. */
export function targetsOf(facts: BibleFact[], project: Project, pairs: Same[] = [], joined: Joined[] = []): Target[] {
  const { groups, allOf } = groupsOf(facts, pairs)
  const targets: Target[] = []
  for (const { names, facts: mine } of groups.values()) {
    const entity = nameIn(project, allOf(names[0]))
    const count = (pick: (f: BibleFact) => string) => {
      const tally = new Map<string, number>()
      mine.forEach(f => tally.set(pick(f), (tally.get(pick(f)) ?? 0) + 1))
      return [...tally].sort((a, b) => b[1] - a[1])[0][0]
    }
    const name = entity?.name ?? count(f => f.name!)
    // Two names in the document can turn out to be one entry of the story.
    const same = entity && targets.find(t => t.entity === entity)
    const others: BibleFact[] = names
      .filter(n => low(n) !== low(name) && !mine.some(f => f.field === 'aliases' && low(f.text) === low(n)))
      .map(n => ({ ...mine.find(f => f.name === n)!, field: 'aliases', text: n }))
    if (same) same.facts.push(...mine, ...others)
    else
      targets.push({
        key: `entry:${entity?.id ?? low(name)}`, kind: 'entry', sort: entity?.kind ?? (count(f => f.sort!) as Entity['kind']),
        name, entity, facts: [...mine, ...others],
      })
  }

  const bonds = new Map<string, Target>()
  for (const f of facts.filter(f => f.kind === 'bond')) {
    const [from, to] = [f.name!, f.to!].map(n => {
      const all = allOf(n).map(low)
      return nameIn(project, allOf(n))?.name ?? targets.find(t => t.facts.some(o => all.includes(low(o.name!))))?.name ?? n
    })
    if (low(from) === low(to)) continue
    // Told from the other side, it is still the same bond, but it reads the other way round.
    const key = `bond:${low(from)}>${low(to)}`
    const back = bonds.get(`bond:${low(to)}>${low(from)}`)
    // Friends of each other are said once.
    const kept = back?.facts.some(o => low(o.text) === low(f.text)) ? back : bonds.get(key)
    if (kept) kept.facts.push(kept === back ? { ...f, name: to, to: from } : f)
    else bonds.set(key, { key, kind: 'bond', name: `${from} and ${to}`, facts: [{ ...f, name: from, to }] })
  }
  targets.push(...bonds.values())

  const parts = new Map<string, Target>()
  for (const f of facts.filter(f => f.kind === 'overview')) {
    const kept = parts.get(f.sort!)
    if (kept) kept.facts.push(f)
    else parts.set(f.sort!, { key: `overview:${f.sort}`, kind: 'overview', sort: f.sort, name: f.sort!, facts: [f] })
  }
  targets.push(...parts.values())

  // A document says the same thing in many places. What is worded nearly alike is one line with several sources.
  const lines: { target: Target; terms: Set<string> }[] = []
  const groupOf = new Map<string, Target>()
  for (const { ids, text } of joined) {
    const mine = facts.filter(f => ids.includes(f.id) && !groupOf.has(f.id))
    const [first] = mine
    // One wording can't be right for an idea and a decision, or for a secret and what everyone knows.
    if (mine.length < 2 || mine.length < ids.length || !LINES(first) || mine.some(f => f.kind !== first.kind || f.sort !== first.sort || f.standing !== first.standing)) continue
    const target: Target = { key: `line:${first.id}`, kind: first.kind, sort: first.sort, name: first.name ?? '', facts: mine, text }
    mine.forEach(f => groupOf.set(f.id, target))
    lines.push({ terms: new Set(termsOf(text)), target })
  }
  for (const f of facts) {
    if (!LINES(f) || groupOf.has(f.id)) continue
    const terms = new Set(termsOf(f.text))
    const twin = lines.find(({ target: t, terms: other }) => {
      if (t.kind !== f.kind || t.sort !== f.sort || t.facts[0].standing !== f.standing) return false
      const shared = [...terms].filter(w => other.has(w)).length
      return terms.size > 3 && shared / Math.max(terms.size, other.size) >= 0.85
    })
    if (twin) twin.target.facts.push(f)
    else lines.push({ terms, target: { key: `line:${f.id}`, kind: f.kind, sort: f.sort, name: f.name ?? '', facts: [f] } })
  }
  targets.push(...lines.map(l => l.target))
  return targets
}

export const stampOfFacts = (t: Target) => stampOf(t.facts.map(f => `${f.id}${f.text}`).sort().join('|'))

/** What a comparison is asked about at once, with the labels its answer will use. */
export interface Batch {
  context: string
  tasks: Map<string, { target: Target; facts: Map<string, BibleFact>; strange: string[]; unexplained: string[] }>
  /** Saved notes it was shown. */
  saved: Map<string, Chunk>
}

const NOTES = new Set(['plan', 'secret', 'question', 'decision', 'event', 'overview', 'rule', 'fact', 'bond', 'person', 'place', 'thing', 'group'])
const clip = (text: string, most: number) => (text.length > most ? `${text.slice(0, text.lastIndexOf(' ', most))}…` : text)

export const entryFields = (e: Entity): Fields => ({
  role: e.role, summary: e.summary, past: e.past, wants: e.wants, speech: e.speech, traits: e.traits, aliases: e.aliases,
  knows: e.knows, unaware: e.unaware,
})
const told = (fields: Fields) =>
  JSON.stringify(Object.fromEntries(Object.entries(fields).filter(([, v]) => (Array.isArray(v) ? v.length : v))))

/** Neighbours in meaning go together, so that repeats meet in one request and are answered once. */
function besideEachOther(targets: Target[]) {
  const left = targets.map(target => ({ target, terms: new Set(termsOf(target.facts[0].text)) }))
  const out: Target[] = []
  let at = left.shift()
  while (at) {
    out.push(at.target)
    const { terms } = at
    let best = 0
    let most = -1
    left.forEach((other, i) => {
      const shared = [...other.terms].filter(w => terms.has(w)).length / Math.sqrt(other.terms.size || 1)
      if (shared > most) [best, most] = [i, shared]
    })
    at = left.splice(best, 1)[0]
  }
  return out
}

/** Writes the requests that lay facts beside the story. Only what may matter to each is sent, never the whole story. */
/** Names the document uses that are nowhere in the story. They may be new, or another name for something it has. */
function strangersIn(targets: Target[], project: Project, chunks: Chunk[]) {
  const names = new Set<string>()
  for (const f of targets.flatMap(t => t.facts)) {
    // The first word of a sentence is always written large, so it says nothing.
    for (const sentence of f.text.split(/(?<=[.!?:])\s+/))
      for (const [name] of sentence.replace(/^\P{L}*[\p{L}’']+/u, '').matchAll(/(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{N}&]+(?: \p{Lu}[\p{L}\p{N}&]+)*/gu)) names.add(name)
  }
  const known = new Set(
    [...chunks.map(c => `${c.title} ${c.body}`), ...project.entities.flatMap(e => [e.name, ...e.aliases])]
      .join(' ').match(/\p{Lu}[\p{L}\p{N}&]+/gu) ?? [],
  )
  const strange = [...names].filter(n => n.split(' ').some(w => !known.has(w)))
  return (t: Target) => {
    const said = t.facts.map(f => f.text).join(' ')
    const mine = strange.filter(n => said.includes(n))
    return mine.filter(n => !mine.some(o => o !== n && o.includes(n))).slice(0, 6)
  }
}

export function batchesOf(targets: Target[], project: Project, letters: number, answers: Record<string, string> = {}): Batch[] {
  const { chunks } = remember(project)
  const notes = chunks.filter(c => NOTES.has(c.kind))
  const prose = chunks.filter(c => c.kind === 'prose' || c.kind === 'summary')
  const seen = (t: Target) => {
    const words = `${t.name} ${t.facts.map(f => f.text).join(' ')}`.slice(0, 1_500)
    // Its own entry is given in full, so it isn't also given as a find.
    const own = (c: Chunk) => t.entity && c.source === t.entity.id && c.kind !== 'bond'
    return {
      notes: findWords(notes, words, 8).map(f => f.chunk).filter(c => !own(c)).slice(0, t.kind === 'entry' ? 2 : 4),
      pages: findWords(prose, words, t.kind === 'entry' ? 3 : 1).map(f => f.chunk),
    }
  }
  const strange = strangersIn(targets, project, chunks)
  const introduced = new Set(targets.filter(t => t.kind === 'entry' && t.sort === 'character').flatMap(t => [t.name, ...t.facts.flatMap(f => [f.name!, ...(f.field === 'aliases' ? [f.text] : [])])].flatMap(n => [low(n), low(n).replace(/^the /, '')])))
  const saves = (t: Target): string => {
    if (t.kind === 'entry') return t.entity ? told(entryFields(t.entity)) : ''
    if (t.kind === 'overview') return project.overview?.[t.sort as 'premise'] ?? ''
    if (t.kind !== 'bond') return ''
    const [from, to] = [t.facts[0].name!, t.facts[0].to!].map(n => nameIn(project, [n]))
    return (from?.relationships ?? []).filter(r => r.to === to?.id).map(r => r.verb).join('; ')
  }
  const kindName = (t: Target) =>
    ({ character: 'person', location: 'place', item: 'thing', faction: 'group', lore: 'rule' } as Record<string, string>)[t.sort ?? ''] ??
    (t.kind === 'overview' || t.kind === 'plan' ? t.sort! : t.kind === 'thread' ? 'question' : t.kind)

  const written = targets.map(target => {
    const { notes: near, pages } = seen(target)
    const saved = saves(target)
    const size = target.facts.reduce((n, f) => n + f.text.length + 20, 0) + saved.length + near.length * 260 + pages.length * 420 + 120
    return { target, near, pages, saved, size }
  })
  const entries = written.filter(w => w.target.kind === 'entry')
  const order = new Map(besideEachOther(targets.filter(t => t.kind !== 'entry')).map((t, i) => [t, i]))
  const others = written.filter(w => order.has(w.target)).sort((a, b) => order.get(a.target)! - order.get(b.target)!)

  return [...packed(entries, w => w.size, letters, 6), ...packed(others, w => w.size, letters, 14)].map(group => {
    const tasks: Batch['tasks'] = new Map()
    const saved: Batch['saved'] = new Map()
    const labels = new Map<string, string>()
    const passages: string[] = []
    // A note that matters to several is written out once.
    const label = (c: Chunk) => {
      let l = labels.get(c.id)
      if (!l) {
        const page = c.kind === 'prose'
        l = page ? c.source : `E${saved.size + 1}`
        if (!page) saved.set(l, c)
        labels.set(c.id, l)
        const status = c.status === 'proposed' ? ', only an idea' : c.status === 'rejected' ? ', ruled out' : ''
        passages.push(`[${l}] (${page ? `chapter ${c.chapter}` : `${c.kind}${status}`}) ${c.title && !page ? `${c.title}: ` : ''}${clip(c.body.replace(/\s+/g, ' '), page ? 400 : 240)}`)
      }
      return l
    }
    let n = 0
    const said = group.map(({ target, near, pages, saved: has }, i) => {
      const id = `T${i + 1}`
      const facts = new Map(target.facts.map(f => [`F${++n}`, f]))
      const names = strange(target)
      // Whoever the document introduces itself needs no question.
      const unexplained = names.filter(n => !introduced.has(low(n)))
      tasks.set(id, { target, facts, strange: names, unexplained })
      const see = [...new Set([...near, ...pages].map(label))]
      return [
        `<task id="${id}" kind="${kindName(target)}"${target.name && target.kind !== 'overview' ? ` name="${target.name.replace(/"/g, '')}"` : ''}>`,
        `saved: ${has || 'nothing'}`,
        ...(target.text ? [['F' + (n - facts.size + 1), { ...target.facts[0], text: target.text, why: undefined }] as const] : [...facts]).map(([l, f]) => `${l}${f.field ? ` (${f.field})` : ''}${f.standing === 'proposed' ? ' (only an idea)' : ''}: ${f.text}${f.why ? ` Because: ${f.why}` : ''}`),
        unexplained.length > 0 && `new names: ${unexplained.join(', ')}`,
        see.length > 0 && `may matter: ${see.join(', ')}`,
        answers[target.key] && `The author answered: ${answers[target.key]}`,
        '</task>',
      ].filter(Boolean).join('\n')
    })
    return {
      tasks, saved,
      context: `${passages.length ? `<story>\n${passages.join('\n')}\n</story>\n\n` : ''}${said.join('\n\n')}`,
    }
  })
}

/** What the AI is asked about names. Undefined when there is nothing to match. */
export function matchOf(facts: BibleFact[], project: Project) {
  const targets = targetsOf(facts, project).filter(t => t.kind === 'entry')
  const fresh = targets.filter(t => !t.entity)
  if (!fresh.length || targets.length + project.entities.length < 2) return undefined
  const labels = new Map<string, string>()
  const about = (role: string, summary: string) => clip([role, summary].filter(Boolean).join('. '), 140)
  const lines = [
    ...fresh.map((t, i) => {
      labels.set(`N${i + 1}`, t.name)
      const of = (field: string) => t.facts.find(f => f.field === field)?.text ?? ''
      return `N${i + 1} (${t.sort}) ${t.name}: ${about(of('role'), of('summary') || t.facts[0].text)}`
    }),
    ...project.entities.map((e, i) => {
      labels.set(`E${i + 1}`, e.name)
      return `E${i + 1} (${e.kind}) ${[e.name, ...e.aliases].join(', ')}: ${about(e.role, e.summary)}`
    }),
  ]
  return { labels, context: lines.join('\n'), of: stampOf(fresh.map(t => t.name).sort().join('|')) }
}

const labelled = (facts: BibleFact[], write: (f: BibleFact) => string) => {
  const labels = new Map(facts.map((f, i) => [`F${i + 1}`, f]))
  return { labels, lines: [...labels].map(([l, f]) => `${l} ${write(f)}`).join('\n') }
}

/** Everything that would be read openly, next to what is kept back, to find what gives a secret away. */
export function veilsOf(facts: BibleFact[], letters: number) {
  const secrets = facts.filter(f => (f.kind === 'plan' && ['secret', 'twist', 'death'].includes(f.sort!)) || (f.kind === 'overview' && f.sort === 'ending'))
  const open = facts.filter(f => (['entry', 'bond', 'event'].includes(f.kind) && f.field !== 'aliases') || (f.kind === 'overview' && f.sort !== 'ending'))
  if (!secrets.length) return []
  const kept = packed(secrets, f => f.text.length + 5, letters / 2)[0]
  const known = new Map(kept.map((f, i) => [`S${i + 1}`, f]))
  const list = [...known].map(([l, f]) => `${l} ${f.text}`).join('\n')
  const write = (f: BibleFact) => (f.kind === 'bond' ? `${f.name} ${f.text} ${f.to}` : f.name ? `${f.name}${f.field ? ` (${f.field})` : ''}: ${f.text}` : f.text)
  // A light AI loses the thread in a long list.
  return packed(open, f => write(f).length + 5, letters / 5).map(some => {
    const { labels, lines } = labelled(some, write)
    return { labels, known, context: `<secrets>\n${list}\n</secrets>\n\n<facts>\n${lines}\n</facts>` }
  })
}

/** Facts of one kind side by side, to find the ones that make one point. */
export function siftsOf(facts: BibleFact[], letters: number) {
  const kinds = new Map<string, BibleFact[]>()
  for (const f of facts) {
    if (!LINES(f)) continue
    const kind = [f.kind, f.sort, f.standing].join()
    kinds.set(kind, [...(kinds.get(kind) ?? []), f])
  }
  return [...kinds.values()]
    .flatMap(some => packed(some, f => f.text.length + 5, letters))
    .filter(some => some.length > 1)
    .map(some => {
      const { labels, lines } = labelled(some, f => f.text + (f.chapter ? ` (chapter ${f.chapter})` : ''))
      return { labels, context: lines }
    })
}

/** The facts an answer says give a secret away. It has to name the secret, and the two must have more in common than names. */
export function veilIn(reply: Record<string, unknown>[], labels: Map<string, BibleFact>, known: Map<string, BibleFact>) {
  const names = new Set([...labels.values()].flatMap(f => termsOf(`${f.name ?? ''} ${f.to ?? ''}`)))
  return reply.flatMap(o => (o.hide && typeof o.hide === 'object' ? Object.entries(o.hide) : [])).flatMap(([l, secret]) => {
    const [fact, kept] = [labels.get(l), known.get(String(secret))]
    if (!fact || !kept) return []
    const said = new Set(termsOf(kept.text))
    return termsOf(fact.text).some(t => said.has(t) && !names.has(t)) ? [fact.id] : []
  })
}

/** The points an answer made of several facts. One wording for several is only taken when it still says what each did. */
export function joinsIn(reply: Record<string, unknown>[], labels: Map<string, BibleFact>): Joined[] {
  return reply.flatMap(o => {
    const text = typeof o.text === 'string' ? o.text.replace(/\s+/g, ' ').trim().slice(0, 1_200) : ''
    const has = new Set(termsOf(text))
    const ids = (Array.isArray(o.join) ? o.join : [])
      .flatMap(l => labels.get(String(l)) ?? [])
      .filter(f => {
        const terms = [...new Set(termsOf(f.text))]
        return terms.filter(t => has.has(t)).length >= terms.length * 0.5
      })
      .map(f => f.id)
    return new Set(ids).size > 1 ? [{ ids: [...new Set(ids)], text }] : []
  })
}
