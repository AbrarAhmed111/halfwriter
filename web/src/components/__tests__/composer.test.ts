import { describe, expect, it } from '@jest/globals'
import { matches } from '@/components/story/composer'
import { unmarked } from '@/components/write/history'
import { readingLine } from '@/memory/reading'
import { novel } from '@/memory/__fixtures__/story'

describe('names after an @', () => {
  const names = (typed: string) => matches(novel(), typed).map(m => m.name)
  it('finds people by any of their names, and chapters by number or title', () => {
    expect(names('voss')[0]).toBe('Mara Voss')
    expect(names('chapter 3')).toEqual(['Chapter 3'])
    expect(names('3')[0]).toBe('Chapter 3')
    expect(names('nobody at all')).toEqual([])
    expect(names('').length).toBeGreaterThan(0)
  })
  it('leave the @ behind, but not in an address', () => {
    expect(unmarked('@Mara Voss and (@Chapter 3), me@home.test')).toBe('Mara Voss and (Chapter 3), me@home.test')
  })
})

describe('what was read, for the author', () => {
  it('says what was only read in short', () => {
    const line = readingLine({ full: [8], part: [], sum: [1, 2, 3], ends: [], short: [9] })
    expect(line).toBe('Read all of chapter 8 and a summary of chapters 1 to 3. Chapter 9 didn’t fit in full, so take this with care.')
  })
})
