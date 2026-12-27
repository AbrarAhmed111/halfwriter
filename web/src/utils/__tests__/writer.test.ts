import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import toast from 'react-hot-toast'
import { renderToStaticMarkup } from 'react-dom/server'
import { takeCites, unlabelled } from '@/components/write/context'
import { novel } from '@/memory/__fixtures__/story'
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

const story = novel()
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

describe('what an answer took', () => {
  const real = global.fetch
  const usage = { input: 900, output: 20, cached: 500, written: 60, context: 0, saved: 0, cost: null }
  const using = (key: string) => ({ type: 'using', provider: 'gemini', key, model: 'm', input: 800 })
  const runs = () => store.getState().memory.runs.spent ?? []
  const go = (signal: AbortSignal, onText = () => {}) => compose({ task: 'summary', text: 'Words' }, { project: 'spent', onText, signal })
  beforeEach(() => {
    store.dispatch(ais.restored({}))
    store.dispatch(ais.keyAdded('gemini', 'sk-1'))
  })
  afterEach(() => {
    global.fetch = real
  })

  it('is noted for the attempt that broke off as well as for the one that finished', async () => {
    global.fetch = (async () => new Response(bytes(...lines(
      using('a'), { type: 'text', text: 'Half an ans' }, { type: 'restart' },
      { type: 'failed', provider: 'gemini', key: 'a', model: 'm', reason: 'network', state: null, rest: 0 },
      using('b'), { type: 'text', text: 'All of it.' }, { type: 'done', cut: false, usage },
    )))) as typeof fetch
    await go(new AbortController().signal)
    expect(runs().slice(0, 2)).toMatchObject([
      { outcome: 'done', input: 900, written: 60, tries: 2 },
      { outcome: 'broken', input: 800, output: 3, cost: null, tries: 1 },
    ])
  })

  it('is noted when the author stops it', async () => {
    const before = runs().length
    const control = new AbortController()
    global.fetch = (async () => new Response(bytes(...lines(using('a'), { type: 'text', text: 'Some' }, { type: 'text', text: 'more' })))) as typeof fetch
    expect(await go(control.signal, () => control.abort())).toBeNull()
    expect(runs()).toHaveLength(before + 1)
    expect(runs()[0]).toMatchObject({ outcome: 'stopped', input: 800 })
  })
})

describe('asking the co-writer', () => {
  const fetched = jest.fn<typeof fetch>()
  const real = global.fetch
  const shown: string[] = []
  const run = (signal = new AbortController().signal) =>
    compose(
      { task: 'lines', read: { pieces: [], whole: 0, why: {}, pages: [] }, avoid: [] },
      { project: 'mine', onText: t => shown.push(t), signal },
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
    expect(await run()).toEqual({
      text: 'Then the door opened.',
      cut: false,
      ai: { provider: 'gemini', model: 'gemini-2.5-flash-lite' },
    })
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

  it('tries again by itself when the server is away for a moment', async () => {
    fetched.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetched.mockResolvedValueOnce(new Response('', { status: 502 }))
    fetched.mockResolvedValueOnce(new Response(bytes(...lines({ type: 'using', ...at(0) }, { type: 'text', text: 'Here.' }, { type: 'done', cut: false }))))
    expect((await run())?.text).toBe('Here.')
    expect(fetched).toHaveBeenCalledTimes(3)
  })

  it('doesn’t ask twice once words have come, and knows Settings can’t mend a connection', async () => {
    reply({ type: 'using', ...at(0) }, { type: 'text', text: 'Cut o' })
    await expect(run()).rejects.toMatchObject({ passing: true })
    expect(fetched).toHaveBeenCalledTimes(1)
    fetched.mockResolvedValue(new Response('{}', { status: 422 }))
    await expect(run()).rejects.toMatchObject({ passing: false })
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  it('waits its turn when the server asks for a moment', async () => {
    const hold = (seconds: string) => new Response('{}', { status: 429, headers: { 'Retry-After': seconds } })
    fetched.mockResolvedValueOnce(hold('1'))
    fetched.mockResolvedValueOnce(new Response(bytes(...lines({ type: 'using', ...at(0) }, { type: 'text', text: 'Here.' }, { type: 'done', cut: false }))))
    expect((await run())?.text).toBe('Here.')
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  it('never blames the keys when too much was asked of the server', async () => {
    for (const headers of [{ 'Retry-After': '40' }, undefined]) {
      fetched.mockReset()
      fetched.mockResolvedValue(new Response('{}', { status: 429, headers }))
      await expect(run()).rejects.toMatchObject({ message: expect.stringContaining('Your keys are fine'), passing: true })
      expect(fetched).toHaveBeenCalledTimes(1)
    }
    expect(keys().every(k => !Object.keys(k.rests).length)).toBe(true)
    fetched.mockResolvedValue(new Response('{}', { status: 413 }))
    await expect(run()).rejects.toMatchObject({ message: expect.stringContaining('too much text'), passing: true })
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

  it('asks for an AI when none is connected', async () => {
    store.dispatch(ais.restored({}))
    await expect(run()).rejects.toThrow('Connect an AI')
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
      { task: 'lines', read: { pieces: [], whole: 0, why: {}, pages: [] }, avoid: [] },
      { project: 'mine', onText: () => {}, signal },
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

describe('where an answer came from', () => {
  it('takes scene labels out of the text', () => {
    expect(takeCites('The sack [c9s1]. A map [c4s1, c7s1].', story)).toEqual({
      text: 'The sack. A map.',
      cites: ['c9s1', 'c4s1', 'c7s1'],
    })
  })

  it('hides a label that is still arriving, and leaves other brackets alone', () => {
    expect(takeCites('The sack [c9', story).text).toBe('The sack')
    expect(takeCites('He said [sic] so (twice).', story)).toEqual({ text: 'He said [sic] so (twice).', cites: [] })
  })

  it('never shows a label, not even one that was copied wrong', () => {
    const said = 'A nod to the show [lore-bible-0o1hwzx-qylb4shdyq], but time isn’t straight [c9s1, lore-bible-0o1hwzx-2exwv6xcwwg] (c99s9).'
    expect(takeCites(said, story)).toEqual({ text: 'A nod to the show, but time isn’t straight.', cites: ['c9s1'] })
    expect(unlabelled(said)).toBe('A nod to the show, but time isn’t straight.')
  })

  it('knows a label whose start was left out, because the one before it has the same', () => {
    const said = 'It would kill her [lore-bbwcchm, ze91t8w].'
    const note = (id: string) => ({ ...story.entities[0], id, name: id, kind: 'lore' as const })
    const noted = { ...story, entities: [...story.entities, note('lore-bbwcchm'), note('lore-ze91t8w')] }
    expect(takeCites(said, noted)).toEqual({ text: 'It would kill her.', cites: [], refs: ['lore-bbwcchm', 'lore-ze91t8w'] })
    expect(takeCites(said, story)).toEqual({ text: 'It would kill her.', cites: [] })
    expect(unlabelled(said)).toBe('It would kill her.')
    expect(takeCites('It would kill her [lore-bbwcchm, ze9', noted).text).toBe('It would kill her')
    const own = 'Some of it (lore-based, 1990s) is [plan-related, maybe].'
    expect(takeCites(own, story).text).toBe(own)
    expect(unlabelled(own)).toBe(own)
  })

  it('never shows a source that the AI made up', () => {
    const said = 'He got the opposite [eric’s door use, golden door outcome rule, 1]. It was a prison [eric\'s door use, 1]. He fled [1] in time [2, 3] (chapter 2).'
    const clean = 'He got the opposite. It was a prison. He fled in time (chapter 2).'
    expect(takeCites(said, story)).toEqual({ text: clean, cites: [] })
    expect(unlabelled(said)).toBe(clean)
    expect(takeCites('He got the opposite [eric’s door use, golden', story).text).toBe('He got the opposite')
    for (const own of ['It says [the door opens, slowly].', 'Set in [June, 1990].', 'He said [sic].']) {
      expect(takeCites(own, story).text).toBe(own)
      expect(unlabelled(own)).toBe(own)
    }
  })

  it('takes the name of a note for its label', () => {
    const noted = { ...story, entities: [...story.entities, { ...story.entities[0], id: 'lore-door1', name: 'Golden Door', kind: 'lore' as const }] }
    expect(takeCites('It turns on the selfish [golden door].', noted)).toEqual({ text: 'It turns on the selfish.', cites: [], refs: ['lore-door1'] })
  })

  it('knows the label of someone whose name it starts with, even with numbers behind it', () => {
    const someone = (id: string, name: string) => ({ ...story.entities[0], id, name })
    const noted = { ...story, entities: [...story.entities, someone('kevin-8gm92kk', 'Kevin'), someone('josé-4tz81ab', 'José')] }
    const said = 'He died [kevin-8gm92kk, 43, 44]. He was alone [kevin-8gm92kk]. José wept [josé-4tz81ab, c9s1].'
    const clean = 'He died. He was alone. José wept.'
    expect(takeCites(said, noted)).toEqual({ text: clean, cites: ['c9s1'], refs: ['kevin-8gm92kk', 'josé-4tz81ab'] })
    expect(takeCites(said, story)).toEqual({ text: clean, cites: ['c9s1'] })
    expect(unlabelled(said)).toBe(clean)
    for (const own of ['It was long ago [mid-1990s].', 'He left [half-heartedly].']) {
      expect(takeCites(own, noted).text).toBe(own)
      expect(unlabelled(own)).toBe(own)
    }
  })

  it('never shows the titles of notes as sources', () => {
    const event = (id: string, title: string) => ({ id, title, detail: '', day: '', place: '', chapter: 1, who: [] })
    const prophecy = 'The prophecy states that the fragile ones will one day rule when humans have liv'
    const noted = {
      ...story,
      events: [event('event-qvms6sm', 'The Roth King proposes intermarriage, the Onis corrupt five Roths, massacre the '), event('event-abc12de', prophecy)],
    }
    const said =
      'They cannot reproduce [onis-n7eocaw, The Onis exist as a fixed population of three to four hundred who cannot reprodu]. ' +
      'They were banished [The Roth King proposes intermarriage, the Onis corrupt five Roths, massacre the , l-qvms6sm]. ' +
      `They fear a prophecy [The Onis' quarrel, ${prophecy}]. It is old [The prophecy states that the fragile ones].`
    const clean = 'They cannot reproduce. They were banished. They fear a prophecy. It is old.'
    expect(takeCites(said, noted)).toEqual({ text: clean, cites: [], refs: ['event-qvms6sm', 'event-abc12de'] })
    expect(unlabelled(said, noted)).toBe(clean)
    for (const own of ['It says [the door opens, slowly].', 'He said [sic].', 'She smiled [the prophecy, perhaps].']) {
      expect(takeCites(own, noted).text).toBe(own)
      expect(unlabelled(own, noted)).toBe(own)
    }
  })
})
