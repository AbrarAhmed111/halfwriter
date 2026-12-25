import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { howItWent, keysToOffer } from '@/components/settings/save-keys'
import { ais } from '@/store/aisSlice'
import { keys as account } from '@/store/keys'
import store from '@/store/store'
import type { Ais, ApiKey } from '@/utils/ais'

const plain = (id: string): ApiKey => ({ id, secret: `sk-${id}`, rests: {} })
const saved = (id: string): ApiKey => ({
  id,
  saved: { user: 'a', sealed: `v1.${id}`, last4: 'wxyz', fingerprint: id, created_at: '2026-12-01' },
  rests: {},
})

const oops = jest.fn<(text: string) => void>()
const told = jest.fn<(text: string, undo?: () => void) => void>()
let row: typeof import('@/components/settings/ai-row')

// Loaded late, so that it sees the stand-in for the toasts.
beforeAll(async () => {
  jest.doMock('@/components/ui/toast', () => ({ notify: told, notifyOops: oops }))
  row = await import('@/components/settings/ai-row')
})

describe('offering to save browser keys', () => {
  it('leaves out saved keys and the ones kept here', () => {
    const mine = {
      gemini: { keys: [plain('one'), saved('two')] },
      openai: { keys: [plain('three'), plain('four')] },
    }
    expect(keysToOffer(mine, ['three'])).toEqual(['four', 'one'])
  })

  const went = (ids: string[], mine: Ais, { already = [] as string[], isStill = true } = {}) =>
    howItWent({ ids, already, isStill, ais: mine })

  it('goes by where the keys are, so a lost reply can’t hide a success', () => {
    expect(went(['one'], { gemini: { keys: [saved('one')] } })).toBe('done')
  })

  it('says so when a key had to stay, but not for one the writer kept here', () => {
    const mine = { gemini: { keys: [plain('one'), saved('two')] } }
    expect(went(['one', 'two'], mine)).toBe('failed')
    expect(went(['two'], mine)).toBe('done')
  })

  it('counts a key the account already had under another id', () => {
    const mine = { gemini: { keys: [saved('other')] } }
    expect(went(['one'], mine, { already: ['one'] })).toBe('done')
  })

  it('claims nothing because of other saved keys', () => {
    expect(went(['one'], { gemini: { keys: [saved('other')] } })).toBeNull()
  })

  it('says nothing once the writer has changed', () => {
    const left = { isStill: false }
    expect(went(['one'], { gemini: { keys: [saved('one')] } }, left)).toBeNull()
    expect(went(['one'], { gemini: { keys: [plain('one')] } }, left)).toBeNull()
    expect(went(['one'], {}, { ...left, already: ['one'] })).toBeNull()
  })
})

describe('a typed key', () => {
  const typed = { secret: 'sk-1', open: false }
  const sent = { secret: 'sk-1', open: true, busy: 'Adding' as const }
  const none = { secret: '', open: false }

  it.each(['failed', 'taken', 'refused'] as const)('is still there when the row was closed and it %s', result => {
    expect(row.afterToggle(true, sent)).toEqual(sent)
    const back = row.afterAdd(result, 'sk-1')
    expect(row.afterToggle(false, back)).toEqual({ secret: 'sk-1', open: true })
  })

  it('goes when the writer closes the row', () => {
    expect(row.afterToggle(true, typed)).toEqual(none)
  })

  it.each(['added', 'left'] as const)('goes when it was %s', result => {
    expect(row.afterAdd(result, 'sk-1')).toEqual(none)
  })
})

describe('removing a key', () => {
  const remove = jest.spyOn(account, 'remove')
  const putBack = jest.spyOn(account, 'putBack')
  const key = saved('one')
  let settle: (ok: boolean) => void
  const undo = () => told.mock.calls[0][1]!()
  // Nothing here may reach a real account.
  beforeAll(() => {
    jest.doMock('@/lib/keyCloud', () => ({ keyCloudFor: () => ({ list: async () => [] }) }))
  })
  const rest = () => new Promise(done => setTimeout(done))

  beforeEach(() => {
    jest.clearAllMocks()
    store.dispatch(ais.restored({ gemini: { keys: [key] } }))
    remove.mockImplementation((ai, id) => {
      store.dispatch(ais.keyRemoved({ ai, key: id }))
      return new Promise(done => (settle = done))
    })
    putBack.mockResolvedValue(true)
  })
  afterEach(() => {
    store.dispatch(ais.restored({}))
  })

  it('offers Undo before the account has answered', async () => {
    row.removeKey('gemini', key, 0, 'Key removed')
    expect(told).toHaveBeenCalledWith('Key removed', expect.any(Function))
    undo()
    expect(putBack).toHaveBeenCalledWith('gemini', key, 0)
    settle(true)
    await rest()
    expect(oops).not.toHaveBeenCalled()
  })

  it('says so when the key is back because it couldn’t be removed', async () => {
    row.removeKey('gemini', key, 0, 'Key removed')
    store.dispatch(ais.keyPut({ ai: 'gemini', key, index: 0 }))
    settle(false)
    await rest()
    expect(oops).toHaveBeenCalledWith('We couldn’t remove that key. Try again.')
  })

  it('says nothing about it after Undo', async () => {
    row.removeKey('gemini', key, 0, 'Key removed')
    undo()
    store.dispatch(ais.keyPut({ ai: 'gemini', key, index: 0 }))
    settle(false)
    await rest()
    expect(oops).not.toHaveBeenCalled()
  })

  it('says nothing about it once the writer has left', async () => {
    row.removeKey('gemini', key, 0, 'Key removed')
    settle(false)
    await rest()
    expect(oops).not.toHaveBeenCalled()
  })

  it('does nothing on Undo once the writer has left', async () => {
    const browser = plain('one')
    await account.open('a')
    store.dispatch(ais.restored({ gemini: { keys: [browser] } }))
    row.removeKey('gemini', browser, 0, 'Key removed')
    await account.open(null)
    undo()
    await rest()
    expect(putBack).not.toHaveBeenCalled()
    expect(oops).not.toHaveBeenCalled()
  })

  it('still undoes for a writer who is signed out all along', async () => {
    await account.open(null)
    row.removeKey('gemini', plain('one'), 0, 'Key removed')
    await account.open(null)
    undo()
    expect(putBack).toHaveBeenCalledWith('gemini', plain('one'), 0)
  })

  it('says so when Undo comes too late', async () => {
    putBack.mockResolvedValue(false)
    row.removeKey('gemini', key, 0, 'Key removed')
    undo()
    await rest()
    expect(oops).toHaveBeenCalledWith('We couldn’t put that key back. Add it again.')
  })
})
