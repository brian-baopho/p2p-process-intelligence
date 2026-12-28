// Links that have already been sent to people: those of version 2 lead to the same content, in the
// language they ask for.

import { expect, headline, open, test } from './app.ts'

const OLD: [string, RegExp][] = [
  ['/', /one in five/],
  ['/?lang=de', /jeder fünfte/],
  ['/#briefing', /one in five/],
  ['/?lang=de#process', /77/],
  ['/#process', /77 days/],
  ['/#process?area=Packaging&from=2018-03&to=2018-05', /30,009 items/],
  ['/#vendors', /Vendor 0197/],
  ['/?lang=de#vendors', /Lieferant 0197/],
  ['/#vendors?vendor=vendorID_0550', /Overall, vendor 0550/],
  ['/#controls', /Packaging|Trading/],
  ['/#controls?issue=sod', /./],
  ['/?lang=de#controls?issue=paid_before_gr&flow=3-way%2C+invoice+after+GR', /./],
  ['/#plan', /10,053/],
  ['/index.html?lang=de#plan', /10\.053/],
  ['/old/address?lang=de#vendors', /Lieferant 0197/],
]
for (const [address, says] of OLD)
  test(address, async ({ page }) => {
    await open(page, address)
    await expect(page.locator('main')).toContainText(says)
    await expect(page.locator('html')).toHaveAttribute('lang', address.includes('lang=de') ? 'de' : 'en')
  })

for (const address of ['/#log', '/?lang=de#log'])
  test(`${address} opens the visitor’s own file`, async ({ page }) => {
    await open(page, address)
    await expect(page.locator('dialog .samples')).toBeVisible()
  })

test('a question has a link of its own', async ({ page, context }) => {
  await open(page, '/')
  await page.locator('#ask').fill('Which spend area takes the longest?')
  await page.locator('#ask').press('Enter')
  await expect(page).toHaveURL(/#ask\?q=/)
  const said = await headline(page).textContent()
  const other = await context.newPage()
  await other.goto(page.url())
  await expect(headline(other)).toHaveText(said!)
})
