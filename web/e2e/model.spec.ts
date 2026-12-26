// The language model: nothing is sent before the visitor agrees, everything it says is checked,
// and whatever goes wrong with it, the app still answers. e2e/server.ts plays the model.

import type { Page } from '@playwright/test'
import { ask, expect, field, headline, open, test } from './app.ts'

/** Requests to the model, as they leave the page. */
function sent(page: Page) {
  const list: { task: string; question: string; own?: string }[] = []
  page.on('request', (r) => r.url().endsWith('/api/ask') && list.push(r.postDataJSON() as { task: string; question: string; own?: string }))
  return list
}
const agree = (page: Page) => page.getByRole('button', { name: 'Yes, ask the AI' }).click()

test('questions the app knows never leave the device', async ({ page }) => {
  const list = sent(page)
  await open(page, '/')
  for (const q of ['Which vendors cause the most trouble?', 'How long does it take from order to payment?', 'What should we fix first?']) {
    await ask(page, q)
    await expect(page.locator('.asked')).toHaveText(q)
    await expect(headline(page)).toHaveText(/\d/)
  }
  expect(list).toEqual([])
})

test('the first new question waits for a yes, the next ones do not', async ({ page }) => {
  const list = sent(page)
  await open(page, '/')
  await ask(page, 'Which corner of this whole zoo should keep me awake at night?')
  await expect(page.locator('.may')).toContainText('Gemma 4, an open model from Google')
  expect(list).toEqual([])
  await agree(page)
  await expect(page.locator('.reading')).toContainText('Gemma 4 read this as: Share of items with a problem in each spend area')
  await expect(headline(page)).toContainText('78.1%')
  await ask(page, 'And which corner is the zebra of this zoo?')
  await expect(page.locator('.asked')).toContainText('zebra')
  await expect(page.locator('.reading')).toContainText('Gemma 4')
  expect(list.map((x) => x.task)).toEqual(['plan', 'plan'])

  // The way back does not ask the model again.
  await page.goBack()
  await expect(page.locator('.asked')).toContainText('awake')
  await expect(page.locator('.reading')).toContainText('Gemma 4')
  expect(list).toHaveLength(2)
})

/** The app understands every word of it, but it is not one it was tested with. */
const NEW = 'In the end, are the reworked items in Packaging more or less than in Sales?'

test('an answer the app is sure of goes along to be checked', async ({ page }) => {
  const list = sent(page)
  await open(page, '/')
  await ask(page, NEW)
  await agree(page)
  await expect(page.locator('.reading')).toHaveText('Gemma 4 read this as: Reworked items in Packaging and Sales')
  await expect(headline(page)).toContainText('15.8%')
  expect(list).toHaveLength(1)
  expect(list[0].own).toBe('Rework rate: 15.8% in Packaging and 12.2% in Sales.')
})

test('without the model, the answer to a new question says how it was read', async ({ page }) => {
  await open(page, '/')
  await ask(page, NEW)
  await page.getByRole('button', { name: 'Keep it on my device' }).click()
  await expect(page.locator('.reading')).toHaveText('Read as: Packaging and Sales compared: rework')
  await expect(headline(page)).toContainText('15.8%')
  await expect(page.getByRole('button', { name: /Ask Gemma 4/ })).toBeVisible()
})

test('a no is a no, and the app answers alone', async ({ page }) => {
  const list = sent(page)
  await open(page, '/')
  await ask(page, 'Which corner of this whole zoo should keep me awake at night?')
  await page.getByRole('button', { name: 'Keep it on my device' }).click()
  await expect(page.locator('.asked')).toContainText('zoo')
  await ask(page, 'Is this zoo purple on the inside?')
  await expect(page.locator('.asked')).toContainText('purple')
  await expect(page.locator('.may')).toHaveCount(0)
  expect(list).toEqual([])
  // A single question can still be sent by hand.
  await page.getByRole('button', { name: /Ask Gemma 4/ }).click()
  await expect(page.locator('.reading')).toContainText('Gemma 4')
  expect(list).toHaveLength(1)
})

test('a sentence with a number that is not in the data is left out', async ({ page }) => {
  await open(page, '/')
  await ask(page, 'What does your gut feeling say about these zebras?')
  await agree(page)
  const said = page.locator('.said')
  await expect(said).toContainText('one area needs a closer look')
  await expect(said).not.toContainText('93.7')
  await expect(said.locator('.note')).toContainText('One sentence was left out because its number is not in the data.')
  // The evidence stands below.
  await expect(page.locator('.part').first()).toContainText('51,696')
})

for (const [word, says] of [
  ['empty purse', 'has used up its free answers for today'],
  ['silence', 'did not answer'],
  ['gibberish', 'could not read this question either'],
] as const)
  test.describe(word, () => {
    test.use({ provokes: /api\/ask/ })
    test('the app says what happened and answers as well as it can', async ({ page }) => {
      await open(page, '/')
      await ask(page, `Do the zebras of ${word} have more rework in Packaging?`)
      await agree(page)
      await expect(page.locator('.doubt')).toContainText(says)
      await expect(headline(page)).toBeVisible()
    })
  })

test('nobody has to wait for a slow model', async ({ page }) => {
  await open(page, '/')
  await ask(page, 'Have patience with the zebras: is Packaging bad?')
  await agree(page)
  await expect(page.locator('.busy')).toContainText('needs a little longer', { timeout: 10_000 })
  await page.getByRole('button', { name: 'Show how the app understands it on its own' }).click()
  await expect(headline(page)).toBeVisible()
  await expect(page.locator('.busy')).toHaveCount(0)
})

test('another language while the model reads: it reads again', async ({ page }) => {
  const list = sent(page)
  await open(page, '/')
  await ask(page, 'Has the zoo patience with me today?')
  await agree(page)
  await page.getByRole('button', { name: 'DE, Deutsch' }).click()
  await expect.poll(() => list.length).toBe(2)
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
})

test('the switch in the privacy sheet turns the model off', async ({ page }) => {
  const list = sent(page)
  await open(page, '/#author')
  await page.getByRole('button', { name: 'Your questions and files' }).click()
  const toggle = page.getByRole('switch', { name: 'Gemma 4 may help with questions the app does not know' })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await page.keyboard.press('Escape')
  await ask(page, 'Which corner of this whole zoo should keep me awake at night?')
  await expect(page.locator('.asked')).toContainText('zoo')
  expect(list).toEqual([])
})

test('a link with a new question sends nothing by itself', async ({ page }) => {
  const list = sent(page)
  await open(page, `/#ask?q=${encodeURIComponent('Which corner of this whole zoo should keep me awake at night?')}`)
  await expect(page.locator('.asked')).toContainText('zoo')
  await expect(field(page)).toHaveValue('')
  await page.waitForTimeout(500)
  expect(list).toEqual([])
})
