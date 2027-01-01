import { describe, expect, it } from '@jest/globals'
import { bookShape, titleLines } from '../cover'

describe('a chosen cover', () => {
  it('keeps the middle of a wide picture', () => {
    expect(bookShape(1200, 600)).toEqual({ x: 400, y: 0, w: 400, h: 600 })
  })
  it('keeps the middle of a tall picture', () => {
    expect(bookShape(400, 1000)).toEqual({ x: 0, y: 200, w: 400, h: 600 })
  })
  it('keeps all of one already shaped like a book', () => {
    expect(bookShape(800, 1200)).toEqual({ x: 0, y: 0, w: 800, h: 1200 })
  })
})

describe('a title on a cover', () => {
  it('stays big when it is short', () => {
    expect(titleLines('The Harbour')).toEqual({ size: 26, lines: ['The Harbour'] })
  })
  it('never breaks inside a word that fits at a smaller size', () => {
    const title = 'The Extraordinary Disappearance of Commissioner Blackthorne'
    const { size, lines } = titleLines(title)
    expect(size).toBeLessThan(26)
    expect(lines.join(' ')).toBe(title)
  })
  it('ends with dots when there is no room for all of it', () => {
    expect(titleLines('word '.repeat(200)).lines.at(-1)).toMatch(/…$/)
  })
  it('breaks a title written without spaces', () => {
    const title = '港'.repeat(30)
    expect(titleLines(title).lines.join('')).toBe(title)
  })
})
