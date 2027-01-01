import type { AuthError, User } from '@supabase/supabase-js'

/** Where the link in the confirmation email lands. */
export const confirmUrl = () => `${window.location.origin}/auth/confirm`

/** Where the link to choose a new password lands. */
export const resetUrl = () => `${window.location.origin}/auth/reset`

export const looksLikeEmail = (email: string) => /^\S+@\S+\.\S+$/.test(email)

const messages: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match. Check both and try again.',
  user_already_exists: 'There is already an account with this email. Sign in instead.',
  email_exists: 'There is already an account with this email. Sign in instead.',
  weak_password: 'That password is too easy to guess. Try a longer one.',
  same_password: 'That is your password already. Choose a different one.',
  session_not_found: 'This link is too old. Ask for a new one.',
  email_address_invalid: 'That email address can’t be used. Try another one.',
  email_address_not_authorized: 'We can’t send email to that address yet.',
  over_email_send_rate_limit: 'Too many emails were sent. Wait a few minutes, then try again.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
  signup_disabled: 'New accounts are closed right now.',
}

type Failure = Pick<AuthError, 'name' | 'code'> & {
  /** Set when the failure came back in the address, as it does from Google. */
  details?: { error: string; code: string } | null
}

/** What went wrong, in words the writer can act on. */
export function authMessage(error: Failure) {
  if (error.name === 'AuthRetryableFetchError')
    return 'We couldn’t reach the server. Check your connection and try again.'
  const known = messages[error.code ?? error.details?.code ?? '']
  if (known) return known
  // Refusals by our own server also say access_denied, but always with a code.
  if (error.details?.error === 'access_denied' && error.details.code === 'unspecified_code')
    return 'Google sign-in was cancelled. Try again, or use your email.'
  return 'Something went wrong. Try again.'
}

/** The writer's own picture, or else the one Google gave us. */
function pictureOf({ photo, avatar_url, picture }: User['user_metadata']) {
  if (typeof photo === 'string' && photo)
    return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${photo}`
  return [avatar_url, picture].find(
    (url): url is string => typeof url === 'string' && url.startsWith('https://'),
  )
}

/** How a signed-in writer is shown. Accounts without a name go by their email. */
export function personOf(user: Pick<User, 'email' | 'user_metadata'>) {
  const email = user.email ?? ''
  const name = String(user.user_metadata.name ?? '').trim() || email.split('@')[0]
  const words = name.split(/\s+/)
  const initials = words
    .slice(0, 2)
    .map(w => [...w][0] ?? '')
    .join('')
    .toUpperCase()
  const { photo } = user.user_metadata
  return {
    name,
    first: words[0],
    email,
    initials,
    picture: pictureOf(user.user_metadata),
    /** The picture is one they added, so it can be removed. */
    added: Boolean(photo),
  }
}
