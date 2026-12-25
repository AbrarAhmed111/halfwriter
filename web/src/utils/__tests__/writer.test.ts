import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import toast from 'react-hot-toast'
import { renderToStaticMarkup } from 'react-dom/server'
import { contextFor, contextText, passagesFor, takeCites } from '@/components/write/context'
import { emptyProject, seedProjects } from '@/data'
import { ais } from '@/store/aisSlice'
import { defaultPrefs, desk } from '@/store/deskSlice'
import store from '@/store/store'
import { compose, readEvents, WriterError } from '../writer'

const said: string[] = []
jest.spyOn(toast, 'custom').mockImplementation(note => {
  const shown = typeof note === 'function' ? note({ visible: true } as never) : note
  said.push(renderToStaticMarkup(shown as never).replace(/<[^>]+>/g, ''))
  return ''
})

type Session = { data: { session: { access_token: string } | null }; error: { name: string } | null }
const loaded = jest.fn()
const getSession = jest.fn<() => Promise<Session>>()
jest.mock('@/lib/supabaseClient', () => {
  loaded()
  return { supabase: { auth: { getSession } } }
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

describe('writing with saved keys', () => {
  const fetched = jest.fn<typeof fetch>()
  const real = global.fetch
  const signedIn: Session = { data: { session: { access_token: 'token-1' } }, error: null }
  const signedOut = (name?: string): Session => ({ data: { session: null }, error: name ? { name } : null })
  const run = (signal = new AbortController().signal) =>
    compose(
      { task: 'lines', context: 'She waited.', avoid: [] },
      { project: 'mine', sample: () => '', onText: () => {}, signal, pace: 0 },
    )
  const save = () =>
    store.dispatch(
      ais.keySaved({
        ai: 'gemini',
        id: 'saved-1',
        saved: { user: 'u1', sealed: 'sealed-1', fingerprint: 'f', last4: '', created_at: '2026-12-25T00:00:00Z' },
      }),
    )
  const sent = () => fetched.mock.calls[0][1]!

  beforeEach(() => {
    global.fetch = fetched
    fetched.mockReset()
    fetched.mockImplementation(async () => new Response(bytes(...lines({ type: 'done', cut: false }))))
    // So the next use of the client loads it again, and is counted.
    jest.resetModules()
    loaded.mockReset()
    getSession.mockReset()
    getSession.mockResolvedValue(signedIn)
    store.dispatch(ais.restored({}))
    store.dispatch(desk.prefsSet({ ...defaultPrefs, models: { ...defaultPrefs.models, writing: 'gemini' } }))
  })
  afterEach(() => {
    global.fetch = real
    jest.useRealTimers()
  })

  it('sends the sign-in token along with a saved key', async () => {
    save()
    await run()
    expect(sent().headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer token-1' })
    expect(JSON.parse(sent().body as string).ais[0].keys).toEqual([{ id: 'saved-1', sealed: 'sealed-1', resting: {} }])
  })

  it('leaves the account alone when every key is in this browser', async () => {
    store.dispatch(ais.keyAdded('gemini', 'sk-1'))
    await run()
    expect(sent().headers).toEqual({ 'Content-Type': 'application/json' })
    expect(loaded).not.toHaveBeenCalled()
  })

  it('asks to sign in again when there is no session', async () => {
    save()
    for (const answer of [signedOut(), signedOut('AuthApiError')]) {
      getSession.mockResolvedValue(answer)
      await expect(run()).rejects.toThrow(new WriterError('Sign in again to use your saved keys.'))
    }
    expect(fetched).not.toHaveBeenCalled()
  })

  it('asks to sign in again when the server turns the token down', async () => {
    save()
    fetched.mockResolvedValue(new Response('{}', { status: 401 }))
    await expect(run()).rejects.toThrow(new WriterError('Sign in again to use your saved keys.'))
  })

  it('blames the connection when the sign-in can’t be checked', async () => {
    save()
    getSession.mockResolvedValue(signedOut('AuthRetryableFetchError'))
    await expect(run()).rejects.toThrow('reach')
    getSession.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(run()).rejects.toThrow('reach')
    jest.resetModules()
    loaded.mockImplementation(() => {
      throw new Error('Loading chunk failed')
    })
    await expect(run()).rejects.toThrow('reach')
    expect(fetched).not.toHaveBeenCalled()
    fetched.mockResolvedValue(new Response('{}', { status: 503 }))
    loaded.mockReset()
    getSession.mockResolvedValue(signedIn)
    jest.resetModules()
    await expect(run()).rejects.toThrow('reach')
  })

  it('gives up on a sign-in after 8 seconds', async () => {
    save()
    jest.useFakeTimers()
    getSession.mockReturnValue(new Promise(() => {}))
    let failure: unknown
    void run().catch(error => (failure = error))
    await jest.advanceTimersByTimeAsync(7_999)
    expect(failure).toBeUndefined()
    await jest.advanceTimersByTimeAsync(1)
    expect(failure).toBeInstanceOf(WriterError)
    expect((failure as Error).message).toContain('reach')
    expect(fetched).not.toHaveBeenCalled()
  })

  it('stops at once while the token is being fetched', async () => {
    save()
    jest.useFakeTimers()
    const control = new AbortController()
    getSession.mockImplementation(() => {
      control.abort()
      return new Promise(() => {})
    })
    expect(await run(control.signal)).toBeNull()
    expect(getSession).toHaveBeenCalled()
    expect(jest.getTimerCount()).toBe(0)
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
