import { expect, test } from '@playwright/test'
import { axe, watch } from './helpers.ts'

const PAGES = ['briefing', 'process', 'controls', 'vendors', 'plan', 'log']

for (const name of PAGES)
  for (const [lang, theme] of [['en', 'light'], ['de', 'dark']] as const)
    test(`${name}: clean, accessible and no sideways scroll (${lang}, ${theme})`, async ({ page }) => {
      const problems = watch(page)
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
      await page.goto(`/?lang=${lang}#${name}`)
      await expect(page.locator('h1')).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(over).toBeLessThanOrEqual(0)
      expect(await axe(page)).toEqual([])
      expect(problems).toEqual([])
    })
