import { expect, it, jest } from '@jest/globals'

interface Header { key: string; value: string }
const { headersFor } = jest.requireActual<{ headersFor: (o: { server: string; account: string; live: boolean }) => Header[] }>('../policy.mjs')
const valueOf = (live: boolean, key: string) => headersFor({ server: 'https://api.test/v1', account: 'https://db.test', live }).find(h => h.key === key)?.value

it('lets a page talk to our own services only, and nobody frame it', () => {
  const rules = valueOf(true, 'Content-Security-Policy')!
  expect(rules).toContain("default-src 'self'")
  expect(rules.match(/connect-src ([^;]*)/)![1].split(' ')).toEqual(["'self'", 'data:', 'blob:', 'https://api.test', 'https://db.test', 'wss://db.test'])
  expect(rules).toContain("frame-ancestors 'none'")
  expect(rules).not.toContain('unsafe-eval')
  expect(valueOf(true, 'X-Content-Type-Options')).toBe('nosniff')
})

it('leaves the policy out while developing, where Next needs more', () => expect(valueOf(false, 'Content-Security-Policy')).toBeUndefined())
