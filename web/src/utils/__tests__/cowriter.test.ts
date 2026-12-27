import { describe, expect, it } from '@jest/globals'
import { novel } from '@/memory/__fixtures__/story'
import { suggestions } from '../cowriter'
import { locate } from '../text'

const project = novel()
const place = locate(project, 'c5s1')!
const seeds = Array.from({ length: 40 }, (_, i) => i * 7919)

describe('questions to ask the co-writer', () => {
  it('stay the same for one seed and vary between seeds', () => {
    expect(suggestions(project, place, 5)).toEqual(suggestions(project, place, 5))
    const seen = new Set(seeds.map(seed => suggestions(project, place, seed).join()))
    expect(seen.size).toBeGreaterThan(20)
  })

  it('name the people in the story', () => {
    const names = project.entities.filter(e => e.kind === 'character').map(e => e.name)
    const all = seeds.flatMap(seed => suggestions(project, place, seed))
    expect(all.some(q => names.some(name => q.includes(name)))).toBe(true)
  })

  it('leave out what was asked, and still fill the list', () => {
    const [first] = suggestions(project, place, 5)
    const rest = suggestions(project, place, 5, [first])
    expect(rest).not.toContain(first)
    expect(rest).toHaveLength(3)
  })

  it('are not there before anything is written', () => {
    expect(suggestions({ ...project, parts: [] }, place, 5)).toEqual([])
  })
})
