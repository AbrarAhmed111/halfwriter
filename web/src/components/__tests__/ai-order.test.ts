import { expect, it } from '@jest/globals'
import { landing, moved } from '@/components/settings/ai-order'

const rows = [0, 60, 120, 180].map(top => ({ top, height: 60 }))

it('takes a place once the dragged row covers half of the one there', () => {
  expect(landing(rows, 0, 29)).toBe(0)
  expect(landing(rows, 0, 31)).toBe(1)
  expect(landing(rows, 0, 180)).toBe(3)
  expect(landing(rows, 3, -29)).toBe(3)
  expect(landing(rows, 3, -91)).toBe(1)
})

it('can pass a tall open row', () => {
  const open = [
    { top: 0, height: 60 },
    { top: 60, height: 300 },
  ]
  expect(landing(open, 0, 140)).toBe(0)
  expect(landing(open, 0, 160)).toBe(1)
  expect(landing(open, 1, -40)).toBe(0)
})

it('moves one and keeps the rest in order', () => {
  expect(moved(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
  expect(moved(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
})
