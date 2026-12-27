/**
 * Tells our own server about errors nobody expected. An error's message can quote the story, so it never leaves:
 * only the kind of error does, the page without the story's name, and the places in our own files.
 */

export interface Report {
  kind: 'error' | 'rejection' | 'page'
  name: string
  page: string
  at: string[]
  react?: number
  digest?: string
}

/** A page that fails over and over says it once, and never more than a few things. */
const MOST = 5
const said = new Set<string>()

const PLACE = /\/_next\/static\/[\w./()[\]%-]{1,200}\.js:\d{1,7}:\d{1,7}/g
/** Something was stopped on purpose. */
const STOPPED = ['AbortError', 'TimeoutError']

/** Null when it isn't an error of ours, as from a browser extension. */
export function reportOf(kind: Report['kind'], error: unknown, path: string): Report | null {
  if (!(error instanceof Error) || STOPPED.includes(error.name)) return null
  const at = (error.stack?.match(PLACE) ?? []).slice(0, 8)
  const { digest } = error as { digest?: unknown }
  const isKnown = typeof digest === 'string' && /^\d{1,20}(@E\d{1,6})?$/.test(digest)
  if (!at.length && !isKnown) return null
  const react = /^Minified React error #(\d{1,4});/.exec(error.message)
  return {
    kind,
    name: /^([A-Z][A-Za-z]{0,30})?Error$/.test(error.name) ? error.name : 'Error',
    // Stories are named in their address.
    page: path.replace(/^\/projects\/[^/]+/, '/projects/[id]').slice(0, 200),
    at,
    ...(react && { react: Number(react[1]) }),
    ...(isKnown && { digest }),
  }
}

export function report(kind: Report['kind'], error: unknown) {
  const server = process.env.NEXT_PUBLIC_BASE_URL
  if (!server || process.env.NODE_ENV === 'development' || said.size >= MOST) return
  const body = reportOf(kind, error, window.location.pathname)
  if (!body) return
  // The same error can be noticed in two ways.
  const mark = body.name + body.at[0] + body.digest
  if (said.has(mark)) return
  said.add(mark)
  fetch(`${server}/api/errors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
  }).catch(() => {})
}
