import { describe, expect, it } from '@jest/globals'
import {
  aiList,
  browserKeys,
  cantAdd,
  endOf,
  failureMessage,
  isConnected,
  keyState,
  MAX_KEYS,
  rearranged,
  restLabel,
  routeFor,
  switchNote,
  type AiAccess,
  type Failure,
  type KeyRow,
  type Rest,
} from '@/utils/ais'
import reducer, { ais as act, cleaned, type AisState } from '../aisSlice'

const NOW = 1_000_000
const key = (id: string, rests = {}) => ({ id, secret: `sk-${id}`, rests })
const access = (...keys: AiAccess['keys']): AiAccess => ({ keys })
const sealed = (id: string, user = 'a') => ({
  user,
  sealed: `v1.${id}`,
  last4: 'wxyz',
  fingerprint: `print-${id}`,
  created_at: '2026-12-01T00:00:00+00:00',
})
const kept = (id: string, user = 'a', rests = {}) => ({ id, saved: sealed(id, user), rests })
const row = (id: string, day: number, provider: KeyRow['provider'] = 'gemini'): KeyRow => {
  const { user: _, ...rest } = sealed(id)
  return { ...rest, id, provider, created_at: `2026-12-0${day}T00:00:00+00:00` }
}
const failure = (over: Partial<Failure> = {}): Failure => ({
  provider: 'gemini',
  key: 'a',
  model: 'gemini-2.5-flash-lite',
  reason: 'out_of_balance',
  state: 'empty',
  rest: 3600,
  ...over,
})
const failed = (state: AisState, over: Partial<Failure>) =>
  reducer(state, act.keyFailed({ ...failure(over), now: NOW }))

describe('what is sent to the server', () => {
  const all: AisState = {
    anthropic: access(key('c')),
    gemini: access(key('a'), key('b')),
    ollama: { keys: [], address: 'localhost:11434', model: 'llama3.2' },
  }

  it('puts the chosen AI first and the other connected ones after it', () => {
    const route = routeFor(all, 'gemini', false, NOW)
    expect(route.map(a => a.provider)).toEqual(['gemini', 'anthropic', 'ollama'])
    expect(route[0]).toEqual({
      provider: 'gemini',
      model: 'gemini-2.5-flash-lite',
      backup: 'gemini-3.5-flash-lite',
      address: '',
      keys: [
        { id: 'a', secret: 'sk-a', resting: {} },
        { id: 'b', secret: 'sk-b', resting: {} },
      ],
    })
  })

  it('lets the others take over in the order the writer chose', () => {
    const route = routeFor(all, 'gemini', false, NOW, ['ollama', 'gemini', 'gone', 'anthropic'])
    expect(route.map(a => a.provider)).toEqual(['gemini', 'ollama', 'anthropic'])
    // One connected later comes last.
    expect(routeFor(all, 'gemini', false, NOW, ['ollama']).map(a => a.provider)).toEqual([
      'gemini',
      'ollama',
      'anthropic',
    ])
  })

  it('gives the top AI’s jobs to the new one there, and leaves the other jobs alone', () => {
    const models = { writing: 'gemini', analysis: 'anthropic', continuity: 'openai', embedding: 'gemini' }
    const prefs = { models, order: [], localOnly: false }
    expect(rearranged(all, prefs, ['ollama', 'gemini', 'anthropic'])).toEqual({
      order: ['ollama', 'gemini', 'anthropic'],
      models: { writing: 'ollama', analysis: 'anthropic', continuity: 'ollama', embedding: 'gemini' },
    })
  })

  it('keeps the place of AIs that are off while only local ones may be used', () => {
    const mine = { ...all, lmstudio: { keys: [], address: 'localhost:1234', model: 'm' } }
    const models = { writing: 'gemini', analysis: 'gemini', continuity: 'gemini', embedding: 'gemini' }
    const prefs = { models, order: ['gemini', 'ollama', 'anthropic', 'lmstudio'], localOnly: true }
    expect(rearranged(mine, prefs, ['lmstudio', 'ollama'])).toEqual({
      order: ['gemini', 'lmstudio', 'anthropic', 'ollama'],
      models,
    })
  })

  it('never leaves this computer when the writer said so', () => {
    expect(routeFor(all, 'gemini', true, NOW).map(a => a.provider)).toEqual(['ollama'])
  })

  it('says how long a key still has to rest, and forgets rests that are over', () => {
    const state = {
      gemini: access(
        key('a', { '*': { state: 'empty', until: NOW + 90_000 } }),
        key('b', { x: { state: 'resting', until: NOW - 1 } }),
      ),
    }
    expect(routeFor(state, 'gemini', false, NOW)[0].keys.map(k => k.resting)).toEqual([
      { '*': 90 },
      {},
    ])
  })

  it('leaves out wrong keys, and an AI that has no others', () => {
    const wrong = key('a', { '*': { state: 'wrong', until: null } })
    expect(routeFor({ gemini: access(wrong, key('b')) }, 'gemini', false, NOW)[0].keys).toHaveLength(1)
    expect(routeFor({ gemini: access(wrong) }, 'gemini', false, NOW)).toEqual([])
  })

  it('sends a saved key sealed, and a browser key as it is', () => {
    const state = { gemini: access(key('a'), kept('s')) }
    expect(routeFor(state, 'gemini', false, NOW)[0].keys).toStrictEqual([
      { id: 'a', secret: 'sk-a', resting: {} },
      { id: 's', sealed: 'v1.s', resting: {} },
    ])
  })

  it('sends no more keys for one AI than the server takes', () => {
    const many = Array.from({ length: MAX_KEYS + 1 }, (_, i) => key(`${i}`))
    const sent = (keys: AiAccess['keys']) =>
      routeFor({ gemini: access(...keys) }, 'gemini', false, NOW)[0].keys.map(k => k.id)
    expect(sent(many)).toEqual(many.slice(0, MAX_KEYS).map(k => k.id))
    const wrong = key('0', { '*': { state: 'wrong', until: null } })
    expect(sent([wrong, ...many.slice(1)])).toEqual(many.slice(1).map(k => k.id))
  })

  it('does not count a local AI without a model as connected', () => {
    expect(isConnected('lmstudio', { keys: [], address: 'localhost:1234' })).toBe(false)
    expect(isConnected('ollama', { keys: [], address: 'localhost:11434' })).toBe(true)
  })
})

describe('keys over time', () => {
  const start: AisState = { gemini: access(key('a'), key('b')) }

  it('rests an empty key on every model and a busy one on its model only', () => {
    let state = failed(start, {})
    expect(state.gemini!.keys[0].rests).toEqual({ '*': { state: 'empty', until: NOW + 3_600_000 } })
    state = failed(start, { state: 'resting', rest: 60, reason: 'rate_limit_or_quota' })
    expect(state.gemini!.keys[0].rests).toEqual({
      'gemini-2.5-flash-lite': { state: 'resting', until: NOW + 60_000 },
    })
  })

  it('rests every key of an AI that can’t be reached, without shortening a longer rest', () => {
    const outage = { state: 'resting', rest: 60, reason: 'network_or_timeout', outage: true } as const
    const wrong = key('d', { '*': { state: 'wrong', until: null } })
    const state = failed(
      { gemini: access(key('a'), key('b'), key('c', { '*': { state: 'empty', until: NOW + 90_000 } }), wrong) },
      outage,
    )
    const minute = { '*': { state: 'resting', until: NOW + 60_000 } }
    expect(state.gemini!.keys.map(k => k.rests)).toEqual([
      minute,
      minute,
      { '*': { state: 'empty', until: NOW + 90_000 } },
      wrong.rests,
    ])
  })

  it('says until when a key rests', () => {
    const now = new Date(2026, 11, 25, 13, 0).getTime()
    const label = (state: Rest['state'], until: number | null, more = {}) =>
      restLabel(key('a', { x: { state, until }, ...more }), now, 'en-US')?.replace(/\s/g, ' ') ?? null
    expect(label('resting', now + 60_000)).toBe('Resting for a minute')
    expect(label('resting', now + 7 * 60_000)).toBe('Resting until 1:07 PM')
    expect(label('daily', now + 3_600_000)).toBe('Daily limit, next try at 2:00 PM')
    expect(label('daily', now + 19 * 3_600_000)).toBe('Daily limit, next try tomorrow at 8:00 AM')
    // Resting on both models: back as soon as the first one is
    expect(label('resting', now + 9 * 60_000, { y: { state: 'resting', until: now + 5 * 60_000 } })).toBe(
      'Resting until 1:05 PM',
    )
    expect(label('empty', now + 3_600_000)).toBeNull()
    expect(label('wrong', null)).toBeNull()
    expect(label('resting', now - 1)).toBeNull()
  })

  it('shows what is wrong until the rest is over', () => {
    const [a] = failed(start, {}).gemini!.keys
    expect(keyState(a, NOW)).toBe('empty')
    expect(keyState(a, NOW + 3_600_001)).toBe('new')
    const [wrong] = failed(start, { state: 'wrong', rest: null }).gemini!.keys
    expect(keyState(wrong, NOW + 1e12)).toBe('wrong')
  })

  it('leaves the key alone when the request was at fault', () => {
    expect(failed(start, { state: null, rest: 0, reason: 'refusal' })).toBe(start)
  })

  it('clears a rest when the key answers, or when asked to try again', () => {
    const tired = failed(start, {})
    const used = { provider: 'gemini' as const, key: 'a', model: 'gemini-2.5-flash-lite' }
    const worked = reducer(tired, act.keyWorked(used)).gemini!.keys[0]
    expect(keyState(worked, NOW)).toBe('ok')
    const retried = reducer(tired, act.keyRetried({ ai: 'gemini', key: 'a' })).gemini!.keys[0]
    expect(retried.rests).toEqual({})
  })

  it('ignores news about a key that was removed meanwhile', () => {
    const gone = reducer(start, act.keyRemoved({ ai: 'gemini', key: 'a' }))
    expect(failed(gone, {})).toEqual(gone)
  })

  it('puts a removed key back where it was', () => {
    const gone = reducer(start, act.keyRemoved({ ai: 'gemini', key: 'a' }))
    const back = reducer(gone, act.keyPut({ ai: 'gemini', key: start.gemini!.keys[0], index: 0 }))
    expect(back).toEqual(start)
  })

  it('does not put a key back beside its own copy', () => {
    const put = act.keyPut({ ai: 'gemini', key: { ...key('z'), secret: 'sk-a' }, index: 0 })
    expect(reducer(start, put)).toEqual(start)
  })

  it('forgets trouble with a model that is no longer used', () => {
    const missing = failed(start, { state: 'missing', rest: 3600, reason: 'model_or_endpoint_not_found' })
    const set = (model: string) =>
      reducer(missing, act.modelsSet({ ai: 'gemini', model, backup: '' })).gemini!
    expect(keyState(set('gemini-9').keys[0], NOW)).toBe('new')
    expect(keyState(set('gemini-2.5-flash-lite').keys[0], NOW)).toBe('missing')
    expect(set('').model).toBeUndefined()
    expect(set('gemini-9')).toMatchObject({ model: 'gemini-9', backup: '' })
  })

  it('refuses a key twice, an empty one, and more than the limit', () => {
    expect(cantAdd(start.gemini, ' sk-a ')).toMatch(/already/)
    expect(cantAdd(start.gemini, '  ')).toBeTruthy()
    expect(cantAdd(start.gemini, 'sk-new')).toBeNull()
    const full = access(...Array.from({ length: MAX_KEYS }, (_, i) => key(`${i}`)))
    expect(cantAdd(full, 'sk-new')).toMatch(/20/)
  })

  it('survives storage written by hand or by another version', () => {
    expect(cleaned(null)).toEqual({})
    expect(cleaned({ skynet: access(key('a')), gemini: { keys: [{ id: 1 }, key('b')] }, groq: 7 })).toEqual({
      gemini: access(key('b')),
    })
  })
})

describe('keys saved to an account', () => {
  const used = { '*': { state: 'empty' as const, until: NOW + 1000 } }
  const mixed: AisState = {
    gemini: { keys: [kept('s1'), key('b'), kept('s2', 'b')], model: 'gemini-9' },
    groq: { keys: [kept('s3')], backup: '' },
  }

  it('drops the saved keys of anyone else', () => {
    expect(reducer(mixed, act.savedKept('b'))).toEqual({
      gemini: { keys: [key('b'), kept('s2', 'b')], model: 'gemini-9' },
      groq: { keys: [], backup: '' },
    })
    expect(reducer(mixed, act.savedKept(null)).gemini!.keys).toEqual([key('b')])
  })

  it('changes nothing when there is nobody else’s to drop', () => {
    const mine: AisState = { gemini: { keys: [key('b'), kept('s1')] }, groq: { keys: [] } }
    expect(reducer(mine, act.savedKept('a'))).toBe(mine)
    const browser: AisState = { gemini: { keys: [key('b')] } }
    expect(reducer(browser, act.savedKept(null))).toBe(browser)
  })

  it('makes the saved keys exactly what the account has, oldest first', () => {
    const before: AisState = {
      gemini: { keys: [{ ...kept('s2', 'a', used), worked: true }, key('b'), kept('gone')] },
      groq: { keys: [kept('s3')], model: 'x' },
    }
    const after = reducer(
      before,
      act.savedLoaded({
        user: 'a',
        rows: [
          row('s4', 3),
          row('s2', 2),
          row('s1', 1),
          row('m', 1, 'mistral'),
          row('?', 1, 'skynet' as KeyRow['provider']),
        ],
      }),
    )
    expect(after.gemini!.keys.map(k => k.id)).toEqual(['b', 's1', 's2', 's4'])
    expect(after.gemini!.keys[2]).toEqual({
      id: 's2',
      saved: { ...sealed('s2'), created_at: '2026-12-02T00:00:00+00:00' },
      worked: true,
      rests: used,
    })
    expect(after.groq).toEqual({ keys: [], model: 'x' })
    expect(after.mistral!.keys.map(k => k.id)).toEqual(['m'])
    expect(Object.keys(after).sort()).toEqual(['gemini', 'groq', 'mistral'])
  })

  it('does not keep a plain copy of a key the account lists', () => {
    const before = { gemini: access({ ...key('s1', used), worked: true }) }
    const after = reducer(before, act.savedLoaded({ user: 'a', rows: [row('s1', 1)] }))
    expect(after.gemini!.keys).toHaveLength(1)
    expect(after.gemini!.keys[0]).toMatchObject({ saved: { sealed: 'v1.s1' }, worked: true, rests: used })
    expect(after.gemini!.keys[0]).not.toHaveProperty('secret')
  })

  it('turns a browser key into a saved one where it is', () => {
    const before = { gemini: access({ ...key('a', used), worked: true }, key('b')) }
    const after = reducer(before, act.keySaved({ ai: 'gemini', id: 'a', saved: sealed('a') }))
    expect(after.gemini!.keys).toStrictEqual([{ ...kept('a', 'a', used), worked: true }, key('b')])
  })

  it('adds a saved key that is new here, and replaces one that is not', () => {
    const added = reducer({}, act.keySaved({ ai: 'gemini', id: 's', saved: sealed('s') }))
    expect(added.gemini!.keys).toStrictEqual([kept('s')])
    const again = reducer(added, act.keySaved({ ai: 'gemini', id: 's', saved: sealed('new') }))
    expect(again.gemini!.keys).toStrictEqual([{ id: 's', saved: sealed('new'), rests: {} }])
  })

  it('tells two saved keys apart when one is put back', () => {
    const start = { gemini: access(kept('s1'), kept('s2')) }
    const gone = reducer(start, act.keyRemoved({ ai: 'gemini', key: 's1' }))
    const put = act.keyPut({ ai: 'gemini', key: kept('s1'), index: 0 })
    expect(reducer(gone, put)).toEqual(start)
    expect(reducer(start, put)).toEqual(start)
  })

  it('shows the end of either kind, and finds the browser ones', () => {
    expect(endOf(key('abcd'))).toBe('abcd')
    expect(endOf(kept('s'))).toBe('wxyz')
    expect(browserKeys({ gemini: access(kept('s'), key('a')), anthropic: access(key('c')) })).toEqual([
      { ai: 'anthropic', key: key('c') },
      { ai: 'gemini', key: key('a') },
    ])
  })

  it('loads saved keys from storage, and drops damaged ones', () => {
    const { sealed: _, ...partial } = sealed('p')
    const keys = [
      kept('s'),
      { ...key('worked'), worked: true },
      { id: 'neither', rests: {} },
      { ...kept('both'), secret: 'sk' },
      { id: 'partial', saved: partial },
      { id: 'number', saved: { ...sealed('n'), last4: 1 } },
      { id: 'null', saved: null },
    ]
    expect(cleaned({ gemini: { keys } })).toEqual({
      gemini: access(kept('s'), { ...key('worked'), worked: true }),
    })
  })
})

describe('what the writer is told', () => {
  const ais: AisState = { gemini: access(key('a'), key('b')), anthropic: access(key('c')) }
  const used = { provider: 'gemini' as const, key: 'b', model: 'gemini-2.5-flash-lite' }

  it('names what switched', () => {
    expect(switchNote([], used, ais)).toBeNull()
    expect(switchNote([failure()], used, ais)).toBe('Gemini key 1 is out of balance. Using key 2.')
    expect(switchNote([failure()], { ...used, model: 'gemini-3.5-flash-lite' }, ais)).toBe(
      'Gemini is out of balance. Using gemini-3.5-flash-lite.',
    )
    expect(
      switchNote([failure()], { provider: 'anthropic', key: 'c', model: 'claude-opus-5-6' }, ais),
    ).toBe('Gemini is out of balance. Using Claude.')
  })

  it('says what to do when nothing could answer', () => {
    expect(failureMessage([failure(), failure({ key: 'b', state: 'daily', reason: 'daily_limit' })])).toBe(
      'All your keys have run out. Add another one in Settings.',
    )
    expect(failureMessage([failure({ provider: 'ollama', key: '', reason: 'network_or_timeout' })])).toBe(
      'Ollama isn’t answering. Check that it’s open on your computer.',
    )
    expect(failureMessage([failure({ reason: 'model_or_endpoint_not_found', model: 'gpt-9' })])).toMatch(/gpt-9/)
    expect(failureMessage([failure(), failure({ reason: 'invalid_api_key' })])).toMatch(/None of your AIs/)
    expect(failureMessage([])).toMatch(/Settings/)
  })

  it('says to add a key again when it can’t be opened', () => {
    const unreadable = { reason: 'unreadable_key', state: 'wrong' as const, rest: null }
    expect(failureMessage([failure(unreadable), failure({ ...unreadable, provider: 'anthropic' })])).toBe(
      'Your saved key can’t be opened. Remove it in Settings and add it again.',
    )
    expect(switchNote([failure(unreadable)], used, ais)).toBe(
      'Gemini key 1 has to be added again. Using key 2.',
    )
  })

  it('has a plain message for every reason the server gives', () => {
    const reasons = [
      'out_of_balance', 'daily_limit', 'rate_limit_or_quota', 'provider_server_error', 'unknown_error',
      'invalid_api_key', 'model_or_endpoint_not_found', 'network_or_timeout', 'refusal', 'bad_request',
      'invalid_output', 'local_off', 'bad_address', 'unreadable_key',
    ]
    reasons.forEach(reason => {
      expect(failureMessage([failure({ reason })])).not.toMatch(/undefined|None of your/)
      expect(switchNote([failure({ reason })], used, ais)).not.toMatch(/undefined/)
    })
  })
})

it('lists every AI with a model ready to use, except LM Studio, which only its owner can name', () => {
  expect(aiList).toHaveLength(10)
  expect(aiList.filter(a => !a.model).map(a => a.id)).toEqual(['lmstudio'])
})
