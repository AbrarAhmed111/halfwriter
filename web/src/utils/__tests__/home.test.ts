import { describe, expect, it } from '@jest/globals'
import { sampleStory } from '@/sample/story'
import { comingUp, looseEnds, stoppedAt, weekOf } from '../home'
import type { Issue, Plan, Thread } from '../types'

const story = sampleStory(1)
const plan = (id: string, more: Partial<Plan> = {}): Plan => ({ id, text: id, ...more })
const thread = (id: string, chapter: number, more: Partial<Thread> = {}): Thread => ({
  id, name: id, question: `${id}?`, status: 'unresolved', note: '', beats: chapter ? [{ chapter, text: '' }] : [], ...more,
})
const names = (project: typeof story) => looseEnds(project).shown.map(l => (l.kind === 'issue' ? l.issue.id : l.thread.id))

describe('what is still open', () => {
  it('has mismatches first, and leaves out what is answered', () =>
    expect(names(story)).toEqual(['swims', 'who-knew', 'why-left']))
  it('keeps a place for a question among many mismatches', () => {
    const issues = ['a', 'b', 'c', 'd'].map(id => ({ ...story.issues[0], id }) as Issue)
    expect(names({ ...story, issues })).toEqual(['a', 'b', 'who-knew'])
    expect(looseEnds({ ...story, issues }).issues).toBe(4)
    expect(names({ ...story, issues, threads: [] })).toEqual(['a', 'b', 'c'])
  })
  it('starts with the question left alone the longest', () => {
    const threads = [thread('new', 6), thread('unmentioned', 0), thread('old', 1), thread('open on purpose', 1, { unclear: true })]
    expect(names({ ...story, issues: [], threads })).toEqual(['old', 'new', 'unmentioned'])
  })
})

describe('what comes next', () => {
  it('says when the next chapter has no plan', () => {
    const { empty, plans } = comingUp(story)
    expect(empty).toBe(7)
    expect(plans.map(p => p.id)).toEqual(['flowers'])
  })
  it('leaves out chapters already written, secrets and what was ruled out', () => {
    const plans = [plan('past', { chapter: 2 }), plan('next', { chapter: 7 }), plan('no', { chapter: 8, status: 'rejected' }), plan('hush', { kind: 'secret' }), plan('some day')]
    const up = comingUp({ ...story, plans })
    expect(up.empty).toBeUndefined()
    expect(up.plans.map(p => p.id)).toEqual(['next', 'some day'])
  })
  it('asks for nothing past the last planned chapter, or before the first page', () => {
    expect(comingUp({ ...story, planned: 6, plans: [] })).toEqual({ empty: undefined, plans: [] })
    expect(comingUp({ ...story, parts: [] })).toEqual({ plans: [] })
  })
})

describe('the week', () => {
  it('ends today, and is left out when nothing was written', () => {
    const week = weekOf({ days: { '2027-01-01': 300, '2026-12-01': 50 } }, '2027-01-02')
    expect(week).toHaveLength(7)
    expect(week[5]).toEqual({ day: '2027-01-01', words: 300 })
    expect(weekOf({ days: { '2026-12-01': 50 } }, '2027-01-02')).toEqual([])
    expect(weekOf({}, '2027-01-02')).toEqual([])
  })
})

describe('where the writer stopped', () => {
  it('has the last lines and the people there', () => {
    const { place, lines, people } = stoppedAt(story)
    expect(place?.chapterNo).toBe(6)
    expect(lines.at(-1)).toContain('Who here knew?')
    expect(people.map(p => p.id).sort()).toEqual(['tomas', 'wren'])
  })
  it('is nowhere when the scene is gone', () => expect(stoppedAt({ ...story, current: 'gone' })).toEqual({ place: null, lines: [], people: [] }))
})
