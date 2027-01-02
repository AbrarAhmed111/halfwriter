import type { Entity } from './types'
import { firstName } from './text'

/** The same text always gives the same number, spread over all 32 bits. */
export const hashOf = (text: string) => {
  let hash = 2166136261
  for (const c of text) hash = Math.imul(hash ^ c.codePointAt(0)!, 16777619)
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507)
  return (hash ^ (hash >>> 13)) >>> 0
}

// Far enough apart to tell at a glance. Blue is left out: on screen it always means the co-writer.
export const HUES = [6, 30, 52, 92, 150, 178, 276, 326]

// From the first name alone, so “Marcus” and “Marcus Vane” are one colour.
const nameOf = (name: string) => firstName(name).toLowerCase()
const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

/** The colour a name has by itself. */
export const hueOf = (name: string) => HUES[hashOf(nameOf(name)) % HUES.length]

/**
 * A colour for each person in a story. Nobody shares one until all are in use. Someone new never
 * changes the colour of those who were there before.
 */
export function castHues(entities: Pick<Entity, 'kind' | 'name'>[]) {
  const hues = new Map<string, number>()
  for (const { kind, name } of entities) {
    const key = nameOf(name)
    if (kind !== 'character' || hues.has(key)) continue
    const used = [...hues.values()]
    const own = hueOf(name)
    const free = HUES.filter(h => !used.includes(h))
    const room = (h: number) => Math.min(...used.map(u => apart(h, u)))
    hues.set(key, !free.length || free.includes(own) ? own : free.reduce((best, h) => (room(h) > room(best) ? h : best)))
  }
  return (name: string) => hues.get(nameOf(name)) ?? hueOf(name)
}

export const COVER_STYLES = 6
export const COVER_COLOURS = 8

/** Which drawing and which colours a story's own cover has. */
export function coverLook(id: string) {
  const hash = hashOf(id)
  return { style: hash % COVER_STYLES, colours: (hash >>> 8) % COVER_COLOURS }
}
