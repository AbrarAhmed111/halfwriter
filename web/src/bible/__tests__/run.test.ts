import { beforeEach, expect, it, jest } from '@jest/globals'
import { ais } from '@/store/aisSlice'
import { imports } from '@/store/importSlice'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import { novel } from '@/memory/__fixtures__/story'
import type { BibleImport } from '../types'

const mockCompose = jest.fn<(job: { task: string; context: string }, o: { signal: AbortSignal }) => Promise<unknown>>()
const mockShelf = new Map<string, BibleImport>()
let mockFail: unknown
const mockUndo: { last?: () => void } = {}

jest.mock('@/utils/writer', () => ({ compose: mockCompose, WriterError: class WriterError extends Error {} }))
jest.mock('@/components/ui/toast', () => ({
  notify: jest.fn(), notifyOops: jest.fn(), notifyDone: (_: string, undo?: () => void) => (mockUndo.last = undo),
}))
jest.mock('@/store/keep', () => ({ retrySync: jest.fn() }))
jest.mock('@/memory/keeper', () => ({ tend: jest.fn(async () => {}) }))
jest.mock('../shelf', () => ({
  shelfFor: async () => ({
    list: async () => [],
    read: async (_: string, id: string) => mockShelf.get(id),
    past: async (_: string, but: string) => [...mockShelf.values()].filter(d => d.id !== but).reverse(),
    add: async (_: string, doc: BibleImport) => {
      if (mockFail) throw mockFail
      mockShelf.set(doc.id, doc)
    },
    save: async (_: string, id: string, change: object) => void mockShelf.set(id, { ...mockShelf.get(id)!, ...change }),
    remove: async (_: string, id: string) => void mockShelf.delete(id),
  }),
}))

const store = jest.requireActual<typeof import('@/store/store')>('@/store/store').default
const { WriterError } = jest.requireMock<typeof import('@/utils/writer')>('@/utils/writer')
const { approve, goOn, openImport, reject, startImport, stopImport } = jest.requireActual<typeof import('../run')>('../run')
const { retrySync } = jest.requireMock<typeof import('@/store/keep')>('@/store/keep')
const { tend } = jest.requireMock<typeof import('@/memory/keeper')>('@/memory/keeper')

const story = () => store.getState().library.projects.novel
const doc = (id: string) => store.getState().imports.docs[id]
const run = (id: string) => store.getState().imports.runs[id]
const until = async (true_: () => boolean, what = 'it') => {
  for (let i = 0; i < 400; i++) {
    if (true_()) return
    await new Promise(done => setTimeout(done, 10))
  }
  throw new Error(`Waited too long for ${what}`)
}
const rests = (id: string) => until(() => run(id) && !run(id).busy, 'the run')
const asked = (task: string) => mockCompose.mock.calls.filter(([job]) => job.task === task).map(([job]) => job.context)

/** An AI that finds one person in each section and calls everything new. */
const answer = ({ task, context }: { task: string; context: string }) => {
  const text =
    task === 'bible'
      ? [...context.matchAll(/<section id="(S\d+)"[^>]*>\n(\w+) (.+)/g)].map(([, s, name, rest]) => JSON.stringify({ kind: 'person', name, field: 'summary', text: `${name} ${rest}`, s })).join('\n')
      : ['match', 'veil', 'sift'].includes(task) ? '{}'
        : [...context.matchAll(/id="(T\d+)"/g)].map(([, t]) => JSON.stringify({ t, verdict: 'new', c: 0.9 })).join('\n')
  return { text, cut: false, sample: false, ai: { provider: 'openai', model: 'm' } }
}

const NAMES = ['Alba', 'Bruno', 'Cora', 'Dario', 'Edda', 'Falk']
const bible = (names = NAMES) => names.map(n => `# ${n}\n${n} keeps ${'a long and careful record of the tides, '.repeat(50)}and says nothing.`).join('\n\n')

let turn = 0
beforeEach(() => {
  mockCompose.mockReset().mockImplementation(async job => answer(job))
  mockShelf.clear()
  mockFail = undefined
  store.dispatch(memory.turned(`writer-${turn++}`))
  store.dispatch(ais.restored({ openai: { keys: [{ id: 'k', secret: 'sk-test', rests: {} }] } } as never))
  store.dispatch(library.projectPut(novel()))
})

it('reads, compares and waits for the author without touching the story', async () => {
  const before = story()
  const id = startImport('novel', 'Notes', bible())
  await rests(id)
  expect(run(id).problem).toBeUndefined()
  expect(doc(id).status).toBe('review')
  expect(doc(id).proposals.map(p => p.name).sort()).toEqual(NAMES)
  expect(story()).toBe(before)
  await until(() => mockShelf.get(id)?.status === 'review', 'it to be stored')
})

it('goes on where it stopped, and asks about nothing twice', async () => {
  let n = 0
  mockCompose.mockImplementation(async job => {
    if (job.task === 'bible' && ++n === 2) throw new WriterError('No credit left.')
    return answer(job)
  })
  const id = startImport('novel', 'Notes', bible())
  await rests(id)
  expect(run(id).problem).toBe('No credit left.')
  const had = Object.keys(doc(id).work.read)
  expect(had.length).toBeGreaterThan(0)
  await until(() => Object.keys(mockShelf.get(id)?.work.read ?? {}).length === had.length, 'it to be stored')

  // The tab was closed. Later, the import is taken out again.
  const kept = mockShelf.get(id)!
  store.dispatch(memory.turned('back'))
  store.dispatch(library.projectPut(novel()))
  await openImport('novel', id)
  expect(doc(id).work).toEqual(kept.work)
  mockCompose.mockClear()
  await goOn(id)
  expect(asked('bible').join().match(/<section/g)).toHaveLength(NAMES.length - had.length)
  expect(doc(id).proposals.map(p => p.name).sort()).toEqual(NAMES)
  mockCompose.mockClear()
  await goOn(id)
  expect(mockCompose).not.toHaveBeenCalled()
})

it('asks about less at a time when an answer breaks off, and notes what can’t be read', async () => {
  mockCompose.mockImplementation(async job => {
    if (job.task !== 'bible') return answer(job)
    if (job.context.includes('Cora')) return { ...answer(job), text: job.context.match(/<section/g)!.length > 1 ? '{"kind":"per' : '', cut: false }
    return answer(job)
  })
  const id = startImport('novel', 'Notes', bible())
  await rests(id)
  expect(Object.values(doc(id).work.read).filter(r => r === 'failed')).toHaveLength(1)
  expect(doc(id).proposals.map(p => p.name).sort()).toEqual(NAMES.filter(n => n !== 'Cora'))
  mockCompose.mockImplementation(async job => answer(job))
  await goOn(id, { again: true })
  expect(doc(id).proposals.map(p => p.name).sort()).toEqual(NAMES)
  expect(Object.values(doc(id).work.read)).not.toContain('failed')
})

it('stops at once', async () => {
  mockCompose.mockImplementation((_, { signal }) => new Promise(done => signal.addEventListener('abort', () => done(null))))
  const id = startImport('novel', 'Notes', bible())
  await until(() => mockCompose.mock.calls.length > 0)
  stopImport(id)
  await rests(id)
  expect(run(id).problem).toBeUndefined()
  expect(doc(id).status).toBe('working')
})

it('doesn’t carry over to another writer', async () => {
  mockCompose.mockImplementation((_, { signal }) => new Promise(done => signal.addEventListener('abort', () => done(null))))
  startImport('novel', 'Notes', bible())
  await until(() => mockCompose.mock.calls.length > 0)
  store.dispatch(memory.turned('somebody else'))
  expect(mockCompose.mock.calls.every(([, o]) => o.signal.aborted)).toBe(true)
  await new Promise(done => setTimeout(done, 20))
  expect(store.getState().imports).toMatchObject({ docs: {}, runs: {} })
})

it('saves what is approved, takes it back, and finishes when all is answered', async () => {
  const id = startImport('novel', 'Notes', bible())
  await rests(id)
  const [first, ...rest] = doc(id).proposals.map(p => p.id)
  approve(id, [first])
  expect(story().entities).toHaveLength(novel().entities.length + 1)
  approve(id, [first])
  expect(story().entities).toHaveLength(novel().entities.length + 1)
  mockUndo.last!()
  expect(story().entities).toHaveLength(novel().entities.length)
  expect(doc(id).proposals.find(p => p.id === first)!.state).toBe('waiting')

  approve(id, rest)
  reject(id, [first])
  expect(doc(id).status).toBe('finished')
  await until(() => jest.mocked(tend).mock.calls.length > 0, 'the index')
  expect(retrySync).toHaveBeenCalled()
  await until(() => mockShelf.get(id)?.status === 'finished', 'it to be stored')
  expect(mockShelf.get(id)!.proposals.map(p => p.state).sort()).toEqual([...rest.map(() => 'approved'), 'rejected'])
})

it('reads only what is new in a later version of the bible', async () => {
  const one = startImport('novel', 'Notes', bible())
  await rests(one)
  approve(one, doc(one).proposals.map(p => p.id))
  await until(() => mockShelf.get(one)?.status === 'finished', 'it to be stored')
  mockCompose.mockClear()
  const two = startImport('novel', 'Notes 2', bible([...NAMES, 'Greta']))
  await rests(two)
  expect(asked('bible').join().match(/<section/g)).toHaveLength(1)
  expect(doc(two).proposals.map(p => p.name)).toEqual(['Greta'])
  expect(doc(two).work.skipped).toBe(NAMES.length)
})

it('says so when it can’t be stored', async () => {
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {})
  mockFail = new Error('offline')
  const id = startImport('novel', 'Notes', bible())
  await until(() => store.getState().imports.unsaved[id] === true, 'the warning')
  store.dispatch(imports.removed({ project: 'novel', id }))
  quiet.mockRestore()
})
