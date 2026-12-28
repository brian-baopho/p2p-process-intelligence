import { AxeBuilder } from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

/** Pictures that Playwright takes of WebKit leave out what the graphics card drew, although a visitor
    sees it. There the drawing is read from the canvas itself, which has to keep it for that. */
function keepDrawing() {
  const get = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, options?: object) => RenderingContext | null
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: object) {
    return get.call(this, kind, kind === 'webgl2' ? { ...options, preserveDrawingBuffer: true } : options)
  } as typeof HTMLCanvasElement.prototype.getContext
}

/** Every test is a visitor of its own, and fails when the browser reports an error it did not provoke. */
export const test = base.extend<{ provokes: RegExp | null; visitor: void }>({
  provokes: [null, { option: true }],
  visitor: [
    async ({ page, context, provokes, browserName }, use) => {
      if (browserName === 'webkit') await context.addInitScript(keepDrawing)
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

/** The share of the window that is covered with colourful dots, as they reach the screen. */
export async function dots(page: Page) {
  const own = page.context().browser()?.browserType().name() === 'webkit'
  const shot = own ? '' : (await page.screenshot({ animations: 'allow' })).toString('base64')
  return page.evaluate(async (data) => {
    const image = data ? await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))])) : document.querySelector<HTMLCanvasElement>('.stage canvas')!
    const canvas = new OffscreenCanvas(image.width, image.height)
    const g = canvas.getContext('2d')!
    g.drawImage(image, 0, 0)
    const d = g.getImageData(0, 0, image.width, image.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) n += +(Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 90)
    return n / (d.length / 4)
  }, shot)
}

export const field = (page: Page) => page.locator('#ask')
export async function ask(page: Page, question: string) {
  await field(page).fill(question)
  await field(page).press('Enter')
}
export const headline = (page: Page) => page.locator('main h1')

export async function noBarriers(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
  // What lies half under the question field only looks too small, so it is measured again in full view.
  const small = violations.findIndex((v) => v.id === 'target-size')
  if (small >= 0) {
    const [{ nodes }] = violations.splice(small, 1)
    for (const { target } of nodes) {
      await page.locator(target.join(' ')).focus()
      violations.push(...(await new AxeBuilder({ page }).include(target.join(' ')).withRules(['target-size']).analyze()).violations)
    }
  }
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}
/** Nothing is wider than the window, and no words in the picture touch other words or stick out. */
export async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  const wrong = await page.evaluate(() => {
    const range = document.createRange()
    const all = [...document.querySelectorAll('.label')].flatMap((l) => {
      range.selectNodeContents(l)
      const r = range.getBoundingClientRect()
      return r.width && getComputedStyle(l).visibility !== 'hidden' ? [{ text: l.textContent, r }] : []
    })
    return [
      ...all.filter((a) => a.r.left < 0 || a.r.right > innerWidth).map((a) => `${a.text} sticks out`),
      ...all.flatMap((a, k) => all.slice(k + 1).filter((b) => Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 2 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 4).map((b) => `${a.text} touches ${b.text}`)),
    ]
  })
  expect(wrong).toEqual([])
}
