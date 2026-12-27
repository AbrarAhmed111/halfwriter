import { beforeEach, expect, it, jest } from '@jest/globals'
import { edits } from '@/store/editSlice'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import { novel } from '@/memory/__fixtures__/story'
import type { EditSession } from '../types'

type Asked = { task: string; mode?: string; text?: string; context: string; idea?: string; avoid?: string[] }
type Options = { signal: AbortSignal; only?: object; onText: (t: string) => void }
const mockCompose = jest.fn<(job: Asked, o: Options) => Promise<unknown>>()
const mockShelf = new Map<string, EditSession>()

jest.mock('@/utils/writer', () => ({
  compose: async (job: Asked | (() => Promise<Asked>), o: Options) => mockCompose(typeof job === 'function' ? await job() : job, o),
  WriterError: class WriterError extends Error {},
}))
jest.mock('@/memory/bring', () => ({ bring: async () => ({ pieces: [], whole: 0, why: {} }) }))
jest.mock('@/components/ui/toast', () => ({ notify: jest.fn(), notifyOops: jest.fn(), notifyDone: jest.fn() }))
jest.mock('@/store/keep', () => ({ retrySync: jest.fn() }))
jest.mock('../shelf', () => ({
  shelfFor: async () => ({
    list: async () => [],
    read: async (_: string, id: string) => mockShelf.get(id),
    put: async (_: string, doc: EditSession) => void mockShelf.set(doc.id, doc),
    remove: async (_: string, id: string) => void mockShelf.delete(id),
  }),
}))
// There is no browser here, and these pages are plain paragraphs.
jest.mock('../page', () => {
  const { schema } = jest.requireActual<typeof import('../page')>('../page')
  return {
    schema,
    pageOf: (html: string) => schema.node('doc', null, [...html.matchAll(/<p>(.*?)<\/p>/g)].map(m => schema.node('paragraph', null, m[1] ? [schema.text(m[1])] : []))),
    htmlOf: (page: { forEach: (f: (n: { textContent: string }) => void) => void }) => {
      let out = ''
      page.forEach(n => (out += `<p>${n.textContent}</p>`))
      return out
    },
  }
})

const store = jest.requireActual<typeof import('@/store/store')>('@/store/store').default
const { WriterError } = jest.requireMock<typeof import('@/utils/writer')>('@/utils/writer')
const { accept, goOn, leave, openEdit, refuse, reopen, reword, startEdit, stopEdit, tryAgain, turn } = jest.requireActual<typeof import('../run')>('../run')

const ai = { provider: 'openai', model: 'm' } as const
const doc = (id: string) => store.getState().edits.docs[id]
const run = (id: string) => store.getState().edits.runs[id]
const story = () => store.getState().library.projects.novel
const sceneOf = (chapter: number) => story().parts[0].chapters[chapter - 1].scenes[0]
const until = async (right: () => boolean) => {
  for (let i = 0; i < 300; i++) {
    if (right()) return
    await new Promise(done => setTimeout(done, 5))
  }
  throw new Error('Waited too long')
}
const rests = (id: string) => until(() => run(id) && !run(id).busy)
const say = (...lines: object[]) => ({ text: lines.map(l => JSON.stringify(l)).join('\n'), cut: false, ai })
const labels = (text: string) => [...text.matchAll(/\[(P\d+)\] (.*)/g)].map(([, p, t]) => ({ p, t }))
/** Puts “Then ” before every paragraph. */
const answer = (job: Asked) =>
  job.task === 'verify' ? say({ done: true }) : say(...labels(job.text!).map(({ p, t }) => ({ p, to: `Then ${t}`, why: 'x', kind: 'craft' })), { done: true })
const begin = (mode: EditSession['mode'], chapter = 5, more = {}) => startEdit('novel', { mode, scenes: [sceneOf(chapter).id], ...more })!

beforeEach(() => {
  mockCompose.mockReset().mockImplementation(async job => answer(job))
  mockShelf.clear()
  store.dispatch(memory.turned({ owner: null } as never))
  store.dispatch(library.projectPut(novel()))
})

it('changes nothing in the story until the author says so, and keeps the original first', async () => {
  const before = sceneOf(5).html
  const id = begin('proofread')
  await rests(id)
  expect(sceneOf(5).html).toBe(before)
  expect(doc(id)).toMatchObject({ status: 'review', ai })
  expect(doc(id).changes.map(c => c.id)).toEqual(['P1', 'P2', 'P3'])

  expect(accept(id, ['P2'])).toEqual({ done: ['P2'], gone: [] })
  expect(sceneOf(5).html).toContain('<p>The kitchen was cold.</p><p>Then John put')
  expect(story().snapshots.slice(0, 2).map(s => [s.by, s.html])).toEqual([['ai', sceneOf(5).html], ['you', before]])

  refuse(id, ['P1', 'P3'])
  expect(doc(id).status).toBe('finished')
  expect(reopen(id, ['P2'])).toBe(true)
  expect(sceneOf(5).html).toBe(before)
  expect(doc(id).status).toBe('review')
})

it('never writes over a paragraph the author changed in the meantime', async () => {
  const id = begin('copy')
  await rests(id)
  const mine = sceneOf(5).html.replace('The kitchen was cold.', 'The kitchen was freezing.')
  store.dispatch(library.sceneWritten({ project: 'novel', scene: sceneOf(5).id, html: mine }))
  expect(accept(id, ['P1', 'P3'])).toEqual({ done: ['P3'], gone: ['P1'] })
  expect(sceneOf(5).html).toContain('<p>The kitchen was freezing.</p>')
  expect(sceneOf(5).html).toContain('Then Neither')
})

it('has a second reading compare a line edit, and says so when that failed', async () => {
  mockCompose.mockImplementation(async job => (job.task === 'verify' ? say({ pair: 2, what: 'Mara is gone' }, { done: true }) : answer(job)))
  const id = begin('line')
  await rests(id)
  expect(doc(id).changes[1].warnings[0]).toContain('Mara is gone')
  expect(doc(id).changes.some(c => c.checking)).toBe(false)
  mockCompose.mockImplementation(async job => {
    if (job.task === 'verify') throw new WriterError('no')
    return answer(job)
  })
  const other = begin('line')
  await rests(other)
  expect(doc(other).parts[0]).toMatchObject({ done: true, unread: true })
})

it('goes on where it stopped, with the same AI', async () => {
  const long = Array.from({ length: 30 }, (_, i) => `<p>Line ${i} ${'of a long evening by the water '.repeat(16)}</p>`).join('')
  store.dispatch(library.sceneWritten({ project: 'novel', scene: sceneOf(5).id, html: long }))
  let left = 1
  mockCompose.mockImplementation(async job => {
    if (job.task === 'edit' && left-- <= 0) throw new WriterError('Out of balance')
    return answer(job)
  })
  const id = begin('line')
  await rests(id)
  expect(run(id)).toMatchObject({ problem: 'Out of balance', stuck: true })
  expect(doc(id).status).toBe('working')
  const first = doc(id).changes.length
  expect(first).toBeGreaterThan(0)
  expect(doc(id).parts.filter(p => p.done)).toHaveLength(1)

  mockCompose.mockReset().mockImplementation(async job => answer(job))
  await goOn(id)
  expect(doc(id).parts.every(p => p.done)).toBe(true)
  expect(doc(id).changes).toHaveLength(30)
  const asked = mockCompose.mock.calls.filter(([job]) => job.task === 'edit')
  expect(asked.every(([, o]) => o.only === doc(id).ai || JSON.stringify(o.only) === JSON.stringify(ai))).toBe(true)
  // It sees how the part before turned out, and is never sent a finished part again.
  expect(asked[0][0].context).toContain('Then Line')
  expect(asked[0][0].text).not.toContain('[P1] ')
})

it('asks for half as much when an answer breaks off', async () => {
  mockCompose.mockImplementation(async job => {
    if (labels(job.text ?? '').length > 2) return { text: '{"p":"P1","to":"Then', cut: true, ai }
    return answer(job)
  })
  const id = begin('copy')
  await rests(id)
  expect(doc(id).parts).toHaveLength(2)
  expect(doc(id).changes.map(c => c.id)).toEqual(['P1', 'P2', 'P3'])
})

it('stops at once and can be opened again later', async () => {
  mockCompose.mockImplementation((_, { signal }) => new Promise(done => signal.addEventListener('abort', () => done(null))))
  const id = begin('proofread')
  await until(() => mockCompose.mock.calls.length > 0)
  stopEdit(id)
  await rests(id)
  expect(run(id).problem).toBeUndefined()
  await until(() => mockShelf.has(id))
  store.dispatch(edits.removed({ project: 'novel', id }))
  expect(await openEdit('novel', id)).toBe(true)
  mockCompose.mockReset().mockImplementation(async job => answer(job))
  await goOn(id)
  expect(doc(id).status).toBe('review')
})

it('lets the author take single words, reword and ask again', async () => {
  mockCompose.mockImplementation(async job => {
    const [{ p }] = labels(job.text!)
    return say({ p, to: job.avoid!.length ? 'The kitchen was bitter.' : 'The big kitchen was icy.', kind: 'taste' }, { done: true })
  })
  const id = begin('copy', 5, { only: { from: 0, to: 0 } })
  await rests(id)
  turn(id, 'P1', 1)
  expect(accept(id, ['P1']).done).toEqual(['P1'])
  expect(sceneOf(5).html).toContain('<p>The kitchen was icy.</p>')
  reopen(id, ['P1'])
  await tryAgain(id, 'P1', 'colder')
  expect(doc(id).changes[0].to).toEqual(['The kitchen was bitter.'])
  expect(mockCompose.mock.calls[1][0]).toMatchObject({ idea: 'colder', avoid: ['The big kitchen was icy.'] })
  reword(id, 'P1', ['The kitchen was mine.'])
  accept(id, ['P1'])
  expect(sceneOf(5).html).toContain('<p>The kitchen was mine.</p>')
  reopen(id, ['P1'])
  turn(id, 'P1', 1)
  const before = sceneOf(5).html
  expect(accept(id, ['P1'])).toEqual({ done: [], gone: [] })
  expect(sceneOf(5).html).toBe(before)
  expect(doc(id).changes[0].state).toBe('refused')
})

it('drops a warning once the words behind it are turned down', async () => {
  mockCompose.mockImplementation(async () => say({ p: 'P1', to: 'The kitchen was never cold, John said.' }, { done: true }))
  const id = begin('copy', 5, { only: { from: 0, to: 0 } })
  await rests(id)
  expect(doc(id).changes[0].warnings.join()).toContain('never')
  turn(id, 'P1', 1)
  expect(doc(id).changes[0].warnings.join()).not.toContain('never')
})

it('never touches a paragraph the author wants left alone, now or later', async () => {
  const id = begin('copy')
  await rests(id)
  leave(id, 'P2')
  expect(doc(id).changes.find(c => c.id === 'P2')!.state).toBe('refused')
  const later = begin('deep')
  await rests(later)
  expect(mockCompose.mock.calls.filter(([job]) => job.task === 'edit')[1][0].text).toContain('[P2] (keep) John')
  expect(doc(later).changes.map(c => c.id)).toEqual(['P1', 'P3'])
  leave(later, 'P2', false)
  const last = begin('copy')
  await rests(last)
  expect(doc(last).changes).toHaveLength(3)
})

it('reads the whole book with its chapters named', async () => {
  mockCompose.mockImplementation(async () => say({ done: true }))
  const id = startEdit('novel', { mode: 'develop', scenes: story().parts[0].chapters.flatMap(c => c.scenes.map(s => s.id)) })!
  await rests(id)
  expect(doc(id).name).toBe('The whole book')
  expect(mockCompose.mock.calls[0][0].text).toMatch(/## Chapter 1: [^\n]+\n\[P1\][^]+## Chapter 12: /)
})

it('gives an opinion without touching a word', async () => {
  mockCompose.mockImplementation(async () => say({ note: 'It holds back well.', area: 'tension', kind: 'good', q: 'The kitchen was cold' }, { p: 'P1', to: 'No.' }, { done: true }))
  const id = begin('develop')
  await rests(id)
  expect(doc(id)).toMatchObject({ status: 'finished', changes: [], notes: [{ para: 'P1' }] })
  expect(mockCompose).toHaveBeenCalledTimes(1)
})

it('makes a change the author asked for in the chat, in one go, and names it so', async () => {
  const before = sceneOf(5).html
  const id = begin('deep', 5, { asked: true, second: false, wish: 'A hint that they want business. '.repeat(30) })
  await rests(id)
  const [job] = mockCompose.mock.calls[0]
  expect(job).toMatchObject({ task: 'edit', asked: true })
  expect(job.idea!.length).toBeGreaterThan(500)
  expect(mockCompose.mock.calls).toHaveLength(1)
  expect(sceneOf(5).html).toBe(before)
  accept(id, doc(id).changes.map(c => c.id))
  expect(sceneOf(5).html).not.toBe(before)
  expect(story().snapshots[0].label).toBe('Change from the chat')
  expect(reopen(id, doc(id).changes.map(c => c.id))).toBe(true)
  expect(sceneOf(5).html).toBe(before)
})
