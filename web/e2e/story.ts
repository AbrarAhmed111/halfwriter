import { expect, test as base, type Page } from '@playwright/test'

/** Every test also fails when a page breaks or asks for something the security policy forbids. */
export const test = base.extend<{ sound: void }>({
  sound: [
    async ({ page }, use) => {
      const wrong: string[] = []
      page.on('pageerror', e => wrong.push(e.message))
      page.on('console', m => /content security policy/i.test(m.text()) && wrong.push(m.text()))
      await use()
      expect(wrong).toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

/** A stand-in for the server and every AI behind it. `say` gives the answer to a request. */
export async function standIn(page: Page, say: (job: { task: string; text?: string; context?: string }) => string) {
  const asked: { task: string }[] = []
  await page.route('**/api/writer/stream', async route => {
    if (route.request().method() !== 'POST')
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
    const job = route.request().postDataJSON()
    asked.push(job)
    const events = [
      { type: 'using', provider: 'gemini', model: 'stand-in', key_id: 'k' },
      { type: 'text', text: say(job) },
      { type: 'done', cut: false },
    ]
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/x-ndjson', body: events.map(e => JSON.stringify(e)).join('\n') + '\n' })
  })
  return asked
}

export const connectAi = (page: Page) =>
  page.addInitScript(() =>
    localStorage.setItem('halfwriter-ais-v1', JSON.stringify({ gemini: { keys: [{ id: 'k', secret: 'stand-in', rests: {} }] } })))

export const scene = (id: string, title: string, ...text: string[]) => ({ id, title, html: text.map(t => `<p>${t}</p>`).join(''), status: 'draft', who: [] })

/** A full copy, as the app itself downloads it. What is left out gets its usual value. */
export const copyOf = (more: object = {}) => ({
  id: 'harbour', title: 'The Harbour', genre: 'Mystery', current: 's1',
  parts: [{ id: 'p', title: 'Part 1', chapters: [
    { id: 'c1', title: 'The ferry', scenes: [scene('s1', 'Dawn', 'Mara tied the ferry to the quay.', 'Her eyes were grey.')] },
    { id: 'c2', title: 'The bell', scenes: [scene('s2', 'Dusk', 'The bell rang twice.')] },
  ] }],
  entities: [{ id: 'mara', kind: 'character', name: 'Mara', aliases: [], role: 'Ferrywoman', summary: 'Runs the ferry.', traits: [], appears: [] }],
  ...more,
})

export async function bring(page: Page, copy: object) {
  await page.goto('/import')
  await page.getByLabel('Your story file').setInputFiles({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(copy)) })
  await page.getByRole('main').getByRole('button', { name: /bring|restore/i }).first().click()
  await page.waitForURL(/\/projects\/harbour/)
}

export const editor = (page: Page) => page.locator('[contenteditable="true"]').first()
