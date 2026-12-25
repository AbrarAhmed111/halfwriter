import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { configureStore } from '@reduxjs/toolkit'
import type { ApiKey, KeyRow, SavedKey } from '@/utils/ais'
import aisReducer, { ais as act, type AisState } from '../aisSlice'
import { createKeys, KeyRefused, type KeyCloud } from '../keys'
import type created from '../store'

type Call = 'list' | 'add' | 'remove' | 'seal'

/** Lets everything that isn’t held open run to its end. */
const settle = async () => {
  for (let i = 0; i < 50; i++) await null
}

/** One writer’s account, with the same two unique rules as the table. */
function account() {
  const rows: KeyRow[] = []
  const calls: string[] = []
  const down = new Set<string>()
  const refused = new Set<string>()
  const gates = new Map<Call, Promise<void>>()
  const net = { loseReply: false }
  const reach = async (call: Call, id = '') => {
    calls.push(id ? `${call} ${id}` : call)
    const gate = gates.get(call)
    gates.delete(call)
    await gate
    if (down.has(call) || down.has(`${call} ${id}`)) throw new Error('offline')
  }
  const cloud: KeyCloud = {
    async list() {
      // The answer is settled when the request gets there, not when the reply arrives.
      const answer = rows.map(r => ({ ...r }))
      await reach('list')
      return answer
    },
    async add(row) {
      await reach('add', row.id)
      if (rows.some(r => r.id === row.id || (r.provider === row.provider && r.fingerprint === row.fingerprint)))
        return false
      rows.push({ ...row })
      if (net.loseReply) {
        net.loseReply = false
        throw new Error('reply lost')
      }
      return true
    },
    async remove(id) {
      await reach('remove', id)
      const at = rows.findIndex(r => r.id === id)
      if (at >= 0) rows.splice(at, 1)
    },
    async seal(id, _provider, secret) {
      await reach('seal', id)
      if (refused.has(id)) throw new KeyRefused()
      return { sealed: `v1.${id}`, fingerprint: `print of ${secret.length} ${secret.slice(-1)}` }
    },
  }
  return {
    rows,
    calls,
    down,
    refused,
    net,
    cloud,
    /** Holds the next call of this kind until the returned function is called. */
    hold(call: Call) {
      let release!: () => void
      gates.set(call, new Promise<void>(done => (release = done)))
      return release
    },
  }
}

const saved = (id: string, user = 'a', day = 1): SavedKey => ({
  user,
  sealed: `v1.${id}`,
  last4: 'wxyz',
  fingerprint: `print-${id}`,
  created_at: `2026-12-0${day}T00:00:00+00:00`,
})
const kept = (id: string, user = 'a', day = 1): ApiKey => ({ id, saved: saved(id, user, day), rests: {} })
const plain = (id: string, secret = `sk-${id}`): ApiKey => ({ id, secret, rests: {} })
const row = (id: string, day = 1): KeyRow => {
  const { user: _, ...rest } = saved(id, 'a', day)
  return { ...rest, id, provider: 'gemini' }
}

function setup(...start: ApiKey[]) {
  const store = configureStore({ reducer: { ais: aisReducer } })
  if (start.length) store.dispatch(act.restored({ gemini: { keys: start } }))
  const home = { a: account(), b: account() }
  const door: { stuck?: Promise<never> } = {}
  const keys = createKeys({
    cloudFor: user => door.stuck ?? Promise.resolve(home[user as 'a' | 'b'].cloud),
    store: store as unknown as typeof created,
  })
  const state = () => store.getState().ais as AisState
  return {
    ...home,
    door,
    keys,
    store,
    state,
    here: () => state().gemini?.keys ?? [],
    ids: () => (state().gemini?.keys ?? []).map(k => k.id),
  }
}

describe('adding a key', () => {
  it('keeps it in this browser when signed out', async () => {
    const { a, b, keys, here } = setup()
    await keys.open(null)
    expect(await keys.add('gemini', ' sk-secret ')).toBe('added')
    expect(here()).toMatchObject([{ secret: 'sk-secret' }])
    expect([...a.calls, ...b.calls]).toEqual([])
  })

  it('saves it to the account when signed in, and keeps no plain copy', async () => {
    const { a, keys, here, state } = setup()
    await keys.open('a')
    expect(await keys.add('gemini', ' sk-secret-1234\n')).toBe('added')
    expect(here()).toEqual([
      { id: a.rows[0].id, rests: {}, saved: expect.objectContaining({ user: 'a', last4: '1234' }) },
    ])
    expect(a.rows).toHaveLength(1)
    expect(JSON.stringify([state(), a.rows])).not.toContain('sk-secret')
    expect(JSON.stringify(state())).not.toContain('"secret"')
  })

  it('never shows a short key whole', async () => {
    const { a, keys } = setup()
    await keys.open('a')
    await keys.add('gemini', ' 1234567 ')
    await keys.add('gemini', '12345678')
    expect(a.rows.map(r => r.last4)).toEqual(['', '5678'])
  })

  it.each(['seal', 'add'] as const)('changes nothing when %s fails', async call => {
    const { a, keys, state } = setup(plain('mine'))
    await keys.open('a')
    const before = state()
    a.down.add(call)
    expect(await keys.add('gemini', 'sk-secret')).toBe('failed')
    expect(state()).toEqual(before)
  })

  it('says so when the key itself was refused, as trying again can’t help', async () => {
    const { a, keys, state } = setup(plain('mine'))
    await keys.open('a')
    const before = state()
    jest.spyOn(a.cloud, 'seal').mockRejectedValueOnce(new KeyRefused())
    expect(await keys.add('gemini', 'sk-“secret”')).toBe('refused')
    expect(state()).toEqual(before)
  })

  it('finds a save whose reply was lost when tried again', async () => {
    const { a, keys, ids } = setup()
    await keys.open('a')
    a.net.loseReply = true
    expect(await keys.add('gemini', 'sk-secret')).toBe('failed')
    expect(ids()).toEqual([])
    expect(await keys.add('gemini', 'sk-secret')).toBe('taken')
    expect(ids()).toEqual([a.rows[0].id])
    expect(a.rows).toHaveLength(1)
  })

  it('changes nothing for the next writer when it finishes late', async () => {
    const { a, keys, state } = setup()
    await keys.open('a')
    const release = a.hold('add')
    const adding = keys.add('gemini', 'sk-secret')
    await settle()
    await keys.open('b')
    const before = state()
    release()
    expect(await adding).toBe('left')
    expect(state()).toEqual(before)
  })

  it('is not sent on once the writer has changed', async () => {
    const { a, b, keys, ids } = setup()
    await keys.open('a')
    const release = a.hold('seal')
    const adding = keys.add('gemini', 'sk-secret')
    await settle()
    await keys.open('b')
    release()
    expect(await adding).toBe('left')
    expect([...a.rows, ...b.rows]).toEqual([])
    expect(ids()).toEqual([])
  })
})

describe('whether the writer is still here', () => {
  it('holds while they are only announced again', async () => {
    const { keys } = setup()
    await keys.open('a')
    const isStill = keys.stay()
    await keys.open('a')
    expect(isStill()).toBe(true)
  })

  it.each(['b', null])('ends for good when they leave', async next => {
    const { keys } = setup()
    await keys.open('a')
    const isStill = keys.stay()
    await keys.open(next)
    expect(isStill()).toBe(false)
    await keys.open('a')
    expect(isStill()).toBe(false)
    expect(keys.stay()()).toBe(true)
  })

  it('counts from the first writer when asked before anyone is known', async () => {
    const { keys } = setup()
    const isStill = keys.stay()
    expect(isStill()).toBe(true)
    await keys.open('a')
    expect(isStill()).toBe(true)
    await keys.open('b')
    expect(isStill()).toBe(false)
  })
})

describe('when the account’s code never loads', () => {
  it('gives up, and later changes and lists still run', async () => {
    jest.useFakeTimers()
    try {
      const { a, door, keys, ids } = setup()
      a.rows.push(row('phone'))
      door.stuck = new Promise<never>(() => {})
      const opening = keys.open('a')
      const adding = keys.add('gemini', 'sk-secret')
      await jest.advanceTimersByTimeAsync(20_000)
      expect(await adding).toBe('failed')
      await jest.advanceTimersByTimeAsync(20_000)
      await opening
      door.stuck = undefined
      expect(await keys.add('gemini', 'sk-secret')).toBe('added')
      await keys.refresh()
      expect(ids()).toEqual(['phone', a.rows[1].id])
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('before it is known who is signed in', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('waits to add', async () => {
    const { a, keys, here } = setup()
    const adding = keys.add('gemini', 'sk-secret')
    await settle()
    expect(here()).toEqual([])
    await keys.open('a')
    expect(await adding).toBe('added')
    expect(a.rows).toHaveLength(1)
    expect(here()[0].secret).toBeUndefined()
    expect(jest.getTimerCount()).toBe(0)
  })

  it('gives up after 8 seconds and keeps nothing', async () => {
    const { keys, state } = setup()
    const done = jest.fn()
    void keys.add('gemini', 'sk-secret').then(done)
    await jest.advanceTimersByTimeAsync(7_999)
    expect(done).not.toHaveBeenCalled()
    await jest.advanceTimersByTimeAsync(1)
    expect(done).toHaveBeenCalledWith('failed')
    expect(state()).toEqual({})
    await keys.open(null)
    expect(state()).toEqual({})
  })

  it('removes a browser key at once, and brings back a saved one it can’t remove', async () => {
    const { keys, ids } = setup(plain('p'), kept('s'))
    expect(await keys.remove('gemini', 'p')).toBe(true)
    const removing = keys.remove('gemini', 's')
    expect(ids()).toEqual([])
    await jest.advanceTimersByTimeAsync(8_000)
    expect(await removing).toBe(false)
    expect(ids()).toEqual(['s'])
  })

  it('shows a saved key again when its removal and the undo both give up', async () => {
    const { keys, ids } = setup(kept('s'))
    const removing = keys.remove('gemini', 's')
    const undoing = keys.putBack('gemini', kept('s'), 0)
    await jest.advanceTimersByTimeAsync(8_000)
    expect(await Promise.all([removing, undoing])).toEqual([false, true])
    expect(ids()).toEqual(['s'])
  })
})

describe('removing a key', () => {
  const three = async () => {
    const all = setup(kept('one', 'a', 1), kept('two', 'a', 2), kept('three', 'a', 3))
    all.a.rows.push(row('one', 1), row('two', 2), row('three', 3))
    await all.keys.open('a')
    return all
  }

  it('shows at once', async () => {
    const { a, keys, ids } = await three()
    const release = a.hold('remove')
    const removing = keys.remove('gemini', 'two')
    expect(ids()).toEqual(['one', 'three'])
    release()
    expect(await removing).toBe(true)
    expect(a.rows.map(r => r.id)).toEqual(['one', 'three'])
  })

  it('puts it back in its place when the account can’t be reached', async () => {
    const { a, keys, ids } = await three()
    a.down.add('remove')
    expect(await keys.remove('gemini', 'two')).toBe(false)
    expect(ids()).toEqual(['one', 'two', 'three'])
  })

  it('puts nothing back once someone else is signed in', async () => {
    const { a, keys, ids } = await three()
    const release = a.hold('remove')
    a.down.add('remove')
    const removing = keys.remove('gemini', 'two')
    await settle()
    await keys.open('b')
    release()
    expect(await removing).toBe(false)
    expect(ids()).toEqual([])
  })

  it('can be undone while it is still going', async () => {
    const { a, keys, here, ids } = await three()
    const key = here()[1]
    const release = a.hold('remove')
    const removing = keys.remove('gemini', 'two')
    await settle()
    const undoing = keys.putBack('gemini', key, 1)
    await settle()
    expect(ids()).toEqual(['one', 'two', 'three'])
    expect(a.calls).not.toContain('add two')
    release()
    expect(await Promise.all([removing, undoing])).toEqual([true, true])
    expect(a.calls.slice(-2)).toEqual(['remove two', 'add two'])
    expect(a.rows.find(r => r.id === 'two')).toEqual(row('two', 2))
    expect(ids()).toEqual(['one', 'two', 'three'])
  })

  it('stays removed when an undo in between came to nothing', async () => {
    const { a, keys, here, ids } = await three()
    const key = here()[1]
    const release = a.hold('remove')
    a.down.add('add')
    const first = keys.remove('gemini', 'two')
    await settle()
    const undo = keys.putBack('gemini', key, 1)
    await settle()
    const again = keys.remove('gemini', 'two')
    release()
    await Promise.all([first, undo, again])
    expect(ids()).toEqual(['one', 'three'])
    expect(a.rows.map(r => r.id)).toEqual(['one', 'three'])
  })

  it('leaves the key showing when both the removal and its undo fail', async () => {
    const { a, keys, here, ids } = await three()
    const key = here()[1]
    a.down.add('remove').add('add').add('list')
    const removing = keys.remove('gemini', 'two')
    const undoing = keys.putBack('gemini', key, 1)
    // The key is still in the account, so there is nothing for the writer to add again.
    expect(await Promise.all([removing, undoing])).toEqual([false, true])
    await settle()
    expect(ids()).toEqual(['one', 'two', 'three'])
    expect(a.rows).toHaveLength(3)
  })

  it('stays removed when an earlier try fails after a later one was asked for', async () => {
    const { a, keys, here, ids } = await three()
    const key = here()[1]
    const release = a.hold('remove')
    a.down.add('remove')
    const first = keys.remove('gemini', 'two')
    await settle()
    const undo = keys.putBack('gemini', key, 1)
    await settle()
    const again = keys.remove('gemini', 'two')
    release()
    expect(await first).toBe(false)
    expect(ids()).toEqual(['one', 'three'])
    a.down.delete('remove')
    await Promise.all([undo, again])
    expect(ids()).toEqual(['one', 'three'])
    expect(a.rows.map(r => r.id)).toEqual(['one', 'three'])
  })
})

describe('putting a key back', () => {
  it('takes it away again when the account can’t be reached', async () => {
    const { a, keys, ids } = setup()
    await keys.open('a')
    a.down.add('add')
    expect(await keys.putBack('gemini', kept('s'), 0)).toBe(false)
    expect(ids()).toEqual([])
  })

  it('refuses another writer’s key', async () => {
    const { b, keys, state } = setup()
    await keys.open('b')
    const before = state()
    expect(await keys.putBack('gemini', kept('s', 'a'), 0)).toBe(false)
    expect(state()).toEqual(before)
    expect(b.calls).toEqual(['list'])
  })

  it('stays in this browser for a browser key', async () => {
    const { a, keys, here } = setup()
    await keys.open('a')
    a.down.add('add')
    expect(await keys.putBack('gemini', plain('p'), 0)).toBe(true)
    expect(here()).toEqual([plain('p')])
  })

  it('settles on the account’s copy when the same key was added again meanwhile', async () => {
    const { a, keys, ids } = setup()
    a.rows.push({ ...row('new'), fingerprint: 'print-s' })
    await keys.open('a')
    expect(await keys.putBack('gemini', kept('s'), 0)).toBe(true)
    expect(ids()).toEqual(['new'])
  })
})

describe('loading the list', () => {
  it('ignores one asked for before a key was removed', async () => {
    const { a, keys, ids } = setup(kept('one'), kept('two', 'a', 2))
    a.rows.push(row('one'), row('two', 2))
    const release = a.hold('list')
    const opening = keys.open('a')
    await settle()
    expect(await keys.remove('gemini', 'one')).toBe(true)
    // Only the old list ever arrives.
    a.cloud.list = async () => {
      throw new Error('offline')
    }
    release()
    await opening
    expect(ids()).toEqual(['two'])
  })

  it('asks again after ignoring one, so other devices’ keys still show', async () => {
    const { a, keys, ids } = setup()
    a.rows.push(row('phone'))
    const release = a.hold('list')
    const opening = keys.open('a')
    await settle()
    expect(await keys.add('gemini', 'sk-secret')).toBe('added')
    release()
    await opening
    expect(ids()).toEqual(['phone', a.rows[1].id])
    expect(a.calls.filter(c => c === 'list')).toHaveLength(2)
  })

  it('waits for a removal that is still going', async () => {
    const { a, keys, ids } = setup(kept('one'))
    a.rows.push(row('one'))
    await keys.open('a')
    const release = a.hold('remove')
    const removing = keys.remove('gemini', 'one')
    await settle()
    const refreshing = keys.refresh()
    await settle()
    expect(ids()).toEqual([])
    release()
    await Promise.all([removing, refreshing])
    expect(ids()).toEqual([])
  })

  it('drops the last writer’s keys even when the account can’t be reached', async () => {
    const { b, keys, ids } = setup(plain('p'), kept('s'))
    b.down.add('list')
    const opening = keys.open('b')
    expect(ids()).toEqual(['p'])
    await opening
    expect(ids()).toEqual(['p'])
  })

  it('leaves the writer’s own keys when the account can’t be reached', async () => {
    const { a, keys, ids } = setup(plain('p'), kept('s'))
    a.down.add('list')
    await keys.open('a')
    expect(ids()).toEqual(['p', 's'])
  })

  it('drops saved keys when nobody is signed in', async () => {
    const { keys, ids } = setup(plain('p'), kept('s'))
    await keys.open(null)
    expect(ids()).toEqual(['p'])
  })

  it('ignores one that arrives for the last writer', async () => {
    const { a, keys, ids } = setup()
    a.rows.push(row('one'))
    const release = a.hold('list')
    const opening = keys.open('a')
    await settle()
    await keys.open('b')
    release()
    await opening
    expect(ids()).toEqual([])
  })

  it('is not held up by the last writer’s changes', async () => {
    const { a, b, keys, ids } = setup()
    b.rows.push(row('theirs'))
    await keys.open('a')
    const release = a.hold('seal')
    const adding = keys.add('gemini', 'sk-secret')
    await settle()
    await keys.open('b')
    expect(ids()).toEqual(['theirs'])
    release()
    await adding
  })

  it.each([true, false])('catches up with a change from before the writer left and came back', async early => {
    const { a, keys, ids } = setup()
    await keys.open('a')
    const release = a.hold('add')
    const adding = keys.add('gemini', 'sk-secret')
    await settle()
    await keys.open(null)
    // The new list is either already here or still on its way when the change lands.
    const arrive = early ? undefined : a.hold('list')
    const opening = keys.open('a')
    await settle()
    expect(ids()).toEqual([])
    release()
    expect(await adding).toBe('left')
    await settle()
    arrive?.()
    await opening
    await settle()
    expect(a.rows).toHaveLength(1)
    expect(ids()).toEqual([a.rows[0].id])
  })

  it('lets a change finish when the same writer is announced again', async () => {
    const { a, keys, ids } = setup()
    await keys.open('a')
    const release = a.hold('seal')
    const adding = keys.add('gemini', 'sk-secret')
    await settle()
    const again = keys.open('a')
    release()
    expect(await adding).toBe('added')
    await again
    expect(ids()).toEqual([a.rows[0].id])
  })
})

describe('moving browser keys to the account', () => {
  it('swaps each plain copy for a saved one as it goes', async () => {
    const { a, keys, here, ids } = setup(plain('one'), plain('three', 'sk-other'))
    await keys.open('a')
    expect((await keys.saveBrowserKeys()).ok).toBe(true)
    expect(ids()).toEqual(['one', 'three'])
    expect(a.rows.map(r => r.id)).toEqual(['one', 'three'])
    expect(here().every(k => k.saved?.user === 'a' && !('secret' in k))).toBe(true)
  })

  it('moves only the keys it is asked to', async () => {
    const { a, keys, here } = setup(plain('one'), plain('three', 'sk-other'))
    await keys.open('a')
    expect((await keys.saveBrowserKeys(['three'])).ok).toBe(true)
    expect(here()[0]).toEqual(plain('one'))
    expect(a.calls.filter(c => c.startsWith('seal'))).toEqual(['seal three'])
  })

  it('drops one plain copy while the next is still being saved', async () => {
    const { a, keys, here } = setup(plain('one'), plain('three', 'sk-other'))
    await keys.open('a')
    const saving = keys.saveBrowserKeys()
    while (!a.calls.includes('add one')) await null
    const release = a.hold('seal')
    await settle()
    expect(here().map(k => k.secret)).toEqual([undefined, 'sk-other'])
    release()
    expect((await saving).ok).toBe(true)
  })

  it('leaves a refused key as it was and saves the others', async () => {
    const { a, keys, here } = setup(plain('one'), plain('three', 'sk-other'))
    await keys.open('a')
    a.refused.add('one')
    expect((await keys.saveBrowserKeys()).ok).toBe(false)
    expect(here()[0]).toEqual(plain('one'))
    expect(here()[1].saved?.last4).toBe('ther')
    expect(a.rows.map(r => r.id)).toEqual(['three'])
  })

  it('stops at the first key when the account can’t be reached', async () => {
    const { a, keys, here } = setup(plain('one'), plain('three', 'sk-other'))
    await keys.open('a')
    a.down.add('seal')
    expect((await keys.saveBrowserKeys()).ok).toBe(false)
    expect(here()).toEqual([plain('one'), plain('three', 'sk-other')])
    expect(a.calls.filter(c => c.startsWith('seal'))).toEqual(['seal one'])
  })

  it('finds a save whose reply was lost', async () => {
    const { a, keys, here } = setup(plain('one'))
    await keys.open('a')
    a.net.loseReply = true
    expect((await keys.saveBrowserKeys()).ok).toBe(false)
    await settle()
    expect(here()).toMatchObject([{ id: 'one', saved: { user: 'a' } }])
    expect(here()[0].secret).toBeUndefined()
  })

  it('does not say it worked when the writer changed on the way', async () => {
    const { a, keys, state } = setup(plain('one'))
    await keys.open('a')
    const release = a.hold('add')
    const saving = keys.saveBrowserKeys()
    await settle()
    await keys.open('b')
    const before = state()
    release()
    expect((await saving).ok).toBe(false)
    expect(state()).toEqual(before)
  })

  it('drops the browser copy of a key the account already has', async () => {
    const { a, keys, ids, state } = setup(plain('mine'))
    await keys.open('a')
    const { fingerprint } = await a.cloud.seal('other', 'gemini', 'sk-mine')
    a.rows.push({ ...row('other'), fingerprint })
    expect(await keys.saveBrowserKeys()).toEqual({ ok: true, already: ['mine'] })
    expect(ids()).toEqual(['other'])
    expect(JSON.stringify(state())).not.toContain('sk-mine')
  })

  it('does not bring back a key removed on the way', async () => {
    const { a, keys, ids } = setup(plain('one'))
    await keys.open('a')
    const release = a.hold('add')
    const saving = keys.saveBrowserKeys()
    await settle()
    expect(await keys.remove('gemini', 'one')).toBe(true)
    release()
    await saving
    expect(ids()).toEqual([])
    expect(a.rows).toEqual([])
  })

  it('saves nothing when signed out', async () => {
    const { a, keys, here } = setup(plain('one'))
    await keys.open(null)
    expect((await keys.saveBrowserKeys()).ok).toBe(false)
    expect(here()).toEqual([plain('one')])
    expect(a.calls).toEqual([])
  })
})
