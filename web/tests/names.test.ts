// Vendors and items as people write them, on the screen and in their questions.

import { expect, test } from 'vitest'
import { context } from '../src/answer/kit.ts'
import { trace } from '../src/answer/trace.ts'
import { itemParts } from '../src/data/items.ts'
import type { Filter } from '../src/engine/select.ts'
import type { Lang } from '../src/text/format.ts'
import { named } from '../src/text/names.ts'
import { understand } from '../src/question/understand.ts'
import { company } from './data.ts'

test.each<[Lang, string, string]>([
  ['en', 'vendorID_0197 has the most reworked items', 'Vendor 0197 has the most reworked items'],
  ['en', 'How is vendorID_0550 doing?', 'How is vendor 0550 doing?'],
  ['en', 'a single vendor, vendorID_0246', 'a single vendor, vendor 0246'],
  ['en', 'the vendor vendorID_0246', 'the vendor 0246'],
  ['en', 'at vendorID_0197, vendorID_0316 and vendorID_0555', 'at vendors 0197, 0316 and 0555'],
  ['en', 'That is all. vendorID_0197 and vendorID_0316 stand out.', 'That is all. Vendors 0197 and 0316 stand out.'],
  ['en', 'vendorID_0197 or vendorID_0316', 'Vendor 0197 or vendor 0316'],
  ['de', 'vendorID_0197 hat die meisten', 'Lieferant 0197 hat die meisten'],
  ['de', 'bei vendorID_0197, vendorID_0316 und vendorID_0555', 'bei den Lieferanten 0197, 0316 und 0555'],
  ['de', 'ohne vendorID_0197 und vendorID_0316', 'ohne die Lieferanten 0197 und 0316'],
  ['de', 'vendorID_0197 und vendorID_0316 fallen auf.', 'Die Lieferanten 0197 und 0316 fallen auf.'],
  ['de', 'beim Lieferanten vendorID_0550', 'beim Lieferanten 0550'],
])('%s: %s', (lang, code, words) => expect(named(code, lang)).toBe(words))

test('a name in the middle of a sentence starts with a small letter in English', () => {
  expect(named('vendorID_0550 first', 'en', false)).toBe('vendor 0550 first')
})

const { items } = company
test('an item is found by its order and number, however they are written', () => {
  const { order, no } = itemParts(items, 1234)
  for (const q of [`What happened to item ${no} of order ${order}?`, `Show me order ${order}, item ${no}`, `Was geschah mit Position ${no} der Bestellung ${order}?`, `Bestellung ${order} / ${no}`, `${order}_${no.padStart(5, '0')}`]) {
    const { plan } = understand(q, items)
    expect(plan.steps, q).toHaveLength(1)
    const step = plan.steps[0]
    expect(step.kind === 'item' && step.name.replace(/_0+/, '_'), q).toBe(`${order}_${no}`)
  }
})

test('every number says in a sentence what it counts', () => {
  const area: Filter = [{ by: 'area', is: ['Trading & End Products'] }]
  const says = (lang: Lang, ...q: [Parameters<typeof trace>[1]['measure'], Parameters<typeof trace>[1]['stat'], Filter?]) =>
    trace(context(items, company.sketch, company.facts, lang), { measure: q[0], stat: q[1], where: q[2] }).says
  expect(says('en', 'changed', 'count')).toBe('43,185 items had to be reworked.')
  expect(says('en', 'changed', 'share', area)).toBe('32.7% of Trading & End Products items had to be reworked.')
  expect(says('en', 'items', 'count', [{ check: 'any', not: true }])).toBe('There are 199,950 items without any problem.')
  expect(says('en', 'order_paid', 'median')).toBe('Half of the items took longer than 77 days from order to payment, the other half did not.')
  expect(says('de', 'order_paid', 'p90')).toMatch(/^90\s% der Positionen brauchten von der Bestellung bis zur Zahlung höchstens 126 Tage\.$/)
  expect(says('de', 'duties', 'count')).toBe('Bei 9.473 Positionen hat eine Person zwei Aufgaben erledigt, die in verschiedene Hände gehören.')
})
