import { describe, expect, it } from '@jest/globals'
import { authMessage, personOf } from '../auth'

describe('sign-in messages', () => {
  it('explains the errors a writer can fix', () => {
    expect(authMessage({ name: 'AuthApiError', code: 'invalid_credentials' })).toMatch(
      /don’t match/,
    )
    expect(authMessage({ name: 'AuthApiError', code: 'over_email_send_rate_limit' })).toMatch(
      /Too many emails/,
    )
  })

  it('tells a lost connection apart from a refused sign-in', () => {
    expect(authMessage({ name: 'AuthRetryableFetchError', code: undefined })).toMatch(/connection/)
  })

  it('explains why Google sent the writer back', () => {
    const back = (error: string, code: string) =>
      authMessage({
        name: 'AuthImplicitGrantRedirectError',
        code: undefined,
        details: { error, code },
      })
    expect(back('access_denied', 'unspecified_code')).toMatch(/cancelled/)
    expect(back('access_denied', 'signup_disabled')).toMatch(/closed/)
    expect(back('server_error', 'unexpected_failure')).toBe('Something went wrong. Try again.')
  })

  it('has something to say about codes it does not know', () => {
    expect(authMessage({ name: 'AuthApiError', code: 'brand_new_code' })).toBe(
      'Something went wrong. Try again.',
    )
  })
})

describe('the signed-in writer', () => {
  it('goes by the name given at sign-up', () => {
    expect(personOf({ email: 'mira@example.com', user_metadata: { name: ' Mira  Okafor Lund ' } })).toMatchObject(
      { name: 'Mira  Okafor Lund', first: 'Mira', email: 'mira@example.com', initials: 'MO' },
    )
  })

  it('shows their own picture before the one from Google', () => {
    const google = 'https://lh3.googleusercontent.com/a/mira=s96-c'
    const pictureOf = (user_metadata: object) => personOf({ email: 'mira@example.com', user_metadata }).picture
    expect(pictureOf({ avatar_url: google })).toBe(google)
    expect(pictureOf({ picture: google })).toBe(google)
    expect(pictureOf({ avatar_url: google, photo: 'u1/a.jpg' })).toMatch(/\/public\/avatars\/u1\/a\.jpg$/)
    expect(pictureOf({ avatar_url: 'javascript:alert(1)' })).toBeUndefined()
    expect(pictureOf({})).toBeUndefined()
  })

  it('falls back to the email when there is no name', () => {
    expect(personOf({ email: 'mira@example.com', user_metadata: {} })).toMatchObject({
      name: 'mira',
      first: 'mira',
      initials: 'M',
    })
  })
})
