import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { ais } from '@/store/aisSlice'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { toHtml } from '@/utils/text'
import type { Project } from '@/utils/types'
import type { compose as real } from '@/utils/writer'
import { stampOf } from '../chunks'
import { novel } from '../__fixtures__/story'

const mockCompose = jest.fn<typeof real>()
jest.mock('@/utils/writer', () => ({ compose: mockCompose }))
const { keepSummaries, mayAsk, summarise, wantSummary } = jest.requireActual<typeof import('../summaries')>('../summaries')

const text = (n: number, more = '') => toHtml([`${`Word${n} `.repeat(100)}${more}`.trim()])
/** Three chapters long enough to sum up. The author summed up the first, an AI the second, nobody the third. */
function book(more: Partial<Project> = {}): Project {
  const base = novel()
  const chapters = base.parts[0].chapters.slice(0, 3).map((c, i) => ({ ...c, scenes: [{ ...c.scenes[0], html: text(i) }] }))
  chapters[0].summary = 'Mine.'
  chapters[1] = { ...chapters[1], summary: 'From an AI.', summaryOf: 'an older text' }
  chapters[2].summary = ''
  return { ...base, parts: [{ ...base.parts[0], chapters }], current: 'c3s1', ...more }
}
const story = () => store.getState().library.projects.novel
const chapter = (n: number) => story().parts[0].chapters[n - 1]
const write = (scene: string, html: string) => store.dispatch(library.sceneWritten({ project: 'novel', scene, html }))
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  jest.useFakeTimers()
  mockCompose.mockReset()
  mockCompose.mockImplementation(async job => ({ text: `Sum of ${(job as { text: string }).text.match(/Word\d/)![0]}.`, cut: false }))
  store.dispatch(ais.restored({ gemini: { keys: [{ id: 'k', secret: 'x', rests: {} }], model: 'm' } }))
  store.dispatch(library.projectPut(book()))
})
afterEach(() => void jest.useRealTimers())

describe('chapter summaries', () => {
  it('are asked about once for each story', () => {
    expect(mayAsk(story())).toBe(true)
    for (const summaries of ['auto', 'off'] as const) expect(mayAsk(book({ summaries }))).toBe(false)
  })

  it('never replace one the author wrote', async () => {
    expect(wantSummary(story()).map(c => c.id)).toEqual(['c2', 'c3'])
    await summarise('novel', () => {}, new AbortController().signal)
    expect([1, 2, 3].map(n => chapter(n).summary)).toEqual(['Mine.', 'Sum of Word1.', 'Sum of Word2.'])
    expect(wantSummary(story())).toEqual([])
  })

  it('never replace one the author wrote while the AI was at it', async () => {
    mockCompose.mockImplementation(async () => {
      store.dispatch(library.chapterEdited({ project: 'novel', chapter: 'c3', change: { summary: 'My own words.' } }))
      return { text: 'From an AI.', cut: false }
    })
    await summarise('novel', () => {}, new AbortController().signal, c => c.id === 'c3')
    expect(chapter(3)).toMatchObject({ summary: 'My own words.' })
    expect(chapter(3).summaryOf).toBeUndefined()
  })

  it('cost nothing until the author agrees', async () => {
    const stop = keepSummaries('novel')
    await pass(60 * 60_000)
    expect(mockCompose).not.toHaveBeenCalled()
    store.dispatch(library.projectEdited({ project: 'novel', change: { summaries: 'auto' } }))
    await pass(5_000)
    expect(mockCompose).toHaveBeenCalledTimes(2)
    stop()
  })

  it('wait until writing pauses, longer for the chapter that is open', async () => {
    await summarise('novel', () => {}, new AbortController().signal)
    mockCompose.mockClear()
    store.dispatch(library.projectEdited({ project: 'novel', change: { summaries: 'auto' } }))
    const stop = keepSummaries('novel')
    await pass(20_000)
    for (let i = 0; i < 5; i++) {
      write('c3s1', text(7, `more${i}`))
      write('c2s1', text(8, `more${i}`))
      await pass(20_000)
    }
    expect(mockCompose).not.toHaveBeenCalled()
    await pass(20_000)
    expect(chapter(2).summary).toBe('Sum of Word8.')
    expect(mockCompose).toHaveBeenCalledTimes(1)
    await pass(10 * 60_000)
    expect(chapter(3)).toMatchObject({ summary: 'Sum of Word7.' })
    expect(chapter(3).summaryOf).toBe(stampOf(`${'Word7 '.repeat(100)}more4`))
    expect(mockCompose).toHaveBeenCalledTimes(2)
    stop()
  })

  it('rest after an AI fails, and stop with the story', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockCompose.mockRejectedValue(new Error('no credit'))
    store.dispatch(library.projectEdited({ project: 'novel', change: { summaries: 'auto' } }))
    const stop = keepSummaries('novel')
    await pass(9 * 60_000)
    expect(mockCompose).toHaveBeenCalledTimes(1)
    await pass(2 * 60_000)
    expect(mockCompose).toHaveBeenCalledTimes(2)
    stop()
    await pass(60 * 60_000)
    expect(mockCompose).toHaveBeenCalledTimes(2)
    quiet.mockRestore()
  })
})
