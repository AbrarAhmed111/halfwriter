import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import toast from 'react-hot-toast'
import { renderToStaticMarkup } from 'react-dom/server'
import { contextFor, contextText, passagesFor, takeCites } from '@/components/write/context'
import { emptyProject, seedProjects } from '@/data'
import { ais } from '@/store/aisSlice'
import { defaultPrefs, desk } from '@/store/deskSlice'
import store from '@/store/store'
import { compose, readEvents } from '../writer'

const said: string[] = []
jest.spyOn(toast, 'custom').mockImplementation(note => {
  const shown = typeof note === 'function' ? note({ visible: true } as never) : note
  said.push(renderToStaticMarkup(shown as never).replace(/<[^>]+>/g, ''))
  return ''
})

const story = seedProjects()['the-ashen-crown']
const bytes = (...chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach(c => controller.enqueue(new TextEncoder().encode(c)))
      controller.close()
    },
  })
const lines = (...events: object[]) => events.map(e => `${JSON.stringify(e)}\n`)

describe('reading the answer', () => {
  it('puts lines back together wherever the network cut them', async () => {
    const whole = new TextEncoder().encode(lines({ type: 'text', text: 'Não “sei”' }, { type: 'done', cut: false }).join(''))
    const split = new ReadableStream<Uint8Array>({
      start(controller) {
        whole.forEach(byte => controller.enqueue(Uint8Array.of(byte)))
        controller.close()
      },
    })
    const events = []
    for await (const e of readEvents(split)) events.push(e)
    expect(events).toEqual([{ type: 'text', text: 'Não “sei”' }, { type: 'done', cut: false }])
  })
})

describe('asking the co-writer', () => {
  const fetched = jest.fn<typeof fetch>()
  const real = global.fetch
  const shown: string[] = []
  const run = (signal = new AbortController().signal, project = 'mine') =>
    compose(
      { task: 'lines', context: 'She waited.', avoid: [] },
      { project, sample: () => 'Ready-made.', onText: t => shown.push(t), signal, pace: 0 },
    )
  const reply = (...events: object[]) => fetched.mockResolvedValue(new Response(bytes(...lines(...events))))

  beforeEach(() => {
    global.fetch = fetched
    fetched.mockReset()
    shown.length = said.length = 0
    store.dispatch(ais.restored({}))
    store.dispatch(desk.prefsSet({ ...defaultPrefs, models: { ...defaultPrefs.models, writing: 'gemini' } }))
    store.dispatch(ais.keyAdded('gemini', 'sk-1'))
    store.dispatch(ais.keyAdded('gemini', 'sk-2'))
  })
  afterEach(() => {
    global.fetch = real
  })
  const keys = () => store.getState().ais.gemini!.keys
  const at = (i: number) => ({ provider: 'gemini', key: keys()[i].id, model: 'gemini-2.5-flash-lite' })

  it('moves to the next key, says so, and rests the empty one', async () => {
    reply(
      { type: 'failed', ...at(0), reason: 'out_of_balance', state: 'empty', rest: 3600 },
      { type: 'using', ...at(1) },
      { type: 'text', text: 'Then the ' },
      { type: 'text', text: 'door opened. ' },
      { type: 'done', cut: false },
    )
    expect(await run()).toEqual({ text: 'Then the door opened.', cut: false, sample: false })
    expect(shown).toEqual(['Then the ', 'Then the door opened. '])
    expect(said).toEqual(['Gemini key 1 is out of balance. Using key 2.'])
    expect(keys()[0].rests['*'].state).toBe('empty')
    expect(keys()[1].worked).toBe(true)

    reply({ type: 'done', cut: false })
    await run()
    const sent = JSON.parse(fetched.mock.calls[1][1]!.body as string)
    expect(sent.ais[0].keys[0].resting['*']).toBeGreaterThan(3500)
  })

  it('drops the words of an answer that broke off', async () => {
    reply(
      { type: 'using', ...at(0) },
      { type: 'text', text: 'Half a sen' },
      { type: 'restart' },
      { type: 'failed', ...at(0), reason: 'network_or_timeout', state: 'resting', rest: 60 },
      { type: 'using', ...at(1) },
      { type: 'text', text: 'A whole one.' },
      { type: 'done', cut: false },
    )
    expect((await run())?.text).toBe('A whole one.')
    expect(shown).toEqual(['Half a sen', '', 'A whole one.'])
  })

  it('says what to do when nothing works', async () => {
    reply({ type: 'failed', ...at(0), reason: 'out_of_balance', state: 'empty', rest: 3600 }, { type: 'error' })
    await expect(run()).rejects.toThrow('All your keys have run out')
    reply({ type: 'text', text: 'Cut o' })
    await expect(run()).rejects.toThrow('server')
    fetched.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(run()).rejects.toThrow('server')
    fetched.mockResolvedValue(new Response('{}', { status: 422 }))
    await expect(run()).rejects.toThrow('Settings')
  })

  it('stops quietly when the writer stops it', async () => {
    const control = new AbortController()
    fetched.mockImplementation(async () => {
      control.abort()
      throw new DOMException('Aborted', 'AbortError')
    })
    expect(await run(control.signal)).toBeNull()
  })

  it('sends nothing online when writing stays on this computer', async () => {
    store.dispatch(desk.prefsSet({ localOnly: true }))
    await expect(run()).rejects.toThrow('Ollama')
    expect(fetched).not.toHaveBeenCalled()
  })

  it('without an AI, answers only on the sample story', async () => {
    store.dispatch(ais.restored({}))
    await expect(run()).rejects.toThrow('Connect an AI')
    expect(await run(undefined, 'the-ashen-crown')).toEqual({ text: 'Ready-made.', cut: false, sample: true })
    expect(fetched).not.toHaveBeenCalled()
  })
})

describe('what the co-writer reads', () => {
  const scene = 'c31s2'
  const reach = 2000

  it('sends the rules, the people and the page', () => {
    const text = contextText(story, scene, reach, [])
    expect(text).toContain('# The Ashen Crown (Fantasy)')
    expect(text).toContain('## Things to avoid')
    expect(text).toContain('[c31s2] Chapter 31')
    expect(text).toContain('Emily walked slowly toward the door.')
  })

  it('leaves out every part that is turned off', () => {
    contextFor(story, scene, reach)
      .filter(p => p.text)
      .forEach(p => {
        const text = contextText(story, scene, reach, [p.id])
        expect({ id: p.id, sent: text.includes(p.text) }).toEqual({ id: p.id, sent: false })
      })
  })

  it('does not bring a scene back as a passage once it is turned off', () => {
    const question = 'Why did Emily walk slowly toward the door with the lantern and the iron?'
    expect(passagesFor(story, question, scene, 10, [])).toContain('[c31s2]')
    expect(passagesFor(story, question, scene, 10, ['now'])).not.toContain('[c31s2]')
    expect(passagesFor(story, question, scene, 10, ['before'])).not.toContain('[c31s1]')
    expect(passagesFor(story, question, scene, 10, ['passages'])).toBe('')
  })

  it('stops at the place the new lines go, and shows what follows', () => {
    const page = { before: 'She knocked.', after: 'Nobody came.' }
    const text = contextText(story, scene, reach, [], page)
    expect(text).toContain('She knocked.')
    expect(text).not.toContain('Emily walked slowly toward the door.')
    expect(text).toMatch(/What comes after the new lines\nNobody came\./)
    expect(contextText(story, scene, reach, ['now'], page)).not.toMatch(/She knocked|Nobody came/)
  })

  it('works on a story with nothing in it', () => {
    const blank = emptyProject('mine', 'Mine', 'Mystery')
    expect(contextText(blank, blank.current, reach, [])).toContain('# Mine')
    expect(passagesFor(blank, 'Who?', blank.current, reach, [])).toBe('')
  })
})

describe('where an answer came from', () => {
  it('takes scene labels out of the text', () => {
    expect(takeCites('The sack [c9s1]. A map [c14s2, c17s1].', story)).toEqual({
      text: 'The sack. A map.',
      cites: ['c9s1', 'c14s2', 'c17s1'],
    })
  })

  it('hides a label that is still arriving, and leaves other brackets alone', () => {
    expect(takeCites('The sack [c9', story).text).toBe('The sack')
    expect(takeCites('He said [sic] so [c99s9].', story)).toEqual({ text: 'He said [sic] so [c99s9].', cites: [] })
  })
})
