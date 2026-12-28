// A visitor's own file: dropped, pasted or picked, understood without questions where possible,
// and never sent anywhere.

import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { ask, expect, headline, open, test } from './app.ts'

const sample = (name: string) => new URL(`../public/samples/${name}`, import.meta.url)

/** Lets files fall on the page, as a mouse would. */
async function drop(page: Page, name: string, body: Buffer) {
  await page.evaluate(
    ([name, bytes]) => {
      const data = new DataTransfer()
      data.items.add(new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], name))
      for (const kind of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: data }))
    },
    [name, body.toString('base64')] as const,
  )
}
/** Addresses the page asks for from now on. */
function watch(page: Page) {
  const asked: string[] = []
  page.on('request', (r) => asked.push(`${r.method()} ${r.url()}`))
  return asked
}

for (const [name, lang, says] of [
  ['bestellungen.xlsx', 'de', /8\.257 Bestellpositionen/],
  ['event-log.csv', 'en', /1,217 ordered items in event-log\.csv/],
  ['sap-ekbe.xlsx', 'de', /3\.546 Bestellpositionen/],
] as const)
  test(`dropping ${name} shows its process at once`, async ({ page }) => {
    await open(page, `/?lang=${lang}`)
    await expect(page.locator('main')).toContainText('251')
    const asked = watch(page)
    await drop(page, name, readFileSync(sample(name)))
    await expect(page.locator('.brand')).toContainText(name)
    await expect(page.locator('main')).toContainText(says)
    await expect(page.locator('main')).not.toContainText('251.646')
    await ask(page, lang === 'de' ? 'Welche Lieferanten machen die meisten Probleme?' : 'Which vendors cause the most trouble?')
    await expect(headline(page)).toContainText(/(?:Vendor|Lieferant) \d{4}/)
    // An open question would go to the language model, but never while a file is open.
    await ask(page, lang === 'de' ? 'Würden Sie diesem Prozess vertrauen?' : 'Would you trust this process?')
    await expect(page.locator('.may')).toHaveCount(0)
    expect(asked.filter((x) => !/^GET \S+\/(?:assets|samples)\//.test(x) && !/blob:/.test(x))).toEqual([])

    await page.locator('.brand button').click()
    await expect(headline(page)).toContainText(lang === 'de' ? 'jeder fünfte' : 'one in five')
  })

test('a table copied from Excel can be pasted', async ({ page }) => {
  await open(page, '/')
  const rows = [
    ['PO number', 'Item', 'Vendor', 'Order date', 'Goods receipt', 'Invoice date', 'Paid on'],
    ...Array.from({ length: 40 }, (_, k) => [`45000${100 + k}`, '10', k % 2 ? 'Miller Ltd' : 'Baker Inc', `2024-03-${String(1 + (k % 20)).padStart(2, '0')}`, `2024-04-${String(1 + (k % 20)).padStart(2, '0')}`, k % 10 ? '2024-04-25' : '2024-02-20', '2024-05-30']),
  ]
  // Really copied, and pasted with the keyboard: not every browser lets a script fill the clipboard.
  await page.evaluate((text) => {
    const field = Object.assign(document.createElement('textarea'), { id: 'elsewhere', value: text })
    document.body.append(field)
    field.select()
  }, rows.map((r) => r.join('\t')).join('\n'))
  await page.keyboard.press('ControlOrMeta+c')
  await page.evaluate(() => document.querySelector('#elsewhere')!.remove())
  await page.keyboard.press('ControlOrMeta+v')
  await expect(page.locator('.brand')).toContainText('Pasted table')
  await ask(page, 'How many invoices came before the order?')
  await expect(headline(page)).toContainText('4')
})

test('the app asks only what it cannot know', async ({ page }) => {
  await open(page, '/')
  // Two columns could be the order date, and nothing in them says which.
  const rows = ['Document;Vendor;Date 1;Date 2;Goods receipt;Invoice date;Payment date', ...Array.from({ length: 30 }, (_, k) => `4500${200 + k};V${k % 4};0${1 + (k % 9)}.03.2024;0${1 + (k % 9)}.03.2024;1${k % 9}.04.2024;2${k % 9}.04.2024;1${k % 9}.05.2024`)]
  await drop(page, 'unclear.csv', Buffer.from(rows.join('\n')))
  const sheet = page.getByRole('dialog')
  await expect(sheet.locator('fieldset').first()).toBeVisible()
  await sheet.getByRole('button', { name: 'Show my process' }).click()
  await expect(page.locator('.brand')).toContainText('unclear.csv')
})

test('columns can be changed by hand', async ({ page }) => {
  await open(page, '/')
  await drop(page, 'event-log.csv', readFileSync(sample('event-log.csv')))
  await expect(page.locator('.brand')).toContainText('event-log.csv')
  await page.locator('.clip').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.locator('.columns dt').first()).toBeVisible()
  await sheet.locator('summary').click()
  await sheet.locator('.mapping select').nth(1).waitFor()
  await sheet.getByRole('button', { name: 'Read again' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.locator('.brand')).toContainText('event-log.csv')
})

for (const [name, body, says] of [
  ['report.pdf', '%PDF-1.7 something', /This is a PDF/],
  ['empty.csv', '', /empty/],
  ['shopping.csv', 'milk,2\nbread,1\n', /./],
] as const)
  test(`${name} is refused with a reason`, async ({ page }) => {
    await open(page, '/')
    await drop(page, name, Buffer.from(body))
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(says)
    await page.keyboard.press('Escape')
    await expect(headline(page)).toContainText('one in five')
  })
