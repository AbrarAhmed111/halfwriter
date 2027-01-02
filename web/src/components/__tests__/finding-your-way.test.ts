import { describe, expect, it } from '@jest/globals'
import { viewOf } from '@/components/review/tabs'
import { isDone, isSought } from '@/components/shell/chapters'
import { nextOpen } from '@/components/story/whole-story'
import { sampleStory } from '@/sample/story'

const chapter = sampleStory(1).parts[0].chapters[0]

describe('which check opens first', () => {
  const fresh = { issues: [], checked: undefined }
  it('is one that works without an AI when there is none', () => expect(viewOf(null, fresh, false)).toBe('repetition'))
  it('is what doesn’t match once an AI is connected', () => expect(viewOf(null, fresh, true)).toBe('contradictions'))
  it('is what doesn’t match when something was found before', () => expect(viewOf(null, sampleStory(1), false)).toBe('contradictions'))
  it('is the one asked for', () => expect(viewOf('contradictions', fresh, false)).toBe('contradictions'))
})

describe('finding a chapter', () => {
  it('goes by name or by number', () => {
    expect(isSought(chapter, 1, 'low w')).toBe(true)
    expect(isSought(chapter, 1, 'Chapter 1')).toBe(true)
    expect(isSought(chapter, 12, '1')).toBe(false)
    expect(isSought(chapter, 1, '')).toBe(true)
  })
  it('is done when all of its scenes are', () => {
    expect(isDone(chapter)).toBe(true)
    expect(isDone({ ...chapter, scenes: [...chapter.scenes, { ...chapter.scenes[0], status: 'drafting' }] })).toBe(false)
  })
})

describe('the questions about the whole story', () => {
  it('go on to the next one without an answer, and round again', () => {
    expect(nextOpen(undefined)).toBe('premise')
    expect(nextOpen({ premise: 'A ferry' }, 'premise')).toBe('themes')
    expect(nextOpen({ premise: ' ', ending: 'Well' }, 'direction')).toBe('premise')
    expect(nextOpen({ premise: 'a', themes: 'b', conflicts: 'c', direction: 'd', ending: 'e' }, 'ending')).toBeUndefined()
  })
})
