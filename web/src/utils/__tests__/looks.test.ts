import { describe, expect, it } from '@jest/globals'
import { sampleStory } from '@/sample/story'
import { castHues, COVER_COLOURS, COVER_STYLES, coverLook, HUES, hueOf } from '../looks'

const people = (...names: string[]) => names.map(name => ({ kind: 'character' as const, name }))
const names = ['Ada', 'Bo', 'Cy', 'Dee', 'Eve', 'Flo', 'Gus', 'Hal']

describe('the colours of people', () => {
  it('are all different until every one is in use', () => {
    const hue = castHues(people(...names))
    expect(new Set(names.map(hue)).size).toBe(HUES.length)
  })
  it('stay the same when someone new comes in', () => {
    const before = castHues(people(...names.slice(0, 5)))
    const after = castHues(people(...names, 'Ida', 'Jo'))
    for (const name of names.slice(0, 5)) expect(after(name)).toBe(before(name))
  })
  it('are one for a first name and the full name', () => {
    const hue = castHues(people(...names, 'Marcus Vane'))
    expect(hue('Marcus')).toBe(hue('Marcus Vane'))
  })
  it('leave places out, and still give a stranger one', () => {
    const hue = castHues([{ kind: 'location', name: 'Ada' }, ...people('Bo')])
    expect(hue('Bo')).toBe(hueOf('Bo'))
    expect(HUES).toContain(hue('Nobody'))
  })
  it('are all different in the sample story', () => {
    const cast = sampleStory(1).entities.filter(e => e.kind === 'character')
    expect(new Set(cast.map(e => castHues(cast)(e.name))).size).toBe(cast.length)
  })
})

describe('the cover drawn for a story', () => {
  it('stays the same, and uses every drawing and colour', () => {
    expect(coverLook('harbour')).toEqual(coverLook('harbour'))
    const looks = Array.from({ length: 400 }, (_, i) => coverLook(`story-${i}`))
    expect(new Set(looks.map(l => l.style)).size).toBe(COVER_STYLES)
    expect(new Set(looks.map(l => l.colours)).size).toBe(COVER_COLOURS)
  })
})
