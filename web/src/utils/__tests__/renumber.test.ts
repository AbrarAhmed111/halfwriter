import { describe, expect, it } from '@jest/globals'
import { novel } from '@/memory/__fixtures__/story'
import reducer, { library } from '@/store/librarySlice'
import type { Project } from '@/utils/types'

const story = (): Project => {
  const base = novel()
  return {
    ...base,
    plans: [{ id: 'p', text: 'A fire', chapter: 5, reveal: 9, knows: [{ who: 'mara', from: 3 }] }, { id: 'far', text: 'The end', chapter: 40 }, { id: 'never', text: 'Hush', reveal: 0 }],
    entities: base.entities.map(e => (e.id === 'mara' ? { ...e, learns: [{ text: 'A', chapter: 2 }, { text: 'B', chapter: 3 }], relationships: [{ to: 'john', verb: 'marries', since: 'Chapter 9' }] } : e)),
  }
}
const start = () => ({ projects: { novel: story() } })
const mara = (p: Project) => p.entities.find(e => e.id === 'mara')!
const part = story().parts[0].id

describe('notes that name a chapter', () => {
  it('go with the chapter when it is moved', () => {
    const { novel: p } = reducer(start(), library.chapterMoved({ project: 'novel', chapter: 'c9', part, index: 0 })).projects
    expect(p.plans![0]).toMatchObject({ chapter: 6, reveal: 1, knows: [{ from: 4 }] })
    expect(p.plans![1].chapter).toBe(40)
    expect(p.plans![2].reveal).toBe(0)
    expect(mara(p).learns!.map(l => l.chapter)).toEqual([3, 4])
    expect(mara(p).relationships![0].since).toBe('Chapter 1')
  })

  it('come back with a chapter that was put away', () => {
    const away = reducer(start(), library.chapterEdited({ project: 'novel', chapter: 'c2', change: { archived: true } }))
    expect(mara(away.projects.novel).learns!.map(l => l.chapter)).toEqual([2, 2])
    expect(away.projects.novel.plans![0].chapter).toBe(4)
    const { novel: back } = reducer(away, library.chapterEdited({ project: 'novel', chapter: 'c2', change: { archived: false } })).projects
    const was = story()
    expect(back.plans).toEqual(was.plans)
    expect(back.entities).toEqual(was.entities)
  })

  it('stay as they are when a chapter is added at the end', () => {
    const { novel: p } = reducer(start(), library.chapterAdded({ project: 'novel', part })).projects
    expect(p.plans).toEqual(story().plans)
    expect(p.entities).toEqual(story().entities)
  })
})
