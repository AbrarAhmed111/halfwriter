import { describe, expect, it } from '@jest/globals'
import { sampleStory } from '@/sample/story'
import { lanesOf } from '../events'
import { examplesFor } from '../examples'
import { tieRing, tiesOf } from '../ties'
import type { Entity } from '../types'

const story = sampleStory(1)
const person = (id: string, to: string[] = [], more: Partial<Entity> = {}): Entity => ({
  id, kind: 'character', name: id, aliases: [], role: '', summary: '', traits: [], appears: [],
  relationships: to.map(t => ({ to: t, verb: 'knows', since: '' })), ...more,
})

describe('ties', () => {
  it('has each one that is written down, and none to someone who is gone or to themself', () => {
    expect(tiesOf(story.entities).map(t => `${t.from.id} ${t.verb} ${t.to.id}`)).toEqual([
      'wren trusts hester', 'wren misses jory', 'tomas made a promise to jory', 'hester protects wren',
    ])
    expect(tiesOf([person('a', ['gone', 'a', 'b']), person('b')])).toHaveLength(1)
  })
  it('stands those who are tied next to each other, apart and inside the picture', () => {
    const { nodes, more } = tieRing(tiesOf(story.entities))
    expect(nodes.map(n => n.entity.id)).toEqual(['wren', 'jory', 'tomas', 'hester'])
    expect(more).toBe(0)
    expect(new Set(nodes.map(n => `${n.x.toFixed(3)} ${n.y.toFixed(3)}`)).size).toBe(4)
    for (const { x, y } of nodes) for (const v of [x, y]) expect(v > 0.1 && v < 0.9).toBe(true)
  })
  it('keeps the ones with the most ties when there are too many, and says how many it left out', () => {
    const crowd = Array.from({ length: 20 }, (_, i) => person(`p${i}`, ['hub']))
    const { nodes, more } = tieRing(tiesOf([...crowd, person('hub')]))
    expect(nodes).toHaveLength(14)
    expect(nodes[0].entity.id).toBe('hub')
    expect(more).toBe(7)
  })
  it('is empty without ties', () => expect(tieRing([])).toEqual({ nodes: [], more: 0 }))
})

describe('the lines of a timeline', () => {
  it('has those in the most moments first, and nobody who is in none', () => {
    const lanes = lanesOf([{ who: ['b'] }, { who: ['a', 'b'] }, { who: [] }], [person('a'), person('b'), person('c')], 6)
    expect(lanes.map(l => [l.person.id, l.at])).toEqual([['b', [0, 1]], ['a', [1]]])
    expect(lanesOf([{ who: ['a', 'b'] }], [person('a'), person('b')], 1)).toHaveLength(1)
  })
})

describe('examples', () => {
  it('name the writer’s own people, places and things', () =>
    expect(examplesFor(story)).toEqual({
      whatIf: 'What if Wren finds out what Tomas is hiding?',
      ask: 'What do Wren and Tomas want from each other?',
      place: 'Marrow Quay',
      clue: 'The brass whistle',
      keep: 'Keep the way Wren talks',
    }))
  it('work with one person, and with none', () => {
    expect(examplesFor({ entities: [person('Mara')] }).whatIf).toBe('What if Mara is wrong about everything?')
    const none = examplesFor({ entities: [person('x', [], { name: 'New person' })] })
    expect(none.whatIf).toBe('What if someone isn’t telling the truth?')
    expect(none.ask).toBeUndefined()
  })
})
