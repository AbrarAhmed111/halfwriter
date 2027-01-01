import { describe, expect, it } from '@jest/globals'
import { aiGroups, aiList, otherAis } from '../ais'
import { themeScript } from '../theme-script'

describe('the AIs to choose from', () => {
  it('are each offered once', () => {
    const offered = [...aiGroups.flatMap(g => g.ids), ...otherAis]
    expect([...offered].sort()).toEqual(aiList.map(a => a.id).sort())
  })
})

describe('the look before the first paint', () => {
  const look = (saved: string | null, dark: boolean) => {
    const page = { documentElement: { dataset: {} as { theme?: string } } }
    new Function('localStorage', 'document', 'matchMedia', themeScript('k'))({ getItem: () => saved }, page, () => ({ matches: dark }))
    return page.documentElement.dataset.theme
  }
  it('follows the device until the writer picks one', () => {
    expect([look(null, true), look(null, false), look('{"prefs":{"theme":"auto"}}', true), look('broken', true)]).toEqual(['dark', 'light', 'dark', 'dark'])
  })
  it('keeps what the writer picked', () => {
    expect([look('{"prefs":{"theme":"light"}}', true), look('{"prefs":{"theme":"dark"}}', false)]).toEqual(['light', 'dark'])
  })
})
