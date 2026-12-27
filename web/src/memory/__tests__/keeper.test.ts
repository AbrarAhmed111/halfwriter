import { afterEach, beforeEach, expect, it, jest } from '@jest/globals'
import { ais } from '@/store/aisSlice'
import { desk } from '@/store/deskSlice'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import { novel } from '../__fixtures__/story'

const mockMean = jest.fn(async () => 1)
jest.mock('@/store/store', () => {
  const { configureStore } = jest.requireActual<typeof import('@reduxjs/toolkit')>('@reduxjs/toolkit')
  const slice = (path: string) => jest.requireActual<{ default: never }>(path).default
  return {
    __esModule: true,
    default: configureStore({
      reducer: {
        ais: slice('@/store/aisSlice'),
        desk: slice('@/store/deskSlice'),
        library: slice('@/store/librarySlice'),
        memory: slice('@/store/memorySlice'),
      },
      middleware: get => get({ serializableCheck: false, immutableCheck: false }),
    }),
  }
})
jest.mock('@/components/ui/toast', () => ({ notify: jest.fn() }))
jest.mock('../cloud', () => ({
  memoryCloud: () => ({
    known: async () => new Map(), put: async () => new Map(), drop: async () => {}, tie: async () => {}, mean: mockMean, log: async () => {},
  }),
}))

// Loaded here because the stand-ins above have to be in place first.
const store = jest.requireMock<typeof import('@/store/store')>('@/store/store').default
const { tend } = jest.requireActual<typeof import('../keeper')>('../keeper')

/** What each AI answers: vectors, or why it failed. */
let answers: Record<string, string>
let asked: string[]
let turn = 0

beforeEach(() => {
  asked = []
  mockMean.mockClear()
  store.dispatch(library.restored({ projects: { one: novel({ id: 'one' }), two: novel({ id: 'two' }), three: novel({ id: 'three' }) } }))
  store.dispatch(memory.turned(`writer-${turn++}`))
  const key = (id: string) => ({ keys: [{ id, secret: `sk-${id}`, rests: {} }] })
  store.dispatch(ais.restored({ openai: key('openai'), gemini: key('gemini') }))
  const { models } = store.getState().desk.prefs
  store.dispatch(desk.prefsSet({ meaning: true, models: { ...models, embedding: 'openai' } }))
  globalThis.fetch = (async (_: string, init: { body: string }) => {
    const { ai, texts } = JSON.parse(init.body)
    asked.push(ai.provider)
    const reason = answers[ai.provider]
    const failure = { provider: ai.provider, key: ai.provider, model: 'm', reason, state: null, rest: 0 }
    const model = { openai: 'text-embedding-3-small', gemini: 'gemini-embedding-001' }[ai.provider as 'openai']
    return {
      ok: true,
      json: async () => reason
        ? { model: null, vectors: [], tokens: 0, failures: [failure] }
        : { model: `${ai.provider}/${model}`, vectors: texts.map(() => [1]), tokens: 1, failures: [] },
    }
  }) as never
})

// Signing out drops the timer for the next try.
afterEach(async () => {
  store.dispatch(memory.turned(null))
  await tend()
})

const settled = async () => {
  await tend(true)
  for (let i = 0; i < 200; i++) {
    await new Promise(done => setTimeout(done, 10))
    const all = Object.values(store.getState().memory.indexing)
    if (all.length && all.every(s => !s.busy) && (all.some(s => s.problem) || all.length === Object.keys(store.getState().library.projects).length)) return all
  }
  throw new Error('It never settled')
}

it('hands over to the next AI for good when no key of the chosen one can do it', async () => {
  answers = { openai: 'model_or_endpoint_not_found' }
  const all = await settled()
  expect(all.every(s => !s.problem && s.done === s.total)).toBe(true)
  expect(asked.filter(a => a === 'openai')).toHaveLength(1)
  expect(store.getState().desk.prefs.models.embedding).toBe('gemini')
  expect(mockMean.mock.calls.every(c => (c as unknown[])[1] === 'gemini/gemini-embedding-001')).toBe(true)
})

it('waits out a short outage, which would cost a whole new reading', async () => {
  answers = { openai: 'rate_limit_or_quota' }
  const all = await settled()
  expect(asked).toEqual(['openai'])
  expect(all.find(s => s.problem)!.problem).toContain('Try again in a minute')
  expect(store.getState().desk.prefs.models.embedding).toBe('openai')
})

it('says what stopped the chosen AI, and keeps it, when no other can do it either', async () => {
  answers = { openai: 'model_or_endpoint_not_found', gemini: 'invalid_api_key' }
  const all = await settled()
  expect(asked).toEqual(['openai', 'gemini'])
  expect(all.find(s => s.problem)!.problem).toContain('ChatGPT key isn’t allowed')
  expect(store.getState().desk.prefs.models.embedding).toBe('openai')
})
