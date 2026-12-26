import { describe, expect, it } from '@jest/globals'
import { bookShape } from '../cover'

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
