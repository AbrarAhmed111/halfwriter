import { expect, it } from '@jest/globals'
import { novel } from '@/memory/__fixtures__/story'
import type { Thread } from '@/utils/types'
import { chaptersWith, isOpenClue, lastChapter, linksOf, newClue, spotFor, withoutSpot, withSpot } from '../clues'

const story = novel()
const clue = newClue('The letter', { scene: 'c5s1', quote: 'folded it small' })

it('follows a clue from where it is planted to where it pays off', () => {
  expect(isOpenClue(clue)).toBe(true)
  const touched = withSpot(withSpot(clue, 'touched', { scene: 'c9s1' }), 'touched', { scene: 'c7s1' })
  expect(isOpenClue(touched)).toBe(true)
  const paid = withSpot(touched, 'paid', { scene: 'c12s1' })
  expect(isOpenClue(paid)).toBe(false)
  expect(paid.status).toBe('resolved')
  expect(linksOf(story, paid).map(l => [l.role, l.chapter])).toEqual([['planted', 5], ['touched', 7], ['touched', 9], ['paid', 12]])
  expect(lastChapter(story, paid)).toBe(12)
  expect(chaptersWith(story, paid)).toEqual(new Set([5, 7, 9, 12]))
  const again = withoutSpot(paid, linksOf(story, paid)[3])
  expect(again.paid).toBeUndefined()
  expect(isOpenClue(again)).toBe(true)
  expect(withoutSpot(again, linksOf(story, again)[1]).touched).toEqual([{ scene: 'c9s1' }])
})

it('works with threads that never had any of this', () => {
  const old: Thread = { id: 't', name: 'Old', question: '', status: 'active', beats: [{ chapter: 3, text: 'Asked' }], note: '' }
  expect(linksOf(story, old)).toEqual([])
  expect(isOpenClue(old)).toBe(false)
  expect(lastChapter(story, old)).toBe(3)
  expect(lastChapter(story, { ...old, beats: [] })).toBe(0)
})

it('takes only words that stand in that scene', () => {
  expect(spotFor(story, 'c2s1', '"You\'re late,"')).toEqual({ scene: 'c2s1', quote: '“You’re late,”' })
  expect(spotFor(story, 'c2s1', 'You are late')).toBeNull()
  expect(spotFor(story, 'c2s1', '  ')).toEqual({ scene: 'c2s1' })
})

it('notices when the words or the scene are gone', () => {
  const links = linksOf(story, { ...clue, touched: [{ scene: 'c5s1', quote: 'never there' }], paid: { scene: 'nowhere' } })
  expect(links.map(l => [l.role, l.lost, l.chapter])).toEqual([['planted', false, 5], ['touched', true, 5], ['paid', false, undefined]])
})
