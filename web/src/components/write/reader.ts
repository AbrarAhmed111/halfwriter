import type { Fact, Project } from '@/utils/types'
import { locate, toPlain, uid } from '@/utils/text'

/** Lines that, once kept, tell the Story Brain something new. */
const triggers: { has: string; entity: string; text: string; confidence: number }[] = [
  {
    has: 'line of gold beneath the door',
    entity: 'door',
    text: 'Someone with a light is behind the Warden’s Door.',
    confidence: 0.93,
  },
  {
    has: '“Daniel?” she said',
    entity: 'emily',
    text: 'Emily calls Daniel’s name at the door.',
    confidence: 0.97,
  },
  {
    has: 'You took long enough',
    entity: 'daniel',
    text: 'Daniel is alive behind the Warden’s Door.',
    confidence: 0.95,
  },
  {
    has: 'three hundred miles of road',
    entity: 'emily',
    text: 'Emily has mapped three hundred miles of road to find him.',
    confidence: 0.82,
  },
  {
    has: 'He had grown a beard',
    entity: 'daniel',
    text: 'Daniel has a beard now.',
    confidence: 0.96,
  },
]

const COMMON = new Set(
  'The And But She Her His They Then There Their This That When What Where Which While Who Why How Not Nobody Somebody Nothing Something Everything With Without From For Into Its Was Were Had Has Have Did Does Yes Behind Above Below Under Over After Before Once One Two Three Every Even Only Still Outside Inside Spring Summer Autumn Winter Monday Tuesday Wednesday Thursday Friday Saturday Sunday God Lord Lady Sir Mother Father Chapter Scene'.split(
    ' ',
  ),
)

/** Capitalised words used mid-sentence, more than once, that nobody has filed. */
export function newNames(project: Project, plain: string): string[] {
  const known = new Set(
    project.entities.flatMap(e => [e.name, ...e.aliases]).flatMap(n => n.split(/\s+/)),
  )
  const counts = new Map<string, { total: number; mid: number }>()
  for (const m of plain.matchAll(/(^|[.?!“”"\n]\s*|\s)(\p{Lu}\p{Ll}{2,})(?:’s)?/gu)) {
    const word = m[2]
    if (known.has(word) || COMMON.has(word)) continue
    const seen = counts.get(word) ?? { total: 0, mid: 0 }
    seen.total++
    if (/^\s$/.test(m[1])) seen.mid++
    counts.set(word, seen)
  }
  return [...counts].filter(([, c]) => c.total > 1 && c.mid > 0).map(([w]) => w)
}

const quoteAround = (plain: string, needle: string) => {
  const at = plain.indexOf(needle)
  const start = Math.max(plain.lastIndexOf('. ', at) + 2, plain.lastIndexOf('\n', at) + 1, 0)
  const stop = plain.slice(at).search(/[.?!]”?(\s|$)/)
  return plain.slice(at < start ? 0 : start, stop < 0 ? undefined : at + stop + 1).trim()
}

export interface Reading {
  facts: Fact[]
  /** Open conflicts whose wording no longer appears in this scene. */
  fixed: string[]
}

/** One pass of the write, extract, check loop over the open scene. */
export function readScene(project: Project, sceneId: string): Reading {
  const place = locate(project, sceneId)
  if (!place) return { facts: [], fixed: [] }
  const plain = toPlain(place.scene.html)
  const seen = new Set(project.facts.map(f => f.text))
  const facts: Fact[] = []
  const propose = (entity: string, text: string, needle: string, confidence: number) => {
    if (seen.has(text)) return
    facts.push({
      id: uid('fact'),
      entity,
      text,
      status: 'proposed',
      scene: sceneId,
      quote: quoteAround(plain, needle),
      confidence,
    })
  }
  if (project.id === 'the-ashen-crown')
    triggers.forEach(t => {
      if (plain.includes(t.has)) propose(t.entity, t.text, t.has, t.confidence)
    })
  newNames(project, plain)
    .slice(0, 3)
    .forEach(name =>
      propose(`new:${name}`, `${name} is a new character.`, name, 0.72),
    )
  const fixed = project.issues
    .filter(i => i.status === 'open' && i.now.scene === sceneId && !plain.includes(i.now.mark))
    .map(i => i.id)
  return { facts, fixed }
}
