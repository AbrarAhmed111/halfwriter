import { bring, connectAi, copyOf, expect, standIn, test } from './story'

const told = { kind: 'person', name: 'Mara', field: 'past', text: 'Mara lost the ferry to the sea.', s: 'S1', q: 'Mara lost the ferry to the sea' }

test('the chat rewords a chapter when asked, and saves what it is told', async ({ page }) => {
  await connectAi(page)
  const asked = await standIn(page, job => {
    if (job.task === 'edit') return '{"p":"P1","to":"Mara tied up the boat.","why":"Simpler words.","kind":"craft"}\n{"done":true}'
    if (job.task === 'told') return JSON.stringify(told)
    if (job.task === 'compare') return JSON.stringify({ t: 'T1', verdict: 'detail', fields: { past: told.text }, c: 0.9 })
    return 'That happens before the storm.'
  })
  await bring(page, copyOf())
  await page.goto('/projects/harbour/write')
  const chat = page.getByRole('complementary', { name: 'HalfWriter' })
  if (!(await chat.isVisible())) await page.getByRole('button', { name: 'HalfWriter', exact: true }).click()
  const box = chat.getByRole('combobox', { name: 'Your question' })
  const say = async (text: string) => {
    await box.fill(text)
    await box.press('Enter')
  }

  await say('can you make the english little bit not use complex english words in this entire chaper')
  await expect(chat.getByText('1 change to look at. Nothing in your story has moved yet.')).toBeVisible()
  expect(asked.filter(j => j.task === 'chat')).toHaveLength(0)
  await chat.getByRole('button', { name: 'Use it' }).click()
  await expect(page.locator('[contenteditable="true"]').first()).toContainText('Mara tied up the boat.')

  await say('updates the story bible. Before all this Mara lost the ferry to the sea.')
  await expect(chat.getByText('That happens before the storm.')).toBeVisible()
  await expect(chat.getByRole('region', { name: 'For your Story Bible' })).toContainText('Mara lost the ferry to the sea.')
  await say('where')
  await expect(chat.getByText('It’s in your Story Bible, under Mara.')).toBeVisible()
  await chat.screenshot({ path: test.info().outputPath('chat.png') })
})
