import { forgetAccount } from '@/store/forget'
import store from '@/store/store'
import { supabase } from './supabaseClient'

export type Outcome = 'deleted' | 'signIn' | 'off' | 'busy' | 'failed'

/** Pictures and long stories take the account a moment to let go of. */
const TOO_LONG = 60_000

/**
 * Deletes the account of the writer who asked, then what this browser holds for it. The server does the deleting,
 * and only for whoever the sign-in belongs to. Anything but 'deleted' can be tried again.
 */
export async function deleteAccount(user: string): Promise<Outcome> {
  try {
    const { data } = await supabase.auth.getSession()
    // Someone else may have signed in from another tab. Theirs is not the account that was meant.
    if (data.session?.user.id !== user) return 'signIn'
    const response = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL}/api/account/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ confirm: 'delete my account' }),
      signal: AbortSignal.timeout(TOO_LONG),
    })
    if (response.status === 401) return 'signIn'
    if (response.status === 503) return 'off'
    if (response.status === 429) return 'busy'
    if (!response.ok) return 'failed'
  } catch {
    return 'failed'
  }
  // The account is gone by now, so nothing here may make it look otherwise.
  await forgetAccount(user, {
    store,
    signOut: () => supabase.auth.signOut({ scope: 'local' }),
  }).catch(error => console.error('Not everything was cleared from this browser:', error))
  return 'deleted'
}
