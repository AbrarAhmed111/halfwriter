import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { novel } from '@/memory/__fixtures__/story'
import { library } from '@/store/librarySlice'
import store from '@/store/store'

const mockCompose = jest.fn<(job: { task: string; context: string }, o: object) => Promise<unknown>>()
jest.mock('@/utils/writer', () => ({ compose: mockCompose, WriterError: class WriterError extends Error {} }))
const mockSaid: { text: string; undo?: () => void }[] = []
jest.mock('@/components/ui/toast', () => {
  const say = (text: string, undo?: () => void) => void mockSaid.push({ text, undo })
  return { notify: say, notifyDone: say, notifyOops: say, notifyStuck: say }
})
const { findQuestions } = jest.requireActual<typeof import('../questions')>('../questions')

const story = { ...novel(), threads: [] }
const now = () => store.getState().library.projects[story.id]
const question = '{"kind":"question","name":"The bell","question":"Who rings it?","status":"active","beats":[{"chapter":1,"text":"It rings"}]}'

beforeEach(() => {
  mockCompose.mockReset()
  mockSaid.length = 0
  store.dispatch(library.projectPut(story))
})

describe('finding open questions', () => {
  it('keeps the questions and nothing else, and can take them back', async () => {
    mockCompose.mockResolvedValue({ text: `{"kind":"character","name":"Nobody Known"}\n${question}\n` })
    await findQuestions(story.id)
    expect(now().threads).toMatchObject([{ name: 'The bell', question: 'Who rings it?' }])
    expect(now().entities).toEqual(story.entities)
    expect(mockSaid[0].text).toBe('Found 1 question')
    mockSaid[0].undo!()
    expect(now().threads).toEqual([])
  })

  it('adds nothing when a chapter went meanwhile', async () => {
    mockCompose.mockImplementation(async () => {
      store.dispatch(library.chapterEdited({ project: story.id, chapter: story.parts[0].chapters[0].id, change: { archived: true } }))
      return { text: question }
    })
    await findQuestions(story.id)
    expect(now().threads).toEqual([])
    expect(mockSaid[0].text).toMatch(/chapters changed/)
  })

  it('says so when it found none', async () => {
    mockCompose.mockResolvedValue({ text: 'Nothing here.' })
    await findQuestions(story.id)
    expect(mockSaid[0].text).toMatch(/nothing open/)
  })
})
