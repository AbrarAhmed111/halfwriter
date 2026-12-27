import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const STORY = 'Emily buried the letter under the willow'
const KEY = 'sk-proj-abcdef1234567890'
const PLACE = '/_next/static/chunks/app/(desk)/projects/%5Bid%5D/write/page-0f3.js:1:2345'

const failed = (message: string, name = 'TypeError', places = [PLACE]) =>
  Object.assign(new Error(message), {
    name,
    stack: [`${name}: ${message}`, ...places.map(p => `    at ${KEY} (https://halfwriter.test${p})`)].join('\n'),
  })

const fetched = jest.fn<typeof fetch>()
const real = global.fetch
const env = { ...process.env }
let report: typeof import('../report').report
let reportOf: typeof import('../report').reportOf

beforeEach(() => {
  jest.resetModules()
  process.env.NEXT_PUBLIC_BASE_URL = 'https://llm.test'
  global.fetch = fetched
  fetched.mockReset()
  fetched.mockResolvedValue(new Response(null, { status: 204 }))
  Object.assign(global, { window: { location: { pathname: '/projects/emily-and-the-willow/write' } } })
  ;({ report, reportOf } = jest.requireActual<typeof import('../report')>('../report'))
})
afterEach(() => {
  global.fetch = real
  process.env = { ...env }
  delete (global as { window?: unknown }).window
})
const sent = () => fetched.mock.calls.map(([, init]) => JSON.parse(init!.body as string))

describe('reporting an error', () => {
  it('says what kind it was and where, and nothing of what it said', () => {
    report('error', failed(`Unexpected token 'E', "${STORY}\n and ${KEY}" is not valid JSON`, 'SyntaxError'))
    expect(sent()).toEqual([{ kind: 'error', name: 'SyntaxError', page: '/projects/[id]/write', at: [PLACE] }])
    const [url, init] = fetched.mock.calls[0]
    expect(url).toBe('https://llm.test/api/errors')
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
    expect(JSON.stringify(fetched.mock.calls)).not.toMatch(/Emily|emily|willow|sk-/)
  })

  it('leaves out a name that isn’t one', () => {
    expect(reportOf('error', failed('x', STORY), '/')!.name).toBe('Error')
  })

  it('keeps React’s number and Next’s name for it', () => {
    const error = Object.assign(failed('Minified React error #418; visit https://react.dev'), { digest: '123456' })
    expect(reportOf('page', error, '/settings')).toMatchObject({ react: 418, digest: '123456', page: '/settings' })
    expect(reportOf('page', Object.assign(failed('x'), { digest: STORY }), '/')).not.toHaveProperty('digest')
  })

  it('leaves alone what isn’t ours or was meant to happen', () => {
    report('error', failed('x', 'TypeError', ['/chrome-extension.js:1:1']))
    report('rejection', failed('x', 'AbortError'))
    report('rejection', STORY)
    report('error', null)
    expect(fetched).not.toHaveBeenCalled()
  })

  it('says each thing once, and stops after a few', () => {
    report('error', failed('one'))
    report('page', failed('two'))
    expect(fetched).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 20; i++) report('error', failed('x', 'TypeError', [`/_next/static/${i}.js:1:1`]))
    expect(fetched).toHaveBeenCalledTimes(5)
  })

  it('never causes an error of its own', async () => {
    fetched.mockRejectedValue(new TypeError('Failed to fetch'))
    report('error', failed('one'))
    await Promise.resolve()
    delete process.env.NEXT_PUBLIC_BASE_URL
    report('error', failed('x', 'RangeError'))
    expect(fetched).toHaveBeenCalledTimes(1)
  })
})
