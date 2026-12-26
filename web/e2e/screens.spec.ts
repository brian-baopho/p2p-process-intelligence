// Every screen in both languages, light and dark, on a computer and on a phone: it opens, nothing
// sticks out, and it can be used without seeing, with a keyboard and with weak eyes.

import { expect, fits, headline, noBarriers, open, test } from './app.ts'

const SCREENS = {
  opening: ['', /one in five/, /jeder fünfte/],
  where: ['#where', /has an address/, /hat eine Adresse/],
  why: ['#why', /./, /./],
  plan: ['#plan', /10,054/, /10\.054/],
  author: ['#author', /./, /./],
  ranking: ['#ask?q=Which%20vendors%20cause%20the%20most%20trouble%3F', /vendorID_0197/, /vendorID_0197/],
  time: ['#ask?q=How%20long%20does%20it%20take%20from%20order%20to%20payment%3F', /77 days/, /77/],
  letter: ['#ask?q=Write%20a%20short%20summary%20for%20the%20CFO', /./, /./],
  unknown: ['#ask?q=How%20much%20money%20could%20we%20save%3F', /./, /./],
} as const

for (const lang of ['en', 'de'] as const)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${lang}, ${theme}`, () => {
      test.use({ colorScheme: theme })
      for (const [name, [hash, en, de]] of Object.entries(SCREENS))
        test(name, async ({ page }) => {
          await open(page, `/?lang=${lang}${hash}`)
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
          await expect(page.locator('h1').first()).toHaveText(lang === 'de' ? de : en)
          await fits(page)
          await noBarriers(page)
        })

      test('a number and what is behind it', async ({ page }) => {
        await open(page, `/?lang=${lang}#where`)
        await page.locator('.text .num').first().click()
        await expect(page.locator('dialog tbody tr').first()).toBeVisible()
        await fits(page)
        await noBarriers(page)
      })

      test('files, questions and privacy', async ({ page }) => {
        await open(page, `/?lang=${lang}`)
        await page.locator('.clip').click()
        await expect(page.locator('dialog .samples li')).toHaveCount(3)
        await fits(page)
        await noBarriers(page)
        await page.keyboard.press('Escape')
        await page.locator('.top .solid').click()
        await page.locator('dialog .author button').click()
        await expect(page.locator('dialog [role=switch]')).toBeVisible()
        await fits(page)
        await noBarriers(page)
      })
    })

test('the first screen reads without any code', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, locale: 'de-DE' })
  const page = await context.newPage()
  await page.goto('/')
  await expect(headline(page)).toContainText('tanzt jeder fünfte aus der Reihe')
  await expect(page.locator('.top')).toContainText('Pho Duc Gia Bao')
  await context.close()
})
