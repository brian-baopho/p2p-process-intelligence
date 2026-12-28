// Takes the pictures for link previews and for the README from the app itself, so they always show
// what it really looks like. Needs ffmpeg.
//
//   npm run build && node scripts/pictures.ts

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from '@playwright/test'
import { createApp } from '../server/index.ts'
import { say } from '../src/answer/words.ts'
import { AUTHOR } from '../src/author.ts'

const web = fileURLToPath(new URL('..', import.meta.url))
const shots = mkdtempSync(join(tmpdir(), 'shots-'))
type Theme = 'light' | 'dark'

const server = createApp({ root: `${web}dist` }).listen(0)
const site = `http://localhost:${(server.address() as AddressInfo).port}/`

/** The picture stands still, because then every single dot is drawn. */
async function open(b: Browser, address: string, o: { width: number; height: number; scale?: number; theme?: Theme }): Promise<Page> {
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
      .head { padding-top: 32px !important }
      h1.opening { max-width: none; font-size: 44.5px !important; line-height: 1.12 !important; white-space: nowrap }
      .hole { margin: 2px 48px 18px !important }
      .label { max-width: none !important; white-space: nowrap; font-size: 22px !important }
      .label:has(small) b, .label small { display: inline !important; font-size: 22px !important }
      .label .num { display: none }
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

const keep = (from: string, name: string) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', from, '-c:v', 'libwebp', '-quality', '88', '-compression_level', '6', `${web}../docs/img/${name}.webp`])

/** A chapter of the story: headline, text and picture, without what stands above and below. */
async function chapter(b: Browser, id: string, theme: Theme, height: number) {
  const page = await open(b, `?lang=en#${id}`, { width: 1120, height, theme })
  const top = await page.locator('.top').boundingBox()
  const floor = await page.locator('.floor').boundingBox()
  const y = top!.y + top!.height
  const path = join(shots, `${id}-${theme}.png`)
  await page.screenshot({ path, clip: { x: 0, y, width: 1120, height: floor!.y - y } })
  keep(path, `${id}-${theme}`)
  await page.context().close()
}

/** The first screen, for browsers that cannot play the film of the README. */
async function still(b: Browser, theme: Theme) {
  const page = await open(b, '?lang=en', { width: 1200, height: 750, scale: 4 / 3, theme })
  const path = join(shots, `film-${theme}.png`)
  await page.screenshot({ path })
  keep(path, `film-${theme}`)
  await page.context().close()
}

/** Three things to try, each on a phone. */
const PHONES: Record<string, (page: Page) => Promise<void>> = {
  ask: async (page) => {
    await page.locator('#ask').fill('What helps more, less rework in Packaging or in Sales?')
    await page.keyboard.press('Enter')
    await page.locator('.asked').waitFor()
    await page.locator('#ask').blur()
  },
  number: async (page) => {
    await page.locator('main .num, main .text button').first().click()
    await page.locator('dialog .sheet-head').waitFor()
  },
  file: async (page) => {
    await page.locator('.clip').click()
    await page.locator('dialog .samples button').nth(2).click()
    await page.locator('.brand', { hasText: 'sap-ekbe' }).waitFor()
  },
}
async function phone(b: Browser, name: string, theme: Theme) {
  const page = await open(b, name === 'number' ? '?lang=en#where' : '?lang=en', { width: 390, height: 780, theme })
  await PHONES[name](page)
  await page.waitForTimeout(1500)
  const screen = (await page.screenshot()).toString('base64')
  // The frame of the phone, on a clear ground, so that it fits any page.
  const frame = await page.context().newPage()
  await frame.setViewportSize({ width: 422, height: 812 })
  await frame.setContent(`<body style="margin:0;background:none"><img src="data:image/png;base64,${screen}" style="display:block;margin:6px;width:390px;border:10px solid ${theme === 'dark' ? '#3a4150' : '#14161d'};border-radius:44px">`)
  await frame.locator('img').evaluate((x: HTMLImageElement) => x.decode())
  const path = join(shots, `${name}-${theme}.png`)
  await frame.screenshot({ path, omitBackground: true })
  keep(path, `${name}-${theme}`)
  await page.context().close()
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  await Promise.all([preview(browser, 'en'), preview(browser, 'de')])
  for (const theme of ['light', 'dark'] as const) {
    await Promise.all([chapter(browser, 'where', theme, 840), chapter(browser, 'why', theme, 860), chapter(browser, 'plan', theme, 880), still(browser, theme)])
    await Promise.all([chapter(browser, 'map', theme, 950), chapter(browser, 'board', theme, 1290), chapter(browser, 'powerbi', theme, 860)])
    await Promise.all(Object.keys(PHONES).map((name) => phone(browser, name, theme)))
  }
} finally {
  await browser.close()
  server.close()
  rmSync(shots, { recursive: true })
}
