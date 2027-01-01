import { bring, connectAi, copyOf, editor, expect, scene, standIn, test } from './story'

test('writes, and finds every word after a reload', async ({ page }) => {
  await bring(page, copyOf())
  await page.goto('/projects/harbour/write')
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' She hummed an old song.')
  await expect(editor(page)).toContainText('She hummed an old song.')
  await page.waitForTimeout(1_500)
  await page.reload()
  await expect(editor(page)).toContainText('She hummed an old song.')
})

test('two tabs of the same story lose nothing', async ({ page, context }) => {
  await bring(page, copyOf())
  await page.goto('/projects/harbour/write')
  await expect(editor(page)).toContainText('Mara tied')
  const other = await context.newPage()
  await other.goto('/projects/harbour/bible?entry=mara')
  await other.getByRole('button', { name: 'Add fears, values and more' }).click()
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Written in the first tab.')
  await page.waitForTimeout(1_500)
  await other.reload()
  await other.goto('/projects/harbour/write')
  await expect(editor(other)).toContainText('Written in the first tab.')
})

test('brings in a text file as chapters', async ({ page }) => {
  await page.goto('/import')
  await page.getByLabel('Your story file').setInputFiles({ name: 'novel.md', mimeType: 'text/markdown', buffer: Buffer.from('# Chapter 1\n\nThe lamp went out.\n\n# Chapter 2\n\nNobody saw the ship.\n') })
  await page.getByRole('textbox', { name: 'Name of your story' }).fill('Lamplight')
  await page.getByRole('main').getByRole('button', { name: 'Open my story' }).click()
  await page.waitForURL(/\/projects\/lamplight/)
  await page.goto('/projects/lamplight/write')
  // It opens where the book stops.
  await expect(editor(page)).toContainText('Nobody saw the ship.')
  await page.getByRole('button', { name: /^1 / }).click()
  await expect(editor(page)).toContainText('The lamp went out.')
  await page.goto('/projects')
  await expect(page.getByText('Lamplight').first()).toBeVisible()
})

test('saves a fact only after a yes', async ({ page }) => {
  const fact = { id: 'f', entity: 'mara', text: 'Mara has grey eyes', status: 'proposed', scene: 's1', quote: 'Her eyes were grey.', confidence: 1 }
  await bring(page, copyOf({ facts: [fact] }))
  await page.goto('/projects/harbour/bible?entry=mara')
  const about = page.getByRole('main')
  await page.goto('/projects/harbour/write')
  const notes = page.getByRole('complementary', { name: 'Notes' })
  if (!(await notes.isVisible())) await page.getByRole('button', { name: /^Notes/ }).click()
  await notes.getByRole('button', { name: 'Save to my story' }).click()
  await expect(notes.getByText('I noticed something new')).toBeHidden()
  await page.waitForTimeout(1_000)
  await page.goto('/projects/harbour/bible?entry=mara')
  await expect(about).toContainText('Mara has grey eyes')
})

test('goes back to an older version', async ({ page }) => {
  const snapshots = [{ id: 'v', scene: 's1', at: Date.now() - 3_600_000, label: 'Before the storm', by: 'you', html: '<p>An older first line.</p>' }]
  await bring(page, copyOf({ snapshots }))
  await page.goto('/projects/harbour/history')
  await page.getByText('Before the storm').first().click()
  await page.getByRole('button', { name: /go back|restore|bring.*back|use this/i }).first().click()
  await page.waitForTimeout(1_000)
  await page.goto('/projects/harbour/write')
  await expect(editor(page)).toContainText('An older first line.')
})

test('a deleted story waits, and comes back whole', async ({ page }) => {
  await bring(page, copyOf())
  await page.goto('/projects')
  await page.getByRole('button', { name: /options|more|menu/i }).last().click()
  await page.getByRole('menuitem', { name: /delete/i }).click()
  const sure = page.getByRole('dialog').getByRole('button', { name: /delete/i })
  if (await sure.isVisible().catch(() => false)) await sure.click()
  await expect(page.getByRole('heading', { name: 'Deleted stories' })).toBeVisible()
  await page.goto('/projects/harbour/write')
  await expect(page.getByText('You deleted “The Harbour”')).toBeVisible()
  await page.getByRole('button', { name: 'Take it back' }).click()
  await expect(editor(page)).toContainText('Mara tied the ferry')
})

test('a character answers, and remembers only when told to', async ({ page }) => {
  await connectAi(page)
  const asked = await standIn(page, job => (job.task === 'meet' ? 'The ferry is all I have.' : '{"none":true}'))
  await bring(page, copyOf())
  await page.goto('/projects/harbour/meet?who=mara')
  const box = page.getByRole('combobox', { name: 'Ask Mara something' })
  await box.fill('What do you love?')
  await box.press('Enter')
  await expect(page.getByText('The ferry is all I have.')).toBeVisible()
  expect(asked.some(j => j.task === 'meet')).toBe(true)
  await page.getByRole('button', { name: 'Let Mara remember it' }).click()
  await page.getByRole('button', { name: 'What Mara knows' }).click()
  await expect(page.getByText('Mara remembers one talk with you')).toBeVisible()
  await page.getByRole('button', { name: 'Make them forget' }).click()
  await expect(page.getByText('Mara remembers one talk with you')).toBeHidden()
})

test('shows what doesn’t match, with both passages', async ({ page }) => {
  await connectAi(page)
  const found = { title: 'Mara’s eyes change colour', kind: 'Character', why: 'Grey, then brown.', a: { s: 'S1', q: 'Her eyes were grey.' }, b: { s: 'S2', q: 'Her brown eyes' }, canon: 'Her eyes are grey.', fix: 'Her grey eyes' }
  await standIn(page, job => (job.task === 'conflicts' ? `${JSON.stringify(found)}\n{"none":false}` : '{"none":true}'))
  const copy = copyOf()
  copy.parts[0].chapters[1].scenes = [scene('s2', 'Dusk', 'Her brown eyes followed the bell.')]
  await bring(page, copy)
  await page.goto('/projects/harbour/continuity')
  await page.getByRole('button', { name: 'Check my story' }).click()
  await expect(page.getByText('Mara’s eyes change colour').first()).toBeVisible()
  await expect(page.getByRole('main')).toContainText('Her eyes were grey.')
  await expect(page.getByRole('main')).toContainText('Her brown eyes')
})

for (const path of ['/', '/privacy', '/terms', '/signin', '/projects', '/settings'])
  test(`opens ${path}`, async ({ page }) => {
    const answer = await page.goto(path)
    expect(answer!.headers()['content-security-policy']).toContain("frame-ancestors 'none'")
    await expect(page.getByRole('heading').first()).toBeVisible()
  })
