import { describe, expect, it } from '@jest/globals'
import { novel } from '@/memory/__fixtures__/story'
import { remember } from '@/memory/chunks'
import type { Project, StoryEvent } from '@/utils/types'
import reducer, { library } from '../librarySlice'

const event = (id: string, chapter: number): StoryEvent => ({ id, title: `The ${id}`, detail: '', day: '', chapter, who: [], place: '' })
const start = (more: Partial<Project> = {}) =>
  reducer(undefined, library.restored({ projects: { novel: { ...novel(), events: [event('fire', 1), event('flight', 2), event('trial', 3)], ...more } } }))
const because = (state: ReturnType<typeof start>, id: string, by?: string) => reducer(state, library.eventBecause({ project: 'novel', id, because: by }))
const body = (p: Project, id: string) => remember(p).chunks.find(c => c.id === id)?.body ?? ''

describe('what led to what', () => {
  it('tells the co-writer both ways, and can be taken back', () => {
    let state = because(because(start(), 'flight', 'fire'), 'trial', 'flight')
    expect(body(state.projects.novel, 'event:flight')).toContain('Because of: The fire')
    expect(body(state.projects.novel, 'event:flight')).toContain('It leads to: The trial')
    state = because(state, 'flight')
    expect(state.projects.novel.events[1].because).toBeUndefined()
  })
  it('never goes round in a circle', () => {
    const state = because(because(start(), 'flight', 'fire'), 'trial', 'flight')
    expect(because(state, 'fire', 'trial').projects.novel.events[0].because).toBeUndefined()
    expect(because(state, 'fire', 'fire').projects.novel.events[0].because).toBeUndefined()
  })
})

describe('what took the place of something', () => {
  const origin = { import: 'i', proposal: 'p', doc: '', section: '', talk: 't', was: { role: 'A spy for the crown' } }
  const told = (why?: 'changed' | 'lied' | 'corrected') => {
    const { entities } = novel()
    const state = reducer(start({ origins: { [entities[0].id]: [origin] } }), library.replacedWhy({ project: 'novel', record: entities[0].id, index: 0, why }))
    return body(state.projects.novel, `was:${entities[0].id}:0`)
  }
  it('is told as the past, or as a lie, and never as true', () => {
    expect(told('changed')).toMatch(/^Earlier in the story this was so, and it has changed since: A spy/)
    expect(told('lied')).toMatch(/lie or a mistake/)
  })
  it('is not told when the author only corrected the notes, or said nothing', () => {
    expect(told('corrected')).toBe('')
    expect(told()).toBe('')
  })
})
