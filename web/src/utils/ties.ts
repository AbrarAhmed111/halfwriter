import type { Entity } from './types'

export interface Tie {
  from: Entity
  to: Entity
  verb: string
  since: string
}

/** The most that fit in the picture and can still be told apart. */
const MOST = 14

/** Every tie that is written down, in the order of the story's people. Both ends are still in the story. */
export function tiesOf(entities: Entity[]): Tie[] {
  const byId = new Map(entities.map(e => [e.id, e]))
  return entities.flatMap(from =>
    (from.relationships ?? []).flatMap(({ to: id, verb, since }) => {
      const to = byId.get(id)
      return to && to !== from ? [{ from, to, verb, since }] : []
    }),
  )
}

/**
 * Where each one stands in the picture, from 0 to 1 on both sides. They stand in a ring, and those who
 * are tied stand next to each other where they can, so few lines cross. `more` counts those left out.
 */
export function tieRing(ties: Tie[]): { nodes: { entity: Entity; x: number; y: number }[]; more: number } {
  const near = new Map<Entity, Set<Entity>>()
  const join = (a: Entity, b: Entity) => near.set(a, (near.get(a) ?? new Set()).add(b))
  for (const { from, to } of ties) {
    join(from, to)
    join(to, from)
  }
  const ranked = [...near.keys()].sort((a, b) => near.get(b)!.size - near.get(a)!.size)
  const left = new Set(ranked.slice(0, MOST))
  const ring: Entity[] = []
  while (left.size) {
    const last = ring.at(-1)
    const waiting = [...left]
    const next = waiting.find(e => last && near.get(last)!.has(e)) ?? waiting[0]
    ring.push(next)
    left.delete(next)
  }
  // Two face each other from the sides. More than two start at the top.
  const start = ring.length === 2 ? Math.PI : -Math.PI / 2
  return {
    nodes: ring.map((entity, i) => {
      const angle = start + (i / ring.length) * Math.PI * 2
      return { entity, x: 0.5 + 0.38 * Math.cos(angle), y: 0.5 + 0.36 * Math.sin(angle) }
    }),
    more: ranked.length - ring.length,
  }
}
