import type { KeyCloud } from '@/store/keys'
import { supabase } from './supabaseClient'

// Not taken from axios.ts, which would add all of axios to the pages that use keys.
const server = process.env.NEXT_PUBLIC_BASE_URL

/** Someone is watching a button, so this gives up sooner than saving stories does. */
const TOO_LONG = 20_000
const TAKEN = '23505'

/**
 * The signed-in writer's saved keys. Naming the writer in every call means a request that
 * outlives a sign-out can't touch the next account.
 */
export function keyCloudFor(user_id: string): KeyCloud {
  const table = () => supabase.from('ai_keys')
  const limit = () => AbortSignal.timeout(TOO_LONG)
  return {
    async list() {
      const { data, error } = await table()
        .select('id, provider, sealed, last4, fingerprint, created_at')
        .eq('user_id', user_id)
        .order('created_at')
        .abortSignal(limit())
      if (error) throw error
      return data
    },
    async add({ id, provider, sealed, last4, fingerprint, created_at }) {
      const { error } = await table()
        .insert({ user_id, id, provider, sealed, last4, fingerprint, created_at })
        .abortSignal(limit())
      if (error && error.code !== TAKEN) throw error
      return !error
    },
    async remove(id) {
      const { error } = await table().delete().match({ user_id, id }).abortSignal(limit())
      if (error) throw error
    },
    async seal(id, provider, secret) {
      const { data } = await supabase.auth.getSession()
      // A key sealed for another writer could never be opened again.
      if (data.session?.user.id !== user_id) throw new Error('Not signed in')
      const response = await fetch(`${server}/api/writer/seal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({ id, provider, secret }),
        signal: limit(),
      })
      if (!response.ok) throw new Error(`Sealing failed with ${response.status}`)
      return response.json()
    },
  }
}
