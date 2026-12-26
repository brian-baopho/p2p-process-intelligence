// The three sample files are cut out of the public log (python -m p2p.samples), so reading them
// has to give what dbt says about the same items.

import { describe, expect, test } from 'vitest'
import { BIT, CHECKS, itemName, PAID, RULE_SHIFT, type Check, type Items } from '../../src/data/items.ts'
import { company, file as load } from '../data.ts'
import { daysOf, nameOf, openAll, pathOf, tablesOf } from './make.ts'

const all = company.items
const at = new Map(Array.from({ length: all.n }, (_, i) => [itemName(all, i), i]))
const sample = (name: string) => new File([load(`../public/samples/${name}`)], name)

interface Compared {
  /** Items with the check in both, only in the file, only in dbt. */
  checks: Record<Check, [both: number, onlyFile: number, onlyDbt: number]>
  /** Days, paid or not, vendor and area that differ. */
  different: Record<string, number>
}

function compare(items: Items): Compared {
  const checks = Object.fromEntries(CHECKS.map((c) => [c, [0, 0, 0]])) as unknown as Compared['checks']
  const different: Record<string, number> = {}
  const count = (what: string, no: boolean) => (different[what] = (different[what] ?? 0) + +no)
  for (let i = 0; i < items.n; i++) {
    const j = at.get(itemName(items, i))!
    for (const c of CHECKS) {
      const [mine, dbt] = [items.bits[i] & BIT[c], all.bits[j] & BIT[c]]
      if (mine || dbt) checks[c][mine && dbt ? 0 : mine ? 1 : 2]++
    }
    // The file never names a rule that dbt does not.
    count('rule', ((items.bits[i] >> RULE_SHIFT) & ~(all.bits[j] >> RULE_SHIFT)) !== 0)
    count('paid', (items.bits[i] & PAID) !== (all.bits[j] & PAID))
    const [mine, dbt] = [daysOf(items, i), daysOf(all, j)]
    ;['ordered', 'goods', 'bill', 'booked', 'paidDay'].forEach((d, k) => count(d, mine[k] !== dbt[k]))
    count('vendor', nameOf(items, 'vendor', i) !== nameOf(all, 'vendor', j))
    count('area', nameOf(items, 'area', i) !== nameOf(all, 'area', j))
    count('flow', nameOf(items, 'flow', i) !== nameOf(all, 'flow', j))
  }
  return { checks, different }
}
const NONE = { rule: 0, paid: 0, ordered: 0, goods: 0, bill: 0, booked: 0, paidDay: 0, vendor: 0, area: 0, flow: 0 }

describe('sample files', () => {
  test.each(['event-log.csv', 'bestellungen.xlsx', 'sap-ekbe.xlsx'])('%s is small and has neutral names', async (name) => {
    expect(sample(name).size).toBeLessThan(350 * 1024)
    const [table, ...more] = await tablesOf(sample(name))
    expect(more).toEqual([])
    const texts = new Set(table.rows.flat())
    expect([...texts].filter((t) => /user_|batch_|^none$/i.test(t))).toEqual([])
    expect(texts.has('P01') || texts.has('P001')).toBe(true)
  })

  test('event log: everything as in dbt', async () => {
    const { items, inspection, notes } = await openAll([sample('event-log.csv')])
    expect([inspection.kind, inspection.questions, notes]).toEqual(['log', [], []])
    expect(items.checks).toEqual([...CHECKS])
    const { checks, different } = compare(items)
    expect(different).toEqual(NONE)
    expect(checks).toEqual({ changed: [66, 0, 0], early: [153, 0, 0], duties: [54, 0, 0], prepaid: [7, 0, 0] })
    // The company's paths are those of one item each, with its repeated steps.
    for (let i = 0; i < items.n; i++) expect(pathOf(items, i)).toEqual(pathOf(all, at.get(itemName(items, i))).filter((s, k, path) => s !== path[k - 1]))
  })

  test('list of order items: only duties that the list cannot show are missing', async () => {
    const { items, inspection, notes } = await openAll([sample('bestellungen.xlsx')])
    expect([inspection.kind, inspection.questions, notes]).toEqual(['items', [], []])
    expect(items.checks).toEqual([...CHECKS])
    const { checks, different } = compare(items)
    expect(different).toEqual(NONE)
    // Who lifted a payment block is not in the list, nor is a second person for the same step.
    expect(checks).toEqual({ changed: [742, 0, 0], early: [129, 0, 0], duties: [222, 0, 136], prepaid: [65, 0, 0] })
  })

  test('SAP order history: no payments, and only changes that were posted', async () => {
    const { items, inspection, notes } = await openAll([sample('sap-ekbe.xlsx')])
    expect([inspection.kind, inspection.questions]).toEqual(['history', []])
    expect(items.checks).toEqual(['changed', 'early', 'duties'])
    expect(notes.map((n) => [n.code, n.checks, n.table])).toEqual([['noPayment', ['prepaid'], 'BSAK'], ['noChanges', ['changed'], 'CDPOS']])
    const { checks, different } = compare(items)
    expect({ ...different, paid: 0, paidDay: 0, flow: 0 }).toEqual(NONE)
    // A new price or date is no posting, and neither the approver nor the payer is in the history.
    expect(checks).toEqual({ changed: [140, 0, 75], early: [81, 0, 0], duties: [279, 0, 69], prepaid: [0, 0, 13] })
  })
})
