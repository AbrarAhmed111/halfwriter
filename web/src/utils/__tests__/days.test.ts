/** @jest-environment ./src/utils/__fixtures__/zones.js */
import { afterEach, describe, expect, it, jest } from '@jest/globals'
import { emptyProject } from '@/data'
import reducer, { library, type LibraryState } from '@/store/librarySlice'
import type { Project } from '../types'
import { dayName, dayOf, paceOf, shiftDay, streakOf, untilMidnight, wordsOn } from '../days'
import { met } from '../goals'

declare const setZone: (name?: string) => void
afterEach(() => {
  setZone()
  jest.useRealTimers()
})

const blank = (more: Partial<Project> = {}): LibraryState => ({ projects: { a: { ...emptyProject('a', 'A', ''), ...more } } })
const words = (n: number) => `<p>${Array(n).fill('word').join(' ')}</p>`
const write = (state: LibraryState, n: number, counts?: boolean) =>
  reducer(state, library.sceneWritten({ project: 'a', scene: 'a-c1s1', html: words(n), counts }))
const at = (time: string) => jest.useFakeTimers().setSystemTime(new Date(time))

describe('words by day', () => {
  it('start again after midnight', () => {
    setZone('UTC')
    at('2026-12-27T23:59:50Z')
    let state = write(blank(), 10)
    expect(untilMidnight()).toBe(10_000)
    jest.advanceTimersByTime(10_000)
    expect(wordsOn(state.projects.a, dayOf())).toBe(0)
    state = write(state, 14)
    expect(state.projects.a.days).toEqual({ '2026-12-27': 10, '2026-12-28': 4 })
  })

  it('go by the date where the writer is', () => {
    at('2026-12-28T03:00:00Z')
    setZone('America/New_York')
    let state = write(blank(), 5)
    setZone('Asia/Tokyo')
    state = write(state, 7)
    expect(state.projects.a.days).toEqual({ '2026-12-27': 5, '2026-12-28': 2 })
  })

  it('know that some days are shorter', () => {
    setZone('America/New_York')
    expect(untilMidnight(Date.parse('2026-03-08T05:00:00Z'))).toBe(23 * 3_600_000)
    expect(shiftDay('2026-03-08', 1)).toBe('2026-03-09')
    expect(dayName('2026-03-08')).toBe('March 8')
  })

  it('leave out versions brought back, and text from elsewhere', () => {
    let state = write(blank(), 10)
    const day = dayOf()
    state = write(state, 500, false)
    expect(state).toMatchObject({ wrote: 1, projects: { a: { days: { [day]: 10 } } } })
    const other = { ...state.projects.a, id: 'b', days: undefined }
    state = reducer(state, library.projectPut(other))
    state = reducer(state, library.received({ put: [{ ...other, id: 'c' }], drop: [] }))
    expect([wordsOn(state.projects.b, day), wordsOn(state.projects.c, day), state.wrote]).toEqual([0, 0, 1])
  })

  it('never fall under zero, and start in a story from before they were kept', () => {
    const old = { ...blank().projects.a, today: 4321 } as Project
    let state = write({ projects: { a: old } }, 8)
    expect(wordsOn(state.projects.a, dayOf())).toBe(8)
    state = write(write(state, 500, false), 1)
    expect(wordsOn(state.projects.a, dayOf())).toBe(0)
  })
})

describe('a streak', () => {
  const days = (...all: string[]) => Object.fromEntries(all.map(d => [`2026-12-${d}`, 100]))
  it.each([
    ['nothing written', [], 0],
    ['today only', ['27'], 1],
    ['not yet today', ['26', '25'], 2],
    ['one day off', ['27', '25', '24'], 3],
    ['yesterday off and nothing yet today', ['25', '24'], 2],
    ['two days off in a row', ['27', '24', '23'], 1],
    ['long ago', ['20'], 0],
  ])('counts %s', (_, wrote, count) => {
    expect(streakOf(days(...wrote), '2026-12-27')).toBe(count)
  })
  it('goes over the end of a year', () => {
    expect(streakOf({ '2025-12-31': 1, '2026-01-01': 1 }, '2026-01-01')).toBe(2)
  })
})

describe('a deadline', () => {
  const book = (written: number, more: Partial<Project>) => {
    const made = blank({ target: 1000, ...more }).projects.a
    made.parts[0].chapters[0].scenes[0].words = written
    return made
  }
  it('shares what is left over the days, today included', () => {
    expect(paceOf(book(100, { due: '2026-12-29' }), '2026-12-27')).toEqual({ days: 3, done: false, words: 300 })
  })
  it('stays the same while today’s words are written', () => {
    const made = book(250, { due: '2026-12-29', days: { '2026-12-27': 150 } })
    expect(paceOf(made, '2026-12-27')!.words).toBe(300)
  })
  it('knows when it has passed, is reached, or isn’t set', () => {
    expect(paceOf(book(0, { due: '2026-12-26' }), '2026-12-27')).toMatchObject({ days: 0, words: 0 })
    expect(paceOf(book(1000, { due: '2026-12-29' }), '2026-12-27')!.done).toBe(true)
    expect(paceOf(book(0, {}), '2026-12-27')).toBeUndefined()
  })
})

describe('reaching a goal', () => {
  const goals = { dailyGoal: 100, target: 1000 }
  const was = { day: 'd1', today: 90, words: 500, wrote: 1 }
  it('takes writing', () => {
    expect(met(was, { ...was, today: 110, words: 520, wrote: 2 }, goals)).toBe('today')
    expect(met(was, { ...was, today: 110, words: 520 }, goals)).toBeUndefined()
    expect(met(was, { ...was, words: 2000 }, goals)).toBeUndefined()
  })
  it('works again the next day', () => {
    const late = { ...was, today: 400 }
    expect(met(late, { day: 'd2', today: 120, words: 620, wrote: 2 }, goals)).toBe('today')
    expect(met(late, { day: 'd2', today: 20, words: 520, wrote: 2 }, goals)).toBeUndefined()
  })
  it('puts the whole story first', () => {
    expect(met({ ...was, words: 995 }, { ...was, today: 110, words: 1015, wrote: 2 }, goals)).toBe('length')
  })
})
