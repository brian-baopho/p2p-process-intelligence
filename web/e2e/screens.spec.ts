// Every screen in both languages, light and dark, on a computer and on a phone: it opens, nothing
// sticks out, and it can be used without seeing, with a keyboard and with weak eyes.

import { dots, expect, fits, headline, noBarriers, open, test } from './app.ts'

const SCREENS = {
  opening: { en: ['', /one in five/], de: ['', /jeder fünfte/] },
  where: { en: ['#where', /has an address/], de: ['#where', /hat eine Adresse/] },
  why: { en: ['#why', /The longer/], de: ['#why', /Je länger/] },
  plan: { en: ['#plan', /10,053/], de: ['#plan', /10\.053/] },
  author: { en: ['#author', /built by one person/], de: ['#author', /gebaut von einer Person/] },
  map: { en: ['#map', /four steps/], de: ['#map', /vier Schritte/] },
  paths: { en: ['#paths', /7,415 different paths/], de: ['#paths', /7\.415 verschiedene Wege/] },
  waiting: { en: ['#waiting', /longest for the payment/], de: ['#waiting', /warten die Positionen auf die Zahlung/] },
  heatmap: { en: ['#matrix', /One corner stands out/], de: ['#matrix', /Eine Ecke fällt auf/] },
  course: { en: ['#months', /It got better/], de: ['#months', /Besser geworden/] },
  vendors: { en: ['#vendors', /One vendor stands out/], de: ['#vendors', /Ein Lieferant ragt heraus/] },
  changes: { en: ['#changes', /mostly the quantity/], de: ['#changes', /ändert sich die Menge/] },
  blocks: { en: ['#blocks', /14 days longer/], de: ['#blocks', /14 Tage länger/] },
  duties: { en: ['#duties', /order and receive/], de: ['#duties', /Bestellen und Ware annehmen/] },
  calls: { en: ['#calls', /Three calls/], de: ['#calls', /Drei Anrufe/] },
  profile: { en: ['#calls?open=vendorID_0550&draft=mail', /vendor 0550/i], de: ['#calls?open=vendorID_0550&draft=mail', /Lieferant 0550/] },
  actions: { en: ['#actions', /19%/], de: ['#actions', /19\s%/] },
  board: { en: ['#board', /one in five/], de: ['#board', /jede fünfte/] },
  powerbi: { en: ['#powerbi', /in Power BI/], de: ['#powerbi', /in Power BI/] },
  narrowed: { en: ['#board?area=Packaging&month=2018-03', /one in six/], de: ['#board?area=Packaging&month=2018-03', /jede sechste/] },
  ranking: { en: ['Which vendors cause the most trouble?', /Vendor 0197 has/], de: ['Welche Lieferanten machen die meisten Probleme?', /Lieferant 0197 hat/] },
  time: { en: ['How long does it take from order to payment?', /77 days/], de: ['Wie lange dauert es von der Bestellung bis zur Zahlung?', /77 Tage/] },
  months: { en: ['Has rework improved over the year?', /19\.5%/], de: ['Hat sich die Nacharbeit im Laufe des Jahres verbessert?', /19,5\s%/] },
  days: { en: ['On which weekday are the most orders placed?', /Tuesday/], de: ['An welchem Wochentag wird am meisten bestellt?', /Dienstag/] },
  letter: { en: ['Write a short summary for the CFO', /summary/], de: ['Schreib eine kurze Zusammenfassung für die Geschäftsführung', /Zusammenfassung/] },
  unknown: { en: ['How much money could we save?', /cannot tell/], de: ['Wie viel Geld könnten wir sparen?', /lässt sich das nicht sagen/] },
} as const

for (const lang of ['en', 'de'] as const)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${lang}, ${theme}`, () => {
      test.use({ colorScheme: theme })
      for (const [name, by] of Object.entries(SCREENS)) {
        const [what, says] = by[lang]
        test(name, async ({ page }) => {
          await open(page, `/?lang=${lang}${!what || what.startsWith('#') ? what : `#ask?q=${encodeURIComponent(what)}`}`)
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
          await expect(page.locator('h1').first()).toHaveText(says)
          // The codes of the data are for queries, not for readers.
          expect(await page.locator('main').innerText()).not.toMatch(/vendorID_|\d{10}_\d/)
          await expect(page.locator('.source').filter({ visible: true })).toHaveText(/BPI Challenge 2019, CC BY 4\.0/)
          await fits(page)
          await noBarriers(page)
          // On the paths nobody wears a colour.
          await page.locator('.stage').evaluate((x) => x.scrollIntoView({ block: 'center' }))
          if (name !== 'paths' && (!what || what.startsWith('#'))) await expect.poll(() => dots(page)).toBeGreaterThan(0.002)
        })
      }

      test('a number and what is behind it', async ({ page }) => {
        await open(page, `/?lang=${lang}#where`)
        await page.locator('.text .num').first().click()
        await expect(page.locator('dialog .rows details').first()).toBeVisible()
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

test('nobody who moves with the Tab key loses sight of where they are', async ({ page }) => {
  await open(page, `/#ask?q=${encodeURIComponent('Why is rework so high in Trading & End Products and what would happen if we fixed it?')}`)
  await expect(page.locator('.next a').first()).toBeAttached()
  const hidden = await page.evaluate(async () => {
    const lost: string[] = []
    const all = [...document.querySelectorAll<HTMLElement>('main a, main button, main summary')].filter((e) => e.checkVisibility())
    for (const e of all) {
      e.focus()
      await new Promise(requestAnimationFrame)
      const r = e.getClientRects()[0]
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      if (!top || !(e.contains(top) || top.contains(e))) lost.push(e.textContent!.trim())
    }
    return { count: all.length, lost }
  })
  expect(hidden.count).toBeGreaterThan(8)
  expect(hidden.lost).toEqual([])
})

test('a swipe upwards at the end of a page leads to the next one', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'only for touch screens')
  await open(page, '/')
  const swipe = (dy: number) =>
    page.locator('h1').evaluate((h, dy) => {
      // Safari does not let a page make touches of its own, so these are plain events that carry one.
      const touch = (kind: string, clientY: number) => {
        const at = [{ identifier: 1, target: h, clientX: 100, clientY }]
        h.dispatchEvent(Object.assign(new Event(kind, { bubbles: true }), { touches: kind === 'touchend' ? [] : at, changedTouches: at }))
      }
      touch('touchstart', 400)
      touch('touchend', 400 + dy)
    }, dy)
  await swipe(120)
  await expect(headline(page)).toContainText('one in five')
  await swipe(-120)
  await expect(page).toHaveURL(/#where$/)
  // This page is longer than the screen, so it has to be read to its end first.
  await swipe(-120)
  await expect(page).toHaveURL(/#where$/)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await swipe(-120)
  await expect(page).toHaveURL(/#why$/)
})

test('the first screen reads without any code', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, locale: 'de-DE' })
  const page = await context.newPage()
  await page.goto('/')
  await expect(headline(page)).toContainText('tanzt jeder fünfte aus der Reihe')
  await expect(page.locator('.top')).toContainText('Pho Duc Gia Bao')
  await context.close()
})

test('on narrow phones the words in the picture keep apart too', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'only for phones')
  for (const width of [393, 390, 375, 360]) {
    await page.setViewportSize({ width, height: 780 })
    for (const lang of ['en', 'de'])
      for (const at of ['where', 'why']) {
        await open(page, `/?lang=${lang}#${at}`)
        await fits(page)
      }
  }
})

test('the words keep apart on a computer that draws letters a little wider', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'only for phones')
  for (const at of ['map', 'board', 'waiting', 'where', 'matrix', 'calls', 'changes', 'powerbi', 'paths', 'months', 'vendors', 'blocks', 'duties']) {
    await open(page, `/?lang=de#${at}`)
    await page.addStyleTag({ content: 'body { letter-spacing: 0.2px }' })
    await page.evaluate(() => new Promise((done) => setTimeout(done, 300)))
    await fits(page)
  }
})

test('on phones no word is tiny and every link is easy to hit', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'only for phones')
  for (const at of ['', 'where', 'months', 'vendor=0197', 'fix', 'actions', 'powerbi', 'author']) {
    await open(page, `/?lang=de#${at}`)
    const wrong = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('body *')].flatMap((e) => {
        const r = e.getBoundingClientRect()
        if (r.width < 2 || r.height < 2 || getComputedStyle(e).visibility === 'hidden') return []
        const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
        const small = own && parseFloat(getComputedStyle(e).fontSize) < 12 ? [`${e.textContent} is tiny`] : []
        // The area around a link counts too: it is laid over the lines above and below.
        const more = parseFloat(getComputedStyle(e, '::after').height) || 0
        const flat = e.matches('a, button, summary, input') && Math.max(r.height, more) < 24 ? [`${e.textContent} is ${r.height} px high`] : []
        return [...small, ...flat]
      }),
    )
    expect(wrong, at).toEqual([])
  }
})

test('on a wide screen a ranking fills the picture instead of stopping at five', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'only for large screens')
  await page.setViewportSize({ width: 1920, height: 1080 })
  await open(page, `/#ask?q=${encodeURIComponent('Which vendors cause the most trouble?')}`)
  await expect.poll(() => page.locator('.label:visible', { hasText: /^Vendor \d{4}$/ }).count()).toBeGreaterThanOrEqual(10)
  await fits(page)
})

test('on phones no headline hides under the picture', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'only for phones')
  for (const at of ['fix', 'actions', 'powerbi', 'calls?open=vendorID_0197', 'ask?q=Which vendors cause the most trouble%3F']) {
    await open(page, `/?lang=de#${at}`)
    await expect(headline(page)).toBeVisible()
    const [words, picture] = [await headline(page).boundingBox(), await page.locator('.stage').boundingBox()]
    expect(words!.y + words!.height <= picture!.y + 1 || words!.y >= picture!.y + picture!.height - 1, at).toBe(true)
  }
})
