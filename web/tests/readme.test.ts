// The README quotes the app. Every number in it that is not in reports/metrics.json is counted
// again here, with the same functions the app uses.

import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { levers } from '../src/answer/causes.ts'
import { groups, rate, sameVendor, share, shareBy, span } from '../src/engine/measure.ts'
import { select } from '../src/engine/select.ts'
import { whatIf } from '../src/engine/whatif.ts'
import { company } from './data.ts'

// Line breaks and bold type do not matter, words and numbers do.
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').replace(/\*\*/g, '').replace(/\s+/g, ' ')
const { items } = company
const int = (n: number) => n.toLocaleString('en-US')
const pct = (n: number) => `${(100 * n).toFixed(1)}%`
const german = (s: string) => s.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.')).replace('%', ' %')

test('how much goes wrong, and where', () => {
  const area = [{ by: 'area' as const, is: ['Trading & End Products'] }]
  const all = pct(rate(share(items, 'problem')))
  const there = pct(rate(share(items, 'problem', select(items, area))))
  const elsewhere = pct(rate(share(items, 'problem', select(items, [{ ...area[0], not: true }]))))
  expect(readme).toContain(`Something does with ${all} of the items`)
  expect(readme).toContain(`it is ${there} of the items, everywhere else ${elsewhere}`)
  expect(readme).toContain(`geht bei ${german(there)} der Positionen etwas schief, sonst bei ${german(elsewhere)}`)
  // The areas are sorted by their share: nobody large is worse than the one the README names.
  const worst = shareBy(items, 'problem', groups(items, 'area')).filter((g) => g.items > 1000)
  expect(worst.sort((a, b) => rate(b) - rate(a))[0].name).toBe('Trading & End Products')
})

test('the longer the goods take, the more is corrected', () => {
  const bands = shareBy(items, 'changed', groups(items, 'wait'))
  const at = (from: number, to: number) => pct(rate(share(items, 'changed', select(items, [{ took: 'order_goods', days: [from, to] }]))))
  expect(bands.length).toBeGreaterThan(8)
  expect(readme).toContain(`${at(0, 7)} of the items delivered within a week, ${at(70, 91)} after ten to thirteen weeks`)
  expect(readme).toContain(`${german(at(0, 7))} bei Lieferung innerhalb einer Woche, ${german(at(70, 91))} nach zehn bis dreizehn Wochen`)
})

test('when corrections happen, and what they cost in time', () => {
  const corrected = (when: 'before' | 'after') => share(items, 'changed', select(items, [{ corrected: when }])).hit
  expect(readme).toContain(`${int(corrected('before'))} of the ${int(corrected('before') + corrected('after'))}`)
  const days = (area: string, changed: boolean) => span(items, 'order_paid', select(items, [{ by: 'area', is: [area] }, { check: 'changed', not: !changed }])).median
  const trading = 'Trading & End Products'
  expect(readme).toContain(`longer there: ${days(trading, true).toFixed(0)} days from order to payment, any other ${days(trading, false).toFixed(0)}.`)
  // Most of that gap is which vendors deliver there.
  const side = (changed: boolean) => select(items, [{ by: 'area', is: [trading] }, { check: 'changed', not: !changed }])
  expect(readme).toContain(`at one and the same vendor the gap is about ${sameVendor(items, 'order_paid', side(true), side(false)).gap.toFixed(0)} days`)
  for (const area of ['Packaging', 'Sales', 'Additives']) {
    const gap = days(area, true) - days(area, false)
    expect(gap).toBeGreaterThan(0)
    expect(gap).toBeLessThan(3.05)
  }
})

test('what the first measures would bring', () => {
  const plan = whatIf(items, levers(items))
  const metrics = readFileSync(new URL('../../docs/METRICS.md', import.meta.url), 'utf8')
  expect(metrics).toContain(`${plan.alone.map(int).join(' + ')} one by one, ${int(plan.back)} together`)
  expect(metrics).toContain(`${int(plan.before)} of ${int(items.n)} items, ${pct(plan.before / items.n)}`)
  expect(readme).toContain(`would bring ${int(plan.back)} of ${int(plan.before)} items back in line`)
  expect(readme).toContain(`brächten ${german(int(plan.back))} Positionen zurück in die Reihe`)
})
