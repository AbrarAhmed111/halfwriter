import type { Entity, EntityKind } from './types'
import { uid } from './text'

const words = (list: string) => new Set(list.split(' '))

const COMMON = words(
  'i the and but she her his he they we you it then there their this that these those when what where which while who whose why how with without from for into its was were had has have did does do yes no not nobody somebody nothing something everything everyone behind above below under over after before once one two three four five six seven eight nine ten every even only still outside inside perhaps maybe eventually finally suddenly instead chapter part scene spring summer autumn winter monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december god oh ah english french german',
)
const TITLES = words(
  'mr mrs ms miss dr sir lord lady king queen prince princess captain father mother brother sister uncle aunt old saint professor general colonel sergeant',
)
/** Endings that settle what a name is. */
const ENDINGS: [EntityKind, Set<string>][] = [
  [
    'location',
    words(
      'street road lane avenue square river lake sea bay harbour harbor mountain mount hill hills valley forest wood woods castle palace manor tower bridge island isle point city town village desert inn tavern station kingdom',
    ),
  ],
  [
    'faction',
    words(
      'order guild council ministry army legion clan company brotherhood sisterhood society church',
    ),
  ],
  ['lore', words('war battle age prophecy law curse')],
]
const PLACED =
  /(?:^|\s)(?:in|at|near|outside|around|across|above|leave|leaves|leaving|left|reach|reached|visit|visited)\s+$/i
const TOWARD = /(?:^|\s)(?:to|from|toward|towards|of|through|beyond)\s+$/i
const SPEECH =
  'said|asked|replied|whispered|shouted|snapped|told|cried|called|answered|murmured|muttered|laughed|smiled|nodded|looked|stared|stood|sat|turned|walked|ran|felt|thought|knew|heard|saw|took|held|did|had|was|could|would'
const ACTS = new RegExp(`^(?:[’']s\\b|\\s+(?:${SPEECH}|\\p{Ll}{3,}ed)\\b)`, 'u')
const SAID =
  /(?:said|asked|replied|whispered|shouted|told|cried|called|answered|murmured|muttered)\s+$/i
const KIN =
  'wife|husband|son|daughter|mother|father|brother|sister|uncle|aunt|grandfather|grandmother|cousin|friend'

interface Seen {
  count: number
  /** Times it stood where a capital letter has to mean a name. */
  mid: number
  place: number
  person: number
}

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const safe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Finds a name as a whole word. “The old man” may start a sentence or not. */
export const nameTest = (names: string[]) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${names.map(n => safe(n).replace(/^the /i, '[Tt]he ')).join('|')})(?![\\p{L}\\p{N}])`,
    'u',
  )

/** The first sentence that names someone. Their own story introduces them best. */
function introduction(paragraphs: string[], test: RegExp) {
  const sentences = paragraphs
    .filter(p => test.test(p))
    .flatMap(p => p.split(/(?<=[.!?][”’"')]*)\s+/))
    .filter(s => test.test(s) && s.length > 30)
  // What people say makes little sense on its own.
  const best = sentences.find(s => !/[“”"]/.test(s)) ?? sentences[0] ?? ''
  return best.length > 240 ? `${best.slice(0, best.lastIndexOf(' ', 239))}…` : best
}

/** Finds the people, places and other names in a story by how the sentences use them. */
export function findNames(paragraphs: string[]): Entity[] {
  const text = paragraphs.join('\n')
  const lower = new Map<string, number>()
  for (const [word] of text.matchAll(/(?<![\p{L}’'])\p{Ll}+/gu))
    lower.set(word, (lower.get(word) ?? 0) + 1)

  const seen = new Map<string, Seen>()
  for (const m of text.matchAll(
    /(?<![\p{L}\p{N}’'])\p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?(?: \p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?)*/gu,
  )) {
    let name = m[0].split(' ')
    let at = m.index
    const drop = () => {
      at += name[0].length + 1
      name = name.slice(1)
    }
    while (name.length && COMMON.has(name[0].toLowerCase())) drop()
    // “Father Thomas” is Thomas, but “Mr Tull” is only ever called that.
    while (name.length > 1 && TITLES.has(name[0].toLowerCase())) drop()
    while (name.length && COMMON.has(name[name.length - 1].toLowerCase())) name = name.slice(0, -1)
    if (
      !name.length ||
      (name.length === 1 && (name[0].length < 3 || TITLES.has(name[0].toLowerCase())))
    )
      continue
    const key = name.join(' ')
    const before = text.slice(Math.max(0, at - 24), at)
    const after = text.slice(at + key.length, at + key.length + 24)
    const entry = seen.get(key) ?? { count: 0, mid: 0, place: 0, person: 0 }
    entry.count++
    if (/[\p{L},;]\s+$/u.test(before)) entry.mid++
    if (PLACED.test(before)) entry.place += 2
    else if (TOWARD.test(before)) entry.place++
    if (ACTS.test(after) || SAID.test(before)) entry.person += 2
    seen.set(key, entry)
  }

  // Ordinary words that only got a capital by starting a sentence.
  for (const [name, s] of seen) {
    const plain = lower.get(name.toLowerCase()) ?? 0
    if (!s.mid || (!name.includes(' ') && plain >= s.mid)) seen.delete(name)
  }

  // “Thomas” and “Thomas Hale” are one man. “Hale” alone could be the whole family.
  const aliases = new Map<string, string[]>()
  const full = [...seen.keys()].filter(n => n.includes(' '))
  const add = (to: Seen, from: Seen) => {
    to.count += from.count
    to.mid += from.mid
    to.place += from.place
    to.person += from.person
  }
  for (const [name, s] of [...seen]) {
    if (name.includes(' ')) continue
    const firsts = full.filter(f => f.startsWith(`${name} `))
    const lasts = full.filter(f => f.endsWith(` ${name}`))
    if (firsts.length === 1) {
      add(seen.get(firsts[0])!, s)
      aliases.set(firsts[0], [name])
      seen.delete(name)
    } else if (firsts.length || lasts.length) {
      if (!firsts.length && lasts.length === 1) add(seen.get(lasts[0])!, s)
      seen.delete(name)
    }
  }

  // Some people never get a name: “the old man”.
  for (const [name, count] of [
    ...text.matchAll(
      /\bthe ((?:old|young|little|blind|tall) (?:man|woman|lady|boy|girl|king|queen|witch|priest))\b/gi,
    ),
  ].reduce(
    (all, m) => all.set(m[1].toLowerCase(), (all.get(m[1].toLowerCase()) ?? 0) + 1),
    new Map<string, number>(),
  ))
    if (count >= 5) seen.set(`The ${name}`, { count, mid: count, place: 0, person: count })

  const kindOf = (name: string, s: Seen): EntityKind => {
    const last = name.split(' ').pop()!.toLowerCase()
    const ending = ENDINGS.find(([, set]) => name.includes(' ') && set.has(last))
    if (ending) return ending[0]
    return s.place > s.person && s.place / s.count >= 0.4 ? 'location' : 'character'
  }

  const found = [...seen]
    .filter(([, s]) => s.count > 1)
    .sort((a, b) => b[1].count - a[1].count)
    .map(([name, s]): Entity => {
      const kind = kindOf(name, s)
      const also = aliases.get(name) ?? []
      const called = [name, ...also].map(safe).join('|')
      let role = ''
      if (kind === 'character') {
        const job = text.match(
          new RegExp(
            `\\ban? ((?:\\p{Ll}+ )?\\p{Ll}+) (?:named|called) (?:${called})(?!\\p{L})`,
            'u',
          ),
        )
        const kin = text.match(
          new RegExp(
            `\\b(?:his|her|their) (?:(?:only|eldest|youngest|older|younger|late) )?(${KIN}),? (?:${called})(?!\\p{L})`,
            'u',
          ),
        )
        role = upper(job?.[1] ?? kin?.[1] ?? '')
      }
      return {
        id: uid(name.toLowerCase().replace(/[^\p{L}\d]+/gu, '-')),
        kind,
        name,
        aliases: also,
        role,
        summary: introduction(paragraphs, nameTest([name, ...also])),
        traits: [],
        appears: [],
      }
    })
  const lead = found.find(e => e.kind === 'character')
  if (lead) lead.role = 'Main character'
  const many: Record<EntityKind, number> = {
    character: 0,
    location: 0,
    item: 0,
    faction: 0,
    lore: 0,
  }
  return found.filter(e => ++many[e.kind] <= 24)
}
