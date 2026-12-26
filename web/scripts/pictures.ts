// Takes the pictures for link previews and for the README from the app itself, so they always show
// what it really looks like.
//
//   npm run build && node scripts/pictures.ts

import { mkdirSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from '@playwright/test'
import { createApp } from '../server/index.ts'
import { say } from '../src/answer/words.ts'
import { AUTHOR } from '../src/author.ts'

const web = fileURLToPath(new URL('..', import.meta.url))
const images = fileURLToPath(new URL('../../docs/images', import.meta.url))
mkdirSync(images, { recursive: true })

const server = createApp({ root: `${web}dist` }).listen(0)
const site = `http://localhost:${(server.address() as AddressInfo).port}/`

/** The picture stands still, because then every single dot is drawn. */
async function open(b: Browser, address: string, o: { width: number; height: number; scale?: number; theme?: 'light' | 'dark' }): Promise<Page> {
  const context = await b.newContext({
    viewport: { width: o.width, height: o.height },
    deviceScaleFactor: o.scale ?? 2,
    colorScheme: o.theme ?? 'light',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  await page.goto(site + address)
  await page.locator('.label').first().waitFor()
  await page.waitForTimeout(600)
  return page
}

/** LinkedIn, mail programs and chats show this at half its size or less, so the words have to be big. */
async function preview(b: Browser, lang: 'en' | 'de') {
  const page = await open(b, `?lang=${lang}`, { width: 1200, height: 630, scale: 1 })
  await page.addStyleTag({
    content: `
      .skip, .top, .story, .ask, .key { display: none !important }
      .head { padding-top: 34px !important }
      h1.opening { max-width: 720px; font-size: 56px !important; line-height: 1.06 !important }
      .hole { margin: 6px 48px 24px !important }
      .label { max-width: none !important; white-space: nowrap; font-size: 22px !important }
      .label:has(small) b, .label small { display: inline !important; font-size: 22px !important }
      .label .num { display: none }
      .label[data-id='changed'] { margin-top: 12px }
      .label[data-id='duties'] { margin: 14px 0 0 -52px }
      .label .ink { width: 14px !important; height: 14px !important }
      .floor { display: flex !important; justify-content: space-between; align-items: baseline; padding: 16px 48px 20px !important }
      .floor b { font-size: 34px }
      .floor span { font-size: 22px; color: var(--floor-soft) }
    `,
  })
  await page.evaluate(([name, study]) => {
    document.querySelector('.floor')!.insertAdjacentHTML('beforeend', `<b>${name}</b><span>${study}</span>`)
  }, [AUTHOR.name, say(AUTHOR.study, lang)])
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${web}public/preview-${lang}.png` })
  await page.context().close()
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  await Promise.all([preview(browser, 'en'), preview(browser, 'de')])
} finally {
  await browser.close()
  server.close()
}
