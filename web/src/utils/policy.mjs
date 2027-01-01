/**
 * What a page of ours may load and where it may send anything. The keys of a writer who isn't signed in are in this
 * browser, so the list that matters most is `connect-src`: even a script that shouldn't be here could only talk to our
 * own servers.
 *
 * Inline scripts stay allowed: Next writes its own into pages made ahead of time, and a nonce would mean making every
 * page again for each visit.
 */
export function policy({ server, account }) {
  const origin = url => {
    try {
      return new URL(url).origin
    } catch {
      return ''
    }
  }
  const cloud = origin(account)
  const list = (...sources) => sources.filter(Boolean).join(' ')
  return Object.entries({
    'default-src': "'self'",
    'script-src': "'self' 'unsafe-inline'",
    'style-src': "'self' 'unsafe-inline'",
    'img-src': list("'self'", 'data:', 'blob:', cloud, 'https://*.googleusercontent.com'),
    'font-src': "'self' data:",
    'connect-src': list("'self'", 'data:', 'blob:', origin(server), cloud, cloud.replace(/^http/, 'ws')),
    'object-src': "'none'",
    'base-uri': "'self'",
    'form-action': "'self'",
    'frame-ancestors': "'none'",
  })
    .map(([name, sources]) => `${name} ${sources}`)
    .join('; ')
}

export const headersFor = ({ server, account, live }) => [
  // While developing, Next needs more than this allows.
  ...(live ? [{ key: 'Content-Security-Policy', value: policy({ server, account }) }] : []),
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // An address holds the name of a story.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
]
