import { beforeAll, expect, it, jest } from '@jest/globals'
import { ais } from '@/store/aisSlice'
import { keys as account } from '@/store/keys'
import store from '@/store/store'

// Runs the card without a browser: hooks read the stores straight, and its elements are searched.
jest.mock('react', () => ({
  ...jest.requireActual<typeof import('react')>('react'),
  useEffect: () => {},
  useState: (first: unknown) => [typeof first === 'function' ? first() : first, () => {}],
  useSyncExternalStore: (_: unknown, now: () => unknown) => now(),
}))
jest.mock('@/store/hooks', () => ({
  useStore: (pick: (state: unknown) => unknown) =>
    pick(jest.requireActual<typeof import('@/store/store')>('@/store/store').default.getState()),
}))

type Node = { props?: { children?: unknown; role?: string; look?: string; onClick?: () => unknown } }
const all = (node: unknown): Node[] =>
  Array.isArray(node)
    ? node.flatMap(all)
    : node && typeof node === 'object'
      ? [node as Node, ...all((node as Node).props?.children)]
      : []

let SaveKeys: typeof import('@/components/settings/save-keys').SaveKeys
beforeAll(async () => {
  jest.doMock('@/components/ui/toast', () => ({ notifyDone: jest.fn(), notifyOops: jest.fn() }))
  SaveKeys = (await import('@/components/settings/save-keys')).SaveKeys
})

const card = () => all(SaveKeys({}))
const alert = () => card().find(n => n.props?.role === 'alert')?.props?.children
const press = () => card().find(n => n.props?.look === 'primary')!.props!.onClick!()

it('keeps saying what went wrong until the next try, and goes once the key is saved', async () => {
  // The card's own time limit would outlive the test.
  jest.useFakeTimers()
  store.dispatch(ais.restored({ gemini: { keys: [{ id: 'one', secret: 'sk-1', rests: {} }] } }))
  jest.spyOn(account, 'stay').mockReturnValue(() => true)
  jest.spyOn(account, 'refresh').mockResolvedValue()
  const send = jest.spyOn(account, 'saveBrowserKeys')

  expect(alert()).toBeUndefined()
  send.mockResolvedValueOnce({ ok: false, already: [] })
  await press()
  expect(alert()).toBe('We couldn’t save your key. Try again.')

  send.mockImplementationOnce(async () => {
    expect(alert()).toBeUndefined()
    const row = { sealed: 'v1.x', last4: 'wxyz', fingerprint: 'f', created_at: '2026-12-26' }
    store.dispatch(ais.keySaved({ ai: 'gemini', id: 'one', saved: { user: 'a', ...row } }))
    return { ok: true, already: [] }
  })
  await press()
  expect(SaveKeys({})).toBeNull()
})
