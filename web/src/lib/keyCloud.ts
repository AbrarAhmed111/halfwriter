import { KeyRefused, within, type KeyCloud } from '@/store/keys'
import { supabase } from './supabaseClient'

// Not taken from axios.ts, which would add all of axios to the pages that use keys.
const server = process.env.NEXT_PUBLIC_BASE_URL

const TAKEN = '23505'
/** The row broke one of the table's own checks. */
const UNFIT = '23514'

/**
 * The signed-in writer's saved keys. Naming the writer in every call means a request that
 * outlives a sign-out can't touch the next account.
 * The time limit covers the client's own wait for a fresh sign-in, which can't be stopped.
 */
export function keyCloudFor(user_id: string): KeyCloud {
  const table = () => supabase.from('ai_keys')
  return {
    list: () =>
      within(async signal => {
        const { data, error } = await table()
          .select('id, provider, sealed, last4, fingerprint, created_at')
          .eq('user_id', user_id)
          .order('created_at')
          .abortSignal(signal)
        if (error) throw error
        return data
      }),
    add: ({ id, provider, sealed, last4, fingerprint, created_at }) =>
      within(async signal => {
        const { error } = await table()
          .insert({ user_id, id, provider, sealed, last4, fingerprint, created_at })
          .abortSignal(signal)
        if (error?.code === UNFIT) throw new KeyRefused()
        if (error && error.code !== TAKEN) throw error
        return !error
      }),
    remove: id =>
      within(async signal => {
        const { error } = await table().delete().match({ user_id, id }).abortSignal(signal)
        if (error) throw error
      }),
    seal: (id, provider, secret) =>
      within(async signal => {
        const { data } = await supabase.auth.getSession()
        signal.throwIfAborted()
        // A key sealed for another writer could never be opened again.
        if (data.session?.user.id !== user_id) throw new Error('Not signed in')
        const response = await fetch(`${server}/api/writer/seal`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.session.access_token}`,
          },
          body: JSON.stringify({ id, provider, secret }),
          signal,
        })
        if (response.status === 422) throw new KeyRefused()
        if (!response.ok) throw new Error(`Sealing failed with ${response.status}`)
        return response.json()
      }),
  }
}
