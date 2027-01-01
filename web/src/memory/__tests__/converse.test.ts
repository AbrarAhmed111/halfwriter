import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { ais } from '@/store/aisSlice'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import store from '@/store/store'
import { openTalks } from '@/store/talks'
import { toHtml } from '@/utils/text'
import type { Message } from '@/utils/types'
import type { compose as real, Job } from '@/utils/writer'
import { novel } from '../__fixtures__/story'

class MockWriterError extends Error {
  constructor(message: string, readonly passing = false) {
    super(message)
  }
}
const mockCompose = jest.fn<typeof real>()
jest.mock('@/utils/writer', () => ({ compose: mockCompose, WriterError: MockWriterError }))
jest.mock('@/components/ui/toast', () => ({ notify: () => {}, notifyDone: () => {}, notifyOops: () => {}, notifyStuck: () => {} }))
// There is no browser here, and these pages are plain paragraphs.
let mockBroken = false
jest.mock('@/edit/page', () => {
  const { schema } = jest.requireActual<typeof import('@/edit/page')>('@/edit/page')
  return {
    schema,
    pageOf(html: string) {
      if (mockBroken) throw new Error('Out of order')
      return schema.node('doc', null, [...html.matchAll(/<p>(.*?)<\/p>/g)].map(m => schema.node('paragraph', null, m[1] ? [schema.text(m[1])] : [])))
    },
    htmlOf: () => '',
  }
})
jest.mock('@/edit/shelf', () => ({ shelfFor: async () => ({ put: async () => {} }) }))
const page = new EventTarget()
Object.assign(global, { window: page })
const { ask, canUndo, CHAT, CHECK, goOn, leftSomething, onPage, settleChange, stop, takeBack, trimmed } = jest.requireActual<typeof import('../converse')>('../converse')

type Options = Parameters<typeof real>[1]
/** What is sent for a question, with the conversation so far. */
type Talking = Extract<Job, { task: 'chat' | 'plan' }>
const at = { project: 'novel', talk: CHAT }
const ai = { provider: 'gemini' as const, model: 'm' }
const said = (talk: string = CHAT) => store.getState().memory.talks.novel?.find(t => t.id === talk)?.messages ?? []
const last = (talk?: string): Message => said(talk).slice(-1)[0]
const live = () => store.getState().memory.live['novel/chat']
const story = () => store.getState().library.projects.novel
const until = async (test: () => unknown) => {
  for (let i = 0; i < 400 && !test(); i++) await new Promise(done => setTimeout(done, 10))
  expect(test()).toBeTruthy()
}
const over = () => until(() => Object.keys(store.getState().memory.live).length === 0)

/** What the co-writer was sent, and an AI that says `text` to it. */
const sent: Job[] = []
function says(text: string, more: { cut?: boolean; lose?: boolean; hang?: boolean } = {}) {
  mockCompose.mockImplementationOnce(async (asked, options: Options) => {
    const job = typeof asked === 'function' ? await asked() : asked
    sent.push(job)
    if (options.signal.aborted) return null
    options.onStage?.(ai)
    if ('read' in job) options.onRead?.({ type: 'read', sent: job.read.pieces.map(p => ({ id: p.id, tokens: 1, short: false })), left: [], budget: 1, window: 1 })
    if (text) options.onText(text, ai)
    if (more.lose) throw new MockWriterError('We couldn’t reach HalfWriter’s server.', true)
    if (more.hang) await new Promise(done => options.signal.addEventListener('abort', done))
    return options.signal.aborted ? null : { text, cut: Boolean(more.cut), ai }
  })
}
const talkTo = async (question: string, text: string, more?: Parameters<typeof says>[1]) => {
  says(text, more)
  ask(at, question)
  await over()
}

beforeEach(() => {
  mockCompose.mockReset()
  sent.length = 0
  store.dispatch(memory.turned(null))
  store.dispatch(library.projectPut(novel()))
})

describe('a question about “him”', () => {
  it('is sent with who was talked about, not only with who is in the open scene', async () => {
    const boy = { ...novel().entities[2], id: 'boy', name: 'The boy', summary: 'Climbs the stalk twice.' }
    store.dispatch(library.projectPut(novel({ entities: [...novel().entities, boy] })))
    await talkTo('who is the afghan boy', 'An unnamed youth [the boy, 1].')
    expect(last()).toMatchObject({ text: ['An unnamed youth.'], refs: ['boy'] })
    await talkTo('what happens to him, provide full story', 'He climbs.')
    const { pieces } = (sent[1] as Talking).read
    const score = (id: string) => pieces.find(p => p.id === id)?.score ?? 0
    expect(score('who-boy')).toBeGreaterThan(score('who-john'))
  })
})

describe('an answer', () => {
  it('is saved with its conversation, with what was read for it, and only when it is whole', async () => {
    says('She is tired [c5s1].', { hang: true })
    ask(at, 'How does Mara feel?', { scene: 'c5s1' })
    await until(() => live()?.message.text[0])
    expect(live().message.text).toEqual(['She is tired.'])
    expect(last().text).toEqual([''])
    stop(at)
    expect(last()).toMatchObject({ text: ['She is tired.'], cut: 'stopped', cites: ['c5s1'], ai })
    expect(last().read!.full).toContain(5)
    expect(live()).toBeUndefined()
  })

  it('says what is going on before the first word', async () => {
    says('', { hang: true })
    ask(at, 'How does Mara feel?')
    expect(live().stage).toBe('Finding what matters in your story')
    await until(() => live()?.stage === 'Asking AI')
    stop(at)
  })

  it('keeps what came when the connection is lost, and can go on from there', async () => {
    await talkTo('Is the ending earned?', 'No. It comes too early. The bell has not been', { lose: true })
    expect(last()).toMatchObject({ cut: 'lost', text: ['No. It comes too early. The bell has not been'] })
    expect(last().failed).toBeUndefined()
    says('The bell is never set up. Plant it in chapter 1.')
    goOn(at, last().id)
    await over()
    expect(last().text).toEqual(['No. It comes too early. The bell is never set up. Plant it in chapter 1.'])
    expect(last().cut).toBeUndefined()
    expect(said()).toHaveLength(2)
    const again = sent[1] as Talking
    expect(again.history).toEqual([{ role: 'user', content: 'Is the ending earned?' }, { role: 'assistant', content: 'No. It comes too early.' }])
    expect(again.text).toContain('Go on exactly where you stopped')
  })

  it('says when there was no room for the rest', async () => {
    await talkTo('Tell me everything', 'First, the bell.', { cut: true })
    expect(last().cut).toBe('length')
  })

  it('stays as it was when going on fails', async () => {
    await talkTo('Tell me everything', 'First, the bell. Then the', { cut: true })
    says('', { lose: true })
    goOn(at, last().id)
    await over()
    expect(last()).toMatchObject({ cut: 'length', text: ['First, the bell. Then the'] })
    expect(last().failed).toBeUndefined()
  })

  it('is put away before the page is closed', async () => {
    says('Half of it', { hang: true })
    ask(at, 'How does Mara feel?')
    await until(() => live()?.message.text[0])
    page.dispatchEvent(new Event('pagehide'))
    expect(last()).toMatchObject({ text: ['Half of it'], cut: 'lost' })
    stop(at)
  })

  it('never lands with the next writer', async () => {
    says('A secret', { hang: true })
    ask(at, 'How does Mara feel?')
    await until(() => live()?.message.text[0])
    store.dispatch(memory.turned('somebody'))
    stop(at)
    expect(said()).toEqual([])
    expect(live()).toBeUndefined()
  })
})

describe('the chat beside the page', () => {
  it('is still there after a refresh', async () => {
    const held = new Map<string, string>()
    global.localStorage = {
      getItem: k => held.get(k) ?? null, setItem: (k, v) => void held.set(k, v), removeItem: k => void held.delete(k),
      clear: () => held.clear(), key: () => null, length: 0,
    }
    const kept = openTalks(store, null)
    await talkTo('Who is Fenn?', 'A ferryman.')
    kept.close(false)
    store.dispatch(memory.turned(null))
    expect(said()).toEqual([])
    openTalks(store, null).close(false)
    expect(said().map(m => m.text[0])).toEqual(['Who is Fenn?', 'A ferryman.'])
  })

  it('still knows what was said long ago', async () => {
    await talkTo('Should Mara keep a parrot called Biscuit?', 'Only if Biscuit repeats the ledger numbers.')
    for (let i = 0; i < 14; i++) await talkTo(`Question ${i}`, `Answer ${i}.`)
    await talkTo('What did we say about Biscuit?', 'That.')
    const { read, history } = sent[sent.length - 1] as Talking
    expect(history).toHaveLength(20)
    expect((sent[sent.length - 2] as Talking).history).toHaveLength(28)
    expect(JSON.stringify(history)).not.toContain('Biscuit')
    expect(read.pieces.find(p => p.id === 'conversation')!.text).toContain('parrot called Biscuit')
    expect(read.pieces.find(p => p.id.startsWith('talk:chat:'))!.text).toContain('repeats the ledger numbers')
  }, 20_000)

  it('asks again in place of the last question', async () => {
    await talkTo('Who is Fen?', 'Nobody I know.')
    says('A ferryman.')
    ask(at, 'Who is Fenn?', { again: said()[0].id })
    await over()
    expect(said().filter(m => !m.gone).map(m => m.text[0])).toEqual(['Who is Fenn?', 'A ferryman.'])
    expect(JSON.stringify(sent[1])).not.toContain('Nobody I know')
    // Their ids stay, or another device would bring them back.
    expect(said().filter(m => m.gone)).toHaveLength(2)
  })

  it('takes a name picked with @ as a name', async () => {
    store.dispatch(library.sceneWritten({ project: 'novel', scene: 'c3s1', html: toHtml(['The lamp was out.']) }))
    await talkTo('Does @Mara Voss act oddly in @Chapter 3?', 'No.')
    expect((sent[0] as { text: string }).text).toBe('Does Mara Voss act oddly in Chapter 3?')
    expect(said()[0].text[0]).toContain('@Mara Voss')
    expect((sent[0] as Talking).read.pages.some(p => p.chapter === 3 && p.asked)).toBe(true)
  })

  it('still checks the page when asked if it fits', async () => {
    says('It does.')
    ask(at, CHECK, { scene: 'c5s1' })
    await over()
    expect(sent[0].task).toBe('check')
    expect(last().read!.full).toContain(5)
  })
})

describe('changes to the notes', () => {
  const add = '@@ {"do":"add","kind":"person","name":"Lena"}'
  const remove = '@@ {"do":"remove","who":"fenn"}'
  const has = (name: string) => story().entities.some(e => e.name === name)

  it('happen at once when nothing can be lost, and wait for a yes when something can', async () => {
    await talkTo('Add Lena and delete Fenn', `Lena is in. Shall I delete Fenn?\n${add}\n${remove}`)
    const { id } = last()
    expect(last().text).toEqual(['Lena is in. Shall I delete Fenn?'])
    expect(last().done).toMatchObject([{ text: 'Added Lena' }, { asks: true }])
    expect([has('Lena'), has('Fenn')]).toEqual([true, true])
    await settleChange(at, id, 1, true)
    expect(has('Fenn')).toBe(false)
    expect(leftSomething(last())).toBe(true)
    takeBack(at, id)
    expect([has('Lena'), has('Fenn')]).toEqual([true, true])
    takeBack(at, id)
    expect(has('Lena')).toBe(false)
    expect(last().done!.map(d => d.undone)).toEqual([true, true])
    expect(canUndo(id)).toBe(false)
  })

  it('wait for a yes when the author only told something', async () => {
    const before = story()
    await talkTo('Lena rows the ferry with Fenn', `Good to know.\n${add}`)
    expect(story()).toBe(before)
    expect(last().done).toMatchObject([{ asks: true, text: 'Add Lena' }])
    await settleChange(at, last().id, 0, true)
    expect(has('Lena')).toBe(true)
  })

  it('are left alone after a no', async () => {
    await talkTo('Delete Fenn', `Shall I?\n${remove}`)
    await settleChange(at, last().id, 0, false)
    expect(has('Fenn')).toBe(true)
    expect(last().done![0]).toMatchObject({ declined: true })
    expect(last().done![0].asks).toBeUndefined()
    await settleChange(at, last().id, 0, true)
  })

  it('never come from a what if', async () => {
    const before = story()
    await talkTo('What if Fenn never existed?', `Then nobody rows.\n${remove}\n${add}`)
    expect(story()).toBe(before)
    expect(last().done).toHaveLength(1)
    expect(last().done![0]).toMatchObject({ failed: true, text: expect.stringContaining('Nothing was changed') })
  })
})

describe('changes to a scene', () => {
  const wish = '@@ {"do":"page","scene":"c5s1","wish":"Colder."}'
  const edits = () => store.getState().edits.docs

  it('are only suggested, after what was just typed is in the story', async () => {
    const save = jest.fn()
    onPage.save = save
    says(`I’d make him colder.\n${wish}`)
    says('{"done":true}')
    ask(at, 'Make Fenn colder', { scene: 'c5s1' })
    await over()
    const before = story()
    expect(save).toHaveBeenCalledTimes(1)
    const [page] = last().pages!
    expect(page.scene).toBe('c5s1')
    expect(edits()[page.edit]).toMatchObject({ asked: true, mode: 'deep' })
    expect(edits()[page.edit]!.wish).toContain('“Make Fenn colder”')
    expect(last().done).toBeUndefined()
    // Asking again would hide what is waiting there.
    expect(leftSomething(last())).toBe(true)
    await until(() => sent[1]?.task === 'edit')
    expect(story().parts).toBe(before.parts)
    expect(sent[0]).toMatchObject({ task: 'chat', pages: true })
  })

  it('leave the chat working when they can’t even begin', async () => {
    mockBroken = true
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {})
    await talkTo('Make Fenn colder', `I’d make him colder.\n${wish}`)
    mockBroken = false
    quiet.mockRestore()
    expect(last()).toMatchObject({ text: ['I’d make him colder.'], done: [{ failed: true }] })
    await talkTo('Who is Fenn?', 'A ferryman.')
    expect(last().text).toEqual(['A ferryman.'])
  })

  it('never come from a plain question', async () => {
    const before = story()
    await talkTo('Why did you do that?', `He was too warm.\n${wish}\n@@ {"do":"add","kind":"person","name":"Lena"}`)
    expect(last().text).toEqual(['He was too warm.'])
    expect(last().pages).toBeUndefined()
    expect(last().done).toBeUndefined()
    expect(story()).toBe(before)
  })
})

describe('a few words after an answer', () => {
  it('stay with that answer, and change nothing', async () => {
    await talkTo('provide me all characters list', 'Mara, Fenn.')
    const before = story()
    await talkTo('with little descriptions', 'I suggest sensory details.\n@@ {"do":"page","scene":"c5s1","wish":"Add sensory details."}\n@@ {"do":"add","kind":"person","name":"Lena"}')
    const job = sent[1] as Talking
    expect(job.pages).toBe(false)
    expect(job.text).toMatch(/^with little descriptions\n\n\(This goes on about your last answer, to “provide me all characters list”/)
    expect(job.history[0].content).toBe('provide me all characters list')
    expect(last().pages).toBeUndefined()
    expect(last().done).toBeUndefined()
    expect(story()).toBe(before)
    // The author sees only what they typed.
    expect(said()[2].text).toEqual(['with little descriptions'])
  })
})

describe('what did you change', () => {
  it('is answered from what is known, without an AI', async () => {
    await talkTo('Make Fenn stubborn', 'Noted.\n@@ {"do":"change","who":"fenn","add":{"traits":["stubborn"]}}')
    const { id, done } = last()
    expect(done![0].what).toMatchObject([{ label: 'Traits', now: expect.stringContaining('stubborn') }])
    ask(at, 'What did you change?')
    expect(last()).toMatchObject({ recalls: id, text: [expect.stringContaining('word for word')] })
    expect(sent).toHaveLength(1)
    takeBack(at, id)
    ask(at, 'What did you change?')
    expect(last().text[0]).toContain('You took it back')
  })

  it('goes to the AI when nothing was changed', async () => {
    await talkTo('What did you change?', 'Nothing yet.')
    expect(last().text).toEqual(['Nothing yet.'])
  })
})

describe('planning', () => {
  it('sends the conversation, and makes no notes by itself', async () => {
    const plan = { project: 'novel', talk: 't1' }
    says('Let her drown.\n@@ {"kind":"death","text":"Mara drowns.","status":"proposed"}\n@')
    ask(plan, 'How should it end?')
    await over()
    expect(sent[0].task).toBe('plan')
    expect(last('t1').text).toEqual(['Let her drown.'])
    expect(last('t1').notes ?? last('t1').done ?? last('t1').found).toBeUndefined()
  })
})

describe('going on', () => {
  it('starts from the last whole sentence', () => {
    expect(trimmed(['One. Two is'])).toEqual(['One.'])
    expect(trimmed(['One.', 'Two is'])).toEqual(['One.'])
    expect(trimmed(['All of it.'])).toEqual(['All of it.'])
    expect(trimmed(['no end in sight'])).toEqual(['no end in sight'])
  })
})

describe('a rewrite of the page', () => {
  const edits = () => store.getState().edits.docs
  beforeEach(() => void store.dispatch(ais.restored({ gemini: { keys: [{ id: 'k', secret: 'test', rests: {} }] } } as never)))
  const SIMPLER = 'can you make the english little bit not use complex english words in this entire chaper'

  it('begins at once when it is plainly asked for, with all of the chapter', async () => {
    says('{"done":true}')
    const before = story()
    ask(at, SIMPLER, { scene: 'c5s1' })
    await until(() => last().pages)
    await until(() => sent.length)
    expect(sent.map(j => j.task)).toEqual(['edit'])
    const doc = edits()[last().pages![0].edit]!
    expect(doc.wish).toContain(SIMPLER)
    expect(new Set(doc.paras.map(p => p.scene))).toEqual(new Set(before.parts[0].chapters[4].scenes.map(s => s.id)))
    expect(last().text[0]).toContain('chapter 5')
    expect(story().parts).toBe(before.parts)
  })

  it('is made when the co-writer only promises it', async () => {
    says('I will rewrite chapter 5 with colder words.')
    says('{"done":true}')
    ask(at, 'it all feels too warm to me, colder please', { scene: 'c5s1' })
    await over()
    expect(last().pages).toHaveLength(1)
    await until(() => sent[1]?.task === 'edit')
  })

  it('waits for a yes when it is only offered, and then follows the first request', async () => {
    await talkTo('it all feels too warm to me', 'Do you want me to rewrite chapter 5 with colder words?')
    expect(last().pages).toBeUndefined()
    says('{"done":true}')
    ask(at, 'yes', { scene: 'c5s1' })
    await until(() => last().pages)
    expect(edits()[last().pages![0].edit]!.wish).toContain('too warm')
    await until(() => sent[1]?.task === 'edit')
  })
})
