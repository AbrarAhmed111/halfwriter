import { expect, it } from '@jest/globals'
import { novel } from '@/memory/__fixtures__/story'
import { readCopy } from '@/utils/restore'
import { BIN_DAYS, daysLeft, inBin, onShelf, outdated } from '../bin'
import { library } from '../librarySlice'
import reducer from '../librarySlice'
import { connectable } from '../series'

const DAY = 24 * 60 * 60 * 1000
const start = () => reducer(undefined, library.restored({ projects: { novel: novel(), other: { ...novel(), id: 'other', title: 'Other' } } }))

it('puts a story away, keeps all of it, and gives it back', () => {
  const before = start()
  const away = reducer(before, library.projectBinned({ id: 'novel', at: Date.now() }))
  expect(onShelf(away.projects).map(p => p.id)).toEqual(['other'])
  expect(inBin(away.projects).map(p => p.id)).toEqual(['novel'])
  expect(away.projects.novel.parts).toEqual(before.projects.novel.parts)
  const back = reducer(away, library.projectBinned({ id: 'novel' }))
  expect(onShelf(back.projects)).toHaveLength(2)
  expect(back.projects.novel.binned).toBeUndefined()
})

it('lets go of it only after its days are over', () => {
  const at = 1_800_000_000_000
  const { projects } = reducer(start(), library.projectBinned({ id: 'novel', at }))
  expect(outdated(projects, at + (BIN_DAYS - 1) * DAY)).toEqual([])
  expect(daysLeft(projects.novel, at + (BIN_DAYS - 1) * DAY)).toBe(1)
  expect(outdated(projects, at + BIN_DAYS * DAY).map(p => p.id)).toEqual(['novel'])
  // A clock that was set back must not delete anything.
  expect(outdated(projects, at - 400 * DAY)).toEqual([])
})

it('offers no deleted story to connect with', () => {
  const { projects } = reducer(start(), library.projectBinned({ id: 'other', at: 1 }))
  expect(connectable(projects, projects.novel).map(p => p.id)).not.toContain('other')
})

it('remembers that it is in the bin in a copy', () => {
  expect(readCopy(JSON.stringify({ ...novel(), binned: 5 })).binned).toBe(5)
})
