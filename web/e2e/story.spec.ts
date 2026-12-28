// The first minutes: the app leads through the story on its own until a visitor takes over, and
// from any number the way goes down to the single item.

import { ask, dots, expect, field, headline, open, test } from './app.ts'

test.describe('with motion', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } })

  test('the first minute shows nothing but the story; the views come with the first touch', async ({ page }) => {
    await page.goto('/')
    await expect(headline(page)).toContainText('one in five')
    await expect(page.locator('.strip')).toHaveCount(0)
    await page.mouse.wheel(0, 1)
    await expect(page.locator('.strip a', { hasText: 'Process map' })).toBeVisible()
  })

  for (const lang of ['en', 'de'] as const)
    test(`the page that arrives first is the one that stays (${lang})`, async ({ page }) => {
      await page.goto(`/?lang=${lang}`)
      const before = await headline(page).textContent()
      await page.locator('h1').evaluate((h) => Object.assign(h, { mine: true }))
      await expect(page.locator('.label').first()).toBeVisible()
      expect(await headline(page).textContent()).toBe(before)
      // React took over the heading that was there instead of building a new one.
      expect(await page.locator('h1').evaluate((h) => 'mine' in h)).toBe(true)
    })

  // On a slow line the page stands long before its code: words typed meanwhile must not get lost.
  for (const [how, address] of [['takes over', '/'], ['replaces', '/#where']])
    test(`a question typed before the code arrived is answered (React ${how} the page)`, async ({ page }) => {
      let go = () => {}
      const wait = new Promise<void>((done) => (go = done))
      await page.route(/assets\/index-.*\.js/, async (route) => {
        await wait
        await route.continue()
      })
      await page.goto(address, { waitUntil: 'commit' })
      await field(page).pressSequentially('What should we fix first?')
      await expect(page.locator('.prompt')).toBeHidden()
      await field(page).press('Enter')
      go()
      await expect(page.locator('.asked')).toHaveText('What should we fix first?')
      await expect(headline(page)).toContainText(/\d/)
      await expect(field(page)).toHaveValue('')
    })

  test('it goes on by itself, and a key stops it', async ({ page }) => {
    test.slow()
    await page.goto('/')
    await expect(page).toHaveURL(/#where$/, { timeout: 40_000 })
    await expect(headline(page)).toContainText('has an address')
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(/#why$/)
    await expect(page.getByRole('button', { name: 'Play the story' })).toBeVisible()
  })
})

test.describe('between two pages', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } })
  test('the crowd flies to its new places', async ({ page }) => {
    await open(page, '/?render=cpu#why')
    await page.waitForTimeout(500)
    await page.keyboard.press('ArrowLeft')
    // A picture that jumps shows the old places and the new ones, and nothing in between.
    const pictures = await page.locator('canvas').evaluate(async (canvas: HTMLCanvasElement) => {
      const seen = new Set<number>()
      const until = performance.now() + 2500
      while (performance.now() < until) {
        await new Promise((r) => setTimeout(r, 60))
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
        let sum = 0
        for (let i = 0; i < data.length; i += 404) sum = (sum * 31 + data[i]) | 0
        seen.add(sum)
      }
      return seen.size
    })
    expect(pictures).toBeGreaterThan(4)
  })
})

test('scrolling on at the end of a page turns it, one page at a time', async ({ page }) => {
  await open(page, '/')
  await page.mouse.move(600, 400)
  // A trackpad sends many small steps for one movement.
  await page.locator('h1').evaluate((h) => {
    for (let k = 0; k < 40; k++) h.dispatchEvent(new WheelEvent('wheel', { deltaY: 30, bubbles: true }))
  })
  await expect(page).toHaveURL(/#where$/)
  await page.waitForTimeout(900)
  await expect(page).toHaveURL(/#where$/)
  await page.mouse.wheel(0, 200)
  await expect(page).toHaveURL(/#why$/)
  await page.waitForTimeout(900)
  await page.mouse.wheel(0, -200)
  await expect(page).toHaveURL(/#where$/)
})

test('steps, arrow keys and the back button', async ({ page }) => {
  await open(page, '/')
  await page.getByRole('link', { name: 'What to do' }).click()
  await expect(page).toHaveURL(/#plan$/)
  await expect(headline(page)).toContainText('10,053')
  await page.keyboard.press('ArrowLeft')
  await expect(page).toHaveURL(/#why$/)
  await page.goBack()
  await expect(headline(page)).toContainText('10,053')
  await page.goBack()
  await expect(headline(page)).toContainText('one in five')
})

test('a short question leans on the answer before, also after going back', async ({ page }) => {
  await open(page, '/')
  await page.getByRole('link', { name: 'Where', exact: true }).click()
  await expect(headline(page)).toContainText('Trading & End Products')
  await ask(page, 'Why?')
  await expect(headline(page)).toContainText('six vendors')
  await ask(page, 'How many items had a price change?')
  await expect(headline(page)).toContainText('11,208')
  await ask(page, 'How often?')
  await expect(headline(page)).toContainText('4.5%')
  await ask(page, 'How many invoices are older than the order?')
  await expect(headline(page)).toContainText('3,619')
  await page.goBack()
  await expect(headline(page)).toContainText('4.5%')
  await page.goBack()
  await expect(headline(page)).toContainText('11,208')
  await ask(page, 'Which vendor?')
  await expect(headline(page)).toContainText('1,282')
})

test('from a number to its definition, its query and one item', async ({ page }) => {
  await open(page, '/')
  const number = page.locator('.label[data-id=changed] .num')
  await expect(number).toHaveText('43,185')
  await number.click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText('43,185')
  await expect(sheet.locator('.lead')).toHaveText('43,185 items had to be reworked.')
  const row = sheet.locator('.rows details').first()
  const [, order, item] = (await row.locator('b').first().textContent())!.match(/(\d+) \/ (\d+)/)!
  // What was corrected and when is there at once, the whole history one tap further.
  await expect(row.locator('summary')).toContainText(/ordered on|on the day of the order|after the order/)
  await row.locator('summary').click()
  await expect(row.locator('.steps li').first()).toContainText('Ordered')
  await sheet.getByText('The query in SQL').click()
  await expect(sheet.locator('pre').first()).toBeVisible()
  await expect(sheet.locator('pre').first()).toContainText('select count(*)\nfrom fct_items\nwhere in_scope\n  and has_rework')
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(number).toBeFocused()

  await ask(page, `What happened to item ${item} of order ${order}?`)
  await expect(headline(page)).toContainText(`Item ${item} of order ${order}`)
  await page.locator('summary').first().click()
  await expect(page.locator('main tbody tr').first()).toBeVisible()
})

test('a dot is a real item', async ({ page }) => {
  await open(page, '/')
  const order = (await page.locator('.label[data-id=order]').boundingBox())!
  const goods = (await page.locator('.label[data-id=goods]').boundingBox())!
  // The line runs just above the names of the steps.
  await page.mouse.click((order.x + goods.x) / 2 + 200, order.y - 30)
  const card = page.locator('.item')
  await expect(card.locator('li').first()).toContainText(/\d{4}/)
  await expect(card).toContainText(/Vendor \d{4}/)
  await page.keyboard.press('Escape')
  await expect(card).toBeHidden()
})

test('measures are counted together, item by item', async ({ page }) => {
  await open(page, '/#plan')
  const left = page.locator('.whatif .left')
  const switches = page.locator('.whatif [role=switch]')
  await expect(left).toHaveText('41,643 of 51,696 stay out of line.')
  await expect(page.locator('.more')).toContainText('244 more than one by one')
  for (const k of [0, 1, 2]) await switches.nth(k).click()
  await expect(left).toContainText('51,696 items are out of line')
  await switches.nth(0).click()
  await expect(left).toContainText('46,505')
  await expect(headline(page)).toContainText('One change would bring')
  await expect(headline(page)).toContainText('5,191')
  // The number says how it was counted, with the statement that counts it in the database.
  await headline(page).locator('.num').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.locator('.sums')).toContainText('46,505')
  await expect(sheet.locator('.rows details')).not.toHaveCount(0)
  await expect(sheet.locator('pre').first()).toContainText('back_in_line')
  await page.keyboard.press('Escape')

  await page.locator('.own summary').click()
  await page.getByLabel('Problem').selectOption({ index: 0 })
  await page.getByLabel('Where').selectOption('area:Trading & End Products')
  await page.getByRole('button', { name: 'Work it out' }).click()
  await expect(switches).toHaveCount(4)
  await expect(left).not.toContainText('46,505')
  const after = Number((await left.textContent())!.split(' ')[0].replace(',', ''))
  expect(after).toBeGreaterThan(30_000)
  expect(after).toBeLessThan(46_505)
})

test('language, colours and the visitor’s choice of them stay', async ({ page }) => {
  await open(page, '/?lang=de#why')
  const german = await headline(page).textContent()
  await page.getByRole('button', { name: 'EN, English' }).click()
  await expect(headline(page)).not.toHaveText(german!)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByRole('button', { name: 'Switch between light and dark' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.goto('/#where')
  await expect(headline(page)).toContainText('has an address')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('everything can be reached with the keyboard', async ({ page }) => {
  await open(page, '/')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to the question field' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await page.keyboard.press('/')
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('who built this?')
  await page.keyboard.press('Enter')
  await expect(headline(page)).toContainText('Pho Duc Gia Bao')
})

test('the crowd comes back when the graphics card goes missing or refuses', async ({ page }) => {
  await open(page, '/?render=gpu#where')
  await expect.poll(() => dots(page)).toBeGreaterThan(0.05)
  // The first time on the card again, the second time without it. Firefox on GitHub has no card to lose.
  const card = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  for (const next of card ? ['webgl2', '2d'] : []) {
    await page.locator('.stage canvas').evaluate((c) => (c as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
    await expect.poll(() => page.locator('.stage canvas').evaluate((c, kind) => !!(c as HTMLCanvasElement).getContext(kind), next)).toBe(true)
    await expect.poll(() => dots(page)).toBeGreaterThan(0.05)
  }
  // A driver that cannot build the program.
  await page.addInitScript(() => (WebGL2RenderingContext.prototype.getProgramParameter = () => false))
  await open(page, '/?render=gpu&lang=en#where')
  await expect.poll(() => dots(page)).toBeGreaterThan(0.05)
})

test('without a graphics card only part of the crowd flies, but all of them arrive', async ({ page }) => {
  // With reduced motion the picture stands at once, with everybody in it.
  await open(page, '/?render=cpu#where')
  await expect.poll(() => dots(page)).toBeGreaterThan(0.05)
  const all = await dots(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await open(page, '/?lang=en&render=cpu#why')
  await page.keyboard.press('ArrowLeft')
  await expect(headline(page)).toContainText('has an address')
  await expect.poll(async () => Math.abs((await dots(page)) / all - 1), { timeout: 10_000 }).toBeLessThan(0.02)
})

test('without a graphics card the same picture is drawn another way', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext as (kind: string, options?: unknown) => RenderingContext | null
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      return kind.startsWith('webgl') ? null : real.call(this, kind, options)
    } as never
  })
  await open(page, '/#where')
  const dots = await page.locator('canvas').first().evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    let n = 0
    for (let i = 3; i < data.length; i += 4) n += +(data[i] > 0)
    return n / (data.length / 4)
  })
  expect(dots).toBeGreaterThan(0.1)
})

test.describe('when the data cannot be loaded', () => {
  test.use({ provokes: /core/ })
  test('the page says so', async ({ page }) => {
    await page.route(/core.*\.bin/, (r) => r.abort())
    await page.goto('/')
    await expect(page.getByRole('alert')).toContainText('could not be loaded')
  })
})

test('the action plan follows the switches, and they stay as they were left', async ({ page }) => {
  await open(page, '/#fix')
  await expect(headline(page)).toContainText('10,053')
  await page.locator('.whatif [role=switch]').first().click()
  await expect(headline(page)).toContainText('Two changes')
  const back = await headline(page).locator('.unseen').textContent()
  await page.locator('.strip a', { hasText: 'Action plan' }).click()
  await expect(page.locator('.letter')).toContainText(`Two changes together put ${back} of 51,696`)
  await page.locator('.strip a', { hasText: 'What would help' }).click()
  await expect(headline(page)).toContainText('Two changes')
  await expect(page.locator('.whatif [role=switch]').first()).toHaveAttribute('aria-checked', 'false')
})
