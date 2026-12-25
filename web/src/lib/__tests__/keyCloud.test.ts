import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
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

  it.each([401, 422, 503])('fails on %s', async status => {
    const cloud = await signedIn('a')
    answer(status, { detail: 'no' })
    await expect(cloud.seal('key-1', 'gemini', 'sk-1')).rejects.toThrow()
  })

  it.each(['b', null])('never sends the key when %s is signed in instead', async id => {
    const cloud = await signedIn(id)
    await expect(cloud.seal('key-1', 'gemini', 'sk-1')).rejects.toThrow()
    expect(fetched).not.toHaveBeenCalled()
  })
})
