import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { howItWent, keysToOffer } from '@/components/settings/save-keys'
import { ais } from '@/store/aisSlice'
import { keys as account } from '@/store/keys'
import store from '@/store/store'
import type { ApiKey } from '@/utils/ais'

const plain = (id: string): ApiKey => ({ id, secret: `sk-${id}`, rests: {} })
const saved = (id: string): ApiKey => ({
  id,
  saved: { user: 'a', sealed: `v1.${id}`, last4: 'wxyz', fingerprint: id, created_at: '2026-12-01' },
  rests: {},
})

describe('offering to save browser keys', () => {
  it('leaves out saved keys and the ones kept here', () => {
    const mine = {
      gemini: { keys: [plain('one'), saved('two')] },
      openai: { keys: [plain('three'), plain('four')] },
    }
    expect(keysToOffer(mine, ['three'])).toEqual(['four', 'one'])
  })

  it('counts a save whose reply was lost', () => {
    expect(howItWent(false, ['one'], { gemini: { keys: [saved('one')] } })).toBe('done')
    expect(howItWent(true, ['one'], { gemini: { keys: [saved('one')] } })).toBe('done')
  })

  it('says so when a key had to stay, but not for one the writer kept here', () => {
    const mine = { gemini: { keys: [plain('one'), saved('two')] } }
    expect(howItWent(false, ['one', 'two'], mine)).toBe('failed')
    expect(howItWent(false, ['two'], mine)).toBe('done')
  })

  it('claims nothing once a sign-out has cleared every key', () => {
    expect(howItWent(false, ['one'], {})).toBeNull()
  })
})

describe('removing a key', () => {
  const oops = jest.fn<(text: string) => void>()
  const told = jest.fn<(text: string, undo?: () => void) => void>()
  let removeKey: typeof import('@/components/settings/ai-row').removeKey
  const remove = jest.spyOn(account, 'remove')
  const putBack = jest.spyOn(account, 'putBack')
  const key = saved('one')
  let settle: (ok: boolean) => void
  const undo = () => told.mock.calls[0][1]!()
  const rest = () => new Promise(done => setTimeout(done))

  // Loaded late, so that it sees the stand-in for the toasts.
  beforeAll(async () => {
    jest.doMock('@/components/ui/toast', () => ({ notify: told, notifyOops: oops }))
    ;({ removeKey } = await import('@/components/settings/ai-row'))
  })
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
    removeKey('gemini', key, 0, 'Key removed')
    expect(told).toHaveBeenCalledWith('Key removed', expect.any(Function))
    undo()
    expect(putBack).toHaveBeenCalledWith('gemini', key, 0)
    settle(true)
    await rest()
    expect(oops).not.toHaveBeenCalled()
  })

  it('says so when the key is back because it couldn’t be removed', async () => {
    removeKey('gemini', key, 0, 'Key removed')
    store.dispatch(ais.keyPut({ ai: 'gemini', key, index: 0 }))
    settle(false)
    await rest()
    expect(oops).toHaveBeenCalledWith('We couldn’t remove that key. Try again.')
  })

  it('says nothing about it after Undo', async () => {
    removeKey('gemini', key, 0, 'Key removed')
    undo()
    store.dispatch(ais.keyPut({ ai: 'gemini', key, index: 0 }))
    settle(false)
    await rest()
    expect(oops).not.toHaveBeenCalled()
  })

  it('says nothing about it once the writer has left', async () => {
    removeKey('gemini', key, 0, 'Key removed')
    settle(false)
    await rest()
    expect(oops).not.toHaveBeenCalled()
  })

  it('says so when Undo comes too late', async () => {
    putBack.mockResolvedValue(false)
    removeKey('gemini', key, 0, 'Key removed')
    undo()
    await rest()
    expect(oops).toHaveBeenCalledWith('We couldn’t put that key back. Add it again.')
  })
})
