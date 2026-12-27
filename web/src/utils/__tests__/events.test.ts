import { describe, expect, it } from '@jest/globals'
import { dateOf, inStoryOrder, toldLate } from '../events'
import type { StoryEvent } from '../types'

const event = (id: string, chapter: number, date: Partial<StoryEvent> = {}): StoryEvent => ({ id, title: id, detail: '', day: '', chapter, who: [], place: '', ...date })
const ids = (events: StoryEvent[]) => events.map(e => e.id)

describe('events in story order', () => {
  it('goes by the chapters when a story gives no dates', () => expect(ids(inStoryOrder([event('b', 2), event('c', 5), event('a', 1)]))).toEqual(['a', 'b', 'c']))

  it('goes by dates where there are some, and puts the others between them', () => {
    const war = event('war', 6, { year: 1912, season: 'Spring' })
    const arrives = event('arrives', 1, { year: 1920, season: 'Winter' })
    const leaves = event('leaves', 9, { year: 1920, season: 'Autumn' })
    const all = inStoryOrder([event('fight', 4), leaves, arrives, war])
    expect(ids(all)).toEqual(['war', 'arrives', 'fight', 'leaves'])
    expect(ids(inStoryOrder(all))).toEqual(ids(all))
    expect([...toldLate(all)]).toEqual(['war'])
  })

  it('names what it knows of a date', () => {
    expect(dateOf(event('a', 1))).toBe('')
    expect(dateOf(event('a', 1, { year: 1920 }))).toBe('1920')
    expect(dateOf(event('a', 1, { year: 1920, season: 'Winter' }))).toBe('Winter 1920')
  })
})
