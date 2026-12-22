import { expect, test } from '@playwright/test'
import { axe, watch } from './helpers.ts'

test('the question box answers, follows up and opens the right view', async ({ page }) => {
  const problems = watch(page)
  await page.goto('/?lang=en')
  await page.locator('.ask-open').click()
  const box = page.locator('.ask-form input')
  await expect(box).toBeFocused()
  await box.fill('How much rework do we have?')
  await box.press('Enter')
  await expect(page.locator('dialog[open]')).toContainText('17.2%')
  await box.fill('and in Packaging?')
  await box.press('Enter')
  await expect(page.locator('dialog[open]')).toContainText('15.8%')
  expect(await axe(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.locator('.ask-open')).toBeFocused()
  expect(problems).toEqual([])
})

test('filters live in the address and survive a reload', async ({ page }) => {
  await page.goto('/?lang=en#controls')
  await page.locator('.drop-button').first().click()
  await page.getByRole('checkbox', { name: /Packaging/ }).check()
  await expect(page).toHaveURL(/area=Packaging/)
  await page.reload()
  await expect(page.locator('main')).toContainText('109,194 items')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(page.locator('main')).toContainText('251,646 items')
})

test('a finding opens the same months it was counted in', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.getByRole('button', { name: 'Show in Controls' }).first().click()
  await expect(page).toHaveURL(/#controls\?.*from=2018-01/)
  await expect(page.locator('main')).toContainText('36.9%')
})

test('an answer opens the page with the same numbers', async ({ page }) => {
  await page.goto('/?lang=en#briefing?area=Packaging')
  await page.locator('.ask-open').click()
  await page.locator('.ask-form input').fill('Where does the rework come from?')
  await page.keyboard.press('Enter')
  const extra = await page.locator('dialog[open] .answer .bars b, dialog[open] .answer .bars text, dialog[open] .answer').first().innerText()
  await page.getByRole('button', { name: /Open Controls|Controls/ }).last().click()
  await expect(page).toHaveURL(/#controls\?.*from=2018-01&to=2018-08/)
  await expect(page).not.toHaveURL(/area=/)
  const top = (await page.locator('main').innerText()).match(/\+([\d,]+)/)![1]
  expect(extra).toContain(top)
})

test('a language choice beats the link it came with', async ({ page }) => {
  await page.goto('/?lang=de')
  await page.getByRole('button', { name: 'EN, show in English' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})

test('a number explains itself', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('.kpi').nth(1).click()
  await expect(page.locator('dialog[open]')).toContainText('43,185')
  expect(await axe(page)).toEqual([])
})

test('the tour walks through the real pages', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.getByRole('button', { name: /60-second/ }).click()
  const next = page.locator('.story .primary')
  for (const hash of ['briefing', 'briefing', 'process', 'vendors', 'plan']) {
    await expect(page).toHaveURL(new RegExp(`(#${hash}|/\\?lang=en#?$)`))
    expect(await axe(page)).toEqual([])
    await next.click()
  }
  await expect(page.locator('.story')).toHaveCount(0)
})

test('your own log: sample in, findings out, nothing uploaded', async ({ page }) => {
  const problems = watch(page)
  const sent: string[] = []
  page.on('request', (r) => r.method() !== 'GET' && sent.push(r.url()))
  await page.goto('/?lang=en#log')
  await page.getByRole('button', { name: /sample/ }).click()
  const go = page.locator('.mapping button[type=submit]')
  await expect(go).toBeEnabled()
  expect(await axe(page)).toEqual([])
  await go.click()
  await expect(page.locator('.own-banner')).toBeVisible()
  await expect(page.locator('main')).toContainText('2,600 items')
  for (const p of ['Process', 'Controls', 'Vendors', 'Plan']) {
    await page.getByRole('navigation').getByRole('link', { name: p, exact: true }).click()
    await expect(page.locator('h1')).toBeVisible()
    expect(await axe(page)).toEqual([])
  }
  await page.locator('.own-banner button').click()
  await expect(page.locator('.own-banner')).toHaveCount(0)
  expect(sent).toEqual([])
  expect(problems).toEqual([])
})

test('a file that is no event log gets a helpful message', async ({ page }) => {
  await page.goto('/?lang=en#log')
  await page.locator('input[type=file]').setInputFiles({ name: 'notes.csv', mimeType: 'text/csv', buffer: Buffer.from('hello\n') })
  await expect(page.getByRole('alert')).toBeVisible()
})

test('Claude mode runs the tools here and flags a figure it cannot trace', async ({ page }) => {
  const bodies: { messages: unknown[] }[] = []
  const reply = (content: unknown[], stop_reason: string) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'm', content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } })
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  await page.route('https://api.anthropic.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (r.url().includes('/v1/models')) return route.fulfill({ headers: cors, json: { data: [{ id: 'claude-opus-test', type: 'model', display_name: 'Test', created_at: '2026-01-01T00:00:00Z' }], has_more: false, first_id: null, last_id: null } })
    bodies.push(r.postDataJSON())
    const json =
      bodies.length === 1
        ? reply([{ type: 'tool_use', id: 'tu_1', name: 'get_overview', input: {} }], 'tool_use')
        : reply([{ type: 'text', text: 'Rework touches 17.2% of items. It costs 987,654 hours.' }], 'end_turn')
    return route.fulfill({ headers: cors, json })
  })
  await page.goto('/?lang=en')
  await page.locator('.ask-open').click()
  await page.getByRole('button', { name: /Use Claude/ }).click()
  await page.locator('.connect input').fill('sk-ant-test')
  await page.locator('.connect button[type=submit], .connect .primary').first().click()
  await expect(page.locator('.ask-foot')).toContainText('Claude is on')
  const box = page.locator('.ask-form input')
  await box.fill('Tell me about rework')
  await box.press('Enter')
  const panel = page.locator('dialog[open]')
  await expect(panel).toContainText('Rework touches 17.2% of items')
  await expect(panel).toContainText(/987,654/)
  await expect(panel.locator('.note.bad').first()).toBeVisible()
  expect(bodies).toHaveLength(2)
  expect(JSON.stringify(bodies[1].messages)).toContain('tool_result')
  // The key is never written to storage.
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('sk-ant')
})
