import { AxeBuilder } from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

/** Every test is a visitor of its own, and fails when the browser reports an error it did not provoke. */
export const test = base.extend<{ provokes: RegExp | null; visitor: void }>({
  provokes: [null, { option: true }],
  visitor: [
    async ({ page, context, provokes }, use) => {
      const wrong: string[] = []
      page.on('pageerror', (e) => wrong.push(e.message))
      page.on('console', (m) => m.type() === 'error' && !provokes?.test(m.location().url) && wrong.push(`${m.text()} ${m.location().url}`))
      await context.setExtraHTTPHeaders({ 'x-forwarded-for': crypto.randomUUID() })
      await use()
      expect(wrong).toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

/** Opens an address and waits until the picture and the text are there. */
export async function open(page: Page, address: string) {
  await page.goto(address)
  await expect(page.locator('main[data-id]:not([data-id=""])')).toBeAttached()
  await expect(page.locator('.label, .author, .text h1, .text h2').first()).toBeVisible()
}

export const field = (page: Page) => page.locator('#ask')
export async function ask(page: Page, question: string) {
  await field(page).fill(question)
  await field(page).press('Enter')
}
export const headline = (page: Page) => page.locator('main h1')

export async function noBarriers(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}
/** Nothing is wider than the window. */
export async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
}
