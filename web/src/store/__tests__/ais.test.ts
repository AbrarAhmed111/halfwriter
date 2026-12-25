import { describe, expect, it } from '@jest/globals'
import {
  aiList,
  cantAdd,
  failureMessage,
  isConnected,
  keyState,
  MAX_KEYS,
  restLabel,
  routeFor,
  switchNote,
  type AiAccess,
  type Failure,
  type Rest,
} from '@/utils/ais'
import reducer, { ais as act, cleaned, type AisState } from '../aisSlice'

const NOW = 1_000_000
const key = (id: string, rests = {}) => ({ id, secret: `sk-${id}`, rests })
const access = (...keys: AiAccess['keys']): AiAccess => ({ keys })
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

  it('has a plain message for every reason the server gives', () => {
    const reasons = [
      'out_of_balance', 'daily_limit', 'rate_limit_or_quota', 'provider_server_error', 'unknown_error',
      'invalid_api_key', 'model_or_endpoint_not_found', 'network_or_timeout', 'refusal', 'bad_request',
      'invalid_output', 'local_off', 'bad_address',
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
