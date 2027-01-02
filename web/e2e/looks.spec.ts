import { bring, connectAi, copyOf, editor, expect, standIn, test } from './story'

test('an error stays until the writer tries again, and then the work goes on', async ({ page }) => {
  await connectAi(page)
  let down = true
  await standIn(page, () => 'The gulls went quiet.')
  await page.route('**/api/writer/stream', route => (down && route.request().method() === 'POST' ? route.abort() : route.fallback()))
  await bring(page, copyOf())
  await page.goto('/projects/harbour/write')
  await page.getByRole('button', { name: 'Write the next lines' }).click()
  const problem = page.getByRole('alert').filter({ hasText: 'couldn’t reach' })
  await expect(problem).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(4_000)
  await expect(problem).toBeVisible()
  down = false
  await problem.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('The gulls went quiet.').first()).toBeVisible()
  await expect(problem).toBeHidden()
})

test('connecting an AI happens in place, and goes on with what was asked', async ({ page }) => {
  await standIn(page, () => 'The gulls went quiet.')
  await bring(page, copyOf())
  await page.goto('/projects/harbour/write')
  await page.getByRole('button', { name: 'Write the next lines' }).click()
  const box = page.getByRole('dialog', { name: 'Connect an AI' })
  await box.getByRole('button', { name: 'Connect' }).first().click()
  await box.getByRole('textbox').first().fill('stand-in-key-that-opens-nothing')
  await page.keyboard.press('Enter')
  await expect(box).toBeHidden()
  await expect(page.getByText('The gulls went quiet.').first()).toBeVisible()
  await expect(page).toHaveURL(/\/write/)
})

test('a scene break goes after the passage that is picked', async ({ page }) => {
  await bring(page, copyOf())
  await page.goto('/projects/harbour/write')
  await editor(page).getByText('Mara tied the ferry').click({ clickCount: 3 })
  await page.getByRole('button', { name: 'Scene break after this' }).click()
  await expect(editor(page).locator('hr')).toHaveCount(1)
  await expect(editor(page).locator('p:has(+ hr)')).toContainText('Mara tied the ferry')
})

test('a character has a heading, and chapters a finger can hit', async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })
  const page = await phone.newPage()
  const copy = copyOf()
  copy.entities[0].appears = [1, 2] as never
  await bring(page, copy)
  await page.goto('/projects/harbour/bible?entry=mara')
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
  const chapter = page.getByRole('button', { name: 'Chapter 2, The bell' }).first()
  const size = (await chapter.boundingBox())!
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await phone.close()
})

test('the story pages are in the menu, and each says its own name', async ({ page }) => {
  await bring(page, copyOf())
  await page.goto('/projects/harbour/timeline')
  await expect(page.getByRole('heading', { level: 1, name: 'Timeline' })).toBeVisible()
  await page.getByRole('link', { name: 'World', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'World' })).toBeVisible()
  await page.getByRole('link', { name: 'People', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible()
  await expect(page.getByText('Runs the ferry.')).toBeVisible()
})

test('a forgotten password can be asked for, and an old link says so', async ({ page }) => {
  await page.goto('/signin')
  await page.getByRole('link', { name: 'Forgot your password?' }).click()
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible()
  await page.goto('/auth/reset')
  await expect(page.getByRole('heading', { name: 'This link didn’t work' })).toBeVisible()
})

test('the sample story shows finished results and a talk without an AI', async ({ page }) => {
  await page.goto('/projects')
  await page.getByRole('button', { name: 'Look around a sample story first' }).click()
  await expect(editor(page)).toContainText('She put out her hand')
  await page.getByRole('link', { name: 'What doesn’t match' }).click()
  await expect(page.getByText('Wren can’t swim, and then she does')).toBeVisible()
  await page.goto('/projects/sample-story/continuity?view=knowledge')
  await expect(page.getByText(/Tomas Reed tells Wren Calloway something in chapter 5/)).toBeVisible()
  await page.goto('/projects/sample-story/meet?who=wren')
  await expect(page.getByText('I know that dent.', { exact: false })).toBeVisible()
  await page.getByRole('link', { name: 'Wren Calloway' }).click()
  await expect(page).toHaveURL(/bible\?entry=wren/)
})

test('without an AI, Check opens on what works without one, and the tabs keep their place', async ({ page }) => {
  await bring(page, copyOf())
  await page.goto('/projects/harbour/continuity')
  await expect(page).toHaveURL(/view=repetition/)
  const tabs = page.getByRole('navigation', { name: 'Ways to check your story' })
  const at = (await tabs.boundingBox())!.y
  for (const name of ['Who knows what', 'Pacing', 'Contradictions']) {
    await tabs.getByRole('link', { name }).click()
    await expect(tabs.getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
    expect((await tabs.boundingBox())!.y).toBe(at)
  }
})

test('a phone names its two panels, and keeps the rest under More', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 })
  await bring(page, copyOf())
  await page.goto('/projects/harbour/write')
  for (const name of ['Notes', 'HalfWriter']) await expect(page.getByRole('button', { name, exact: true }).getByText(name)).toBeVisible()
  expect((await page.getByRole('button', { name: 'HalfWriter', exact: true }).getByText('HalfWriter').boundingBox())!.height).toBeLessThan(30)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'How the page looks' }).click()
  await expect(page.getByRole('dialog', { name: 'How the page looks' })).toBeVisible()
  await page.goto('/projects/harbour/timeline')
  await page.getByRole('button', { name: /About your story/ }).click()
  await page.getByRole('menuitemradio', { name: 'Plot' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Plot' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
