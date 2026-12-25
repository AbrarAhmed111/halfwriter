import { afterAll, afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import store from '@/store/store'
import { createKeys, KeyRefused } from '@/store/keys'
import type { KeyRow } from '@/utils/ais'

const fetched = jest.fn<typeof fetch>()
const real = global.fetch
global.fetch = fetched
process.env.NEXT_PUBLIC_BASE_URL = 'https://llm.test'
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://account.test'
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'public'

// Loaded late, so that both see the made-up addresses and nothing reaches a real one.
const load = async () => {
  const { supabase } = await import('../supabaseClient')
  const { keyCloudFor } = await import('../keyCloud')
  return { supabase, cloud: keyCloudFor('a') }
}

const row: KeyRow = {
  id: 'key-1',
  provider: 'gemini',
  sealed: 'v1.x',
  last4: '1234',
  fingerprint: 'f',
  created_at: '2026-12-01T00:00:00+00:00',
}
const answer = (status: number, body?: unknown) =>
  fetched.mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }))
const asked = () => {
  const [url, init] = fetched.mock.calls[0]
  return { url: new URL(String(url)), init: init! }
}

beforeEach(() => {
  fetched.mockReset()
})
afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})
afterAll(() => {
  global.fetch = real
})

describe('the saved keys table', () => {
  it('lists the writer’s own keys, oldest first', async () => {
    const { cloud } = await load()
    answer(200, [row])
    expect(await cloud.list()).toEqual([row])
    const { url, init } = asked()
    expect(url.pathname).toBe('/rest/v1/ai_keys')
    expect(url.searchParams.get('user_id')).toBe('eq.a')
    expect(url.searchParams.get('order')).toBe('created_at.asc')
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('tells a key that is already there from one that was refused', async () => {
    const { cloud } = await load()
    answer(201)
    expect(await cloud.add(row)).toBe(true)
    expect(JSON.parse(String(asked().init.body))).toEqual({ ...row, user_id: 'a' })
    answer(409, { code: '23505', message: 'duplicate' })
    expect(await cloud.add(row)).toBe(false)
    answer(403, { code: '42501', message: 'refused' })
    await expect(cloud.add(row)).rejects.toMatchObject({ code: '42501' })
    answer(400, { code: '23514', message: 'bad row', details: 'Failing row contains (v1.x)' })
    const error = await cloud.add(row).catch(e => e)
    expect(error).toBeInstanceOf(KeyRefused)
    expect(JSON.stringify(error) + String(error)).not.toContain('v1.x')
  })

  it('removes only the writer’s own key', async () => {
    const { cloud } = await load()
    answer(204)
    await cloud.remove('key-1')
    const { url, init } = asked()
    expect(init.method).toBe('DELETE')
    expect(url.searchParams.get('user_id')).toBe('eq.a')
    expect(url.searchParams.get('id')).toBe('eq.key-1')
  })
})

describe('a sign-in that never finishes refreshing', () => {
  const never = () => new Promise<never>(() => {})

  it.each(['list', 'add', 'remove', 'seal'] as const)('does not hold up %s for ever', async call => {
    const { supabase, cloud } = await load()
    jest.useFakeTimers()
    jest.spyOn(supabase.auth, 'getSession').mockImplementation(never)
    const failed = jest.fn()
    const calls = {
      list: () => cloud.list(),
      add: () => cloud.add(row),
      remove: () => cloud.remove('key-1'),
      seal: () => cloud.seal('key-1', 'gemini', 'sk-1'),
    }
    calls[call]().catch(failed)
    await jest.advanceTimersByTimeAsync(19_999)
    expect(failed).not.toHaveBeenCalled()
    await jest.advanceTimersByTimeAsync(1)
    expect(failed).toHaveBeenCalled()
    expect(fetched).not.toHaveBeenCalled()
  })

  it('does not send the key when it finishes too late', async () => {
    const { supabase, cloud } = await load()
    jest.useFakeTimers()
    let finish!: (session: never) => void
    jest
      .spyOn(supabase.auth, 'getSession')
      .mockReturnValue(new Promise(done => (finish = done)))
    const sealing = cloud.seal('key-1', 'gemini', 'sk-1').catch(() => 'failed')
    await jest.advanceTimersByTimeAsync(20_000)
    finish({ data: { session: { access_token: 'token', user: { id: 'a' } } }, error: null } as never)
    await jest.advanceTimersByTimeAsync(0)
    expect(await sealing).toBe('failed')
    expect(fetched).not.toHaveBeenCalled()
  })

  it('lets later changes run', async () => {
    const { supabase, cloud } = await load()
    jest.useFakeTimers()
    const session = { access_token: 'token', user: { id: 'a' } }
    const asking = jest
      .spyOn(supabase.auth, 'getSession')
      .mockResolvedValue({ data: { session }, error: null } as never)
    const keys = createKeys({ cloudFor: async () => cloud, store })
    answer(200, [])
    await keys.open('a')
    asking.mockImplementationOnce(never)
    const stuck = keys.add('gemini', 'sk-first')
    fetched.mockImplementation(async url =>
      String(url).endsWith('/seal')
        ? new Response(JSON.stringify({ sealed: 'v1.x', fingerprint: 'f' }))
        : new Response(null, { status: 201 }),
    )
    const later = keys.add('gemini', 'sk-second')
    await jest.advanceTimersByTimeAsync(20_000)
    expect(await Promise.all([stuck, later])).toEqual(['failed', 'added'])
  })
})

describe('sealing', () => {
  const signedIn = async (id: string | null) => {
    const { supabase, cloud } = await load()
    const session = id && { access_token: 'token', user: { id } }
    jest.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session }, error: null } as never)
    return cloud
  }

  it('sends the key with the writer’s token', async () => {
    const cloud = await signedIn('a')
    answer(200, { sealed: 'v1.x', fingerprint: 'f' })
    expect(await cloud.seal('key-1', 'gemini', 'sk-1')).toEqual({ sealed: 'v1.x', fingerprint: 'f' })
    const { url, init } = asked()
    expect(url.href).toBe('https://llm.test/api/writer/seal')
    expect(init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer token' } })
    expect(JSON.parse(String(init.body))).toEqual({ id: 'key-1', provider: 'gemini', secret: 'sk-1' })
  })

  it.each([
    [401, false],
    [422, true],
    [503, false],
  ])('on %s, blames the key itself: %s', async (status, blamed) => {
    const cloud = await signedIn('a')
    answer(status, { detail: 'sk-1' })
    const error = await cloud.seal('key-1', 'gemini', 'sk-1').catch(e => e)
    expect(error).toBeInstanceOf(Error)
    expect(error instanceof KeyRefused).toBe(blamed)
    expect(String(error)).not.toContain('sk-1')
  })

  it.each(['b', null])('never sends the key when %s is signed in instead', async id => {
    const cloud = await signedIn(id)
    await expect(cloud.seal('key-1', 'gemini', 'sk-1')).rejects.toThrow()
    expect(fetched).not.toHaveBeenCalled()
  })
})
