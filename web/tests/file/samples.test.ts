// The three sample files are cut out of the public log (python -m p2p.samples), so reading them
// has to give what dbt says about the same items.

import { describe, expect, test } from 'vitest'
import { levers } from '../../src/answer/causes.ts'
import { context } from '../../src/answer/kit.ts'
import { BIT, CHECKS, itemName, PAID, RULE_SHIFT, type Check, type Items } from '../../src/data/items.ts'
import { sketchOf } from '../../src/stage/pictures.ts'
import { VIEW } from '../../src/story/pages.ts'
import { scene } from '../../src/story/scenes.ts'
import { plain } from '../../src/text/rich.ts'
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
  test.each(['event-log.csv', 'bestellungen.xlsx', 'sap-ekbe.xlsx'])('%s is small, spans several months and has neutral names', async (name) => {
    // The log is plain text and travels packed, at a twentieth of its size.
    expect(sample(name).size).toBeLessThan((name.endsWith('.csv') ? 1200 : 500) * 1024)
    const { items } = await openAll([sample(name)])
    expect(new Set(Array.from({ length: items.n }, (_, i) => daysOf(items, i)[0].slice(0, 7))).size).toBeGreaterThanOrEqual(3)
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
    expect(checks).toEqual({ changed: [260, 0, 0], early: [26, 0, 0], duties: [342, 0, 0], prepaid: [8, 0, 0] })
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
    // One item was paid some hours before its goods arrived, and the list only knows days.
    expect(checks).toEqual({ changed: [2990, 0, 0], early: [559, 0, 0], duties: [934, 0, 266], prepaid: [108, 0, 1] })
  })

  test('SAP order history: no payments, and only changes that were posted', async () => {
    const { items, inspection, notes } = await openAll([sample('sap-ekbe.xlsx')])
    expect([inspection.kind, inspection.questions]).toEqual(['history', []])
    expect(items.checks).toEqual(['changed', 'early', 'duties'])
    expect(notes.map((n) => [n.code, n.checks, n.table])).toEqual([['noPayment', ['prepaid'], 'BSAK'], ['noChanges', ['changed'], 'CDPOS']])
    const { checks, different } = compare(items)
    expect({ ...different, paid: 0, paidDay: 0, flow: 0 }).toEqual(NONE)
    // A new price or date is no posting, and neither the approver nor the payer is in the history.
    expect(checks).toEqual({ changed: [227, 0, 187], early: [314, 0, 0], duties: [556, 0, 106], prepaid: [0, 0, 24] })
  })
  test('SAP order history: no advice about changed orders, and every corner has a name', async () => {
    const { items } = await openAll([sample('sap-ekbe.xlsx')])
    // It only shows cancelled receipts and invoices, not what was changed on an order.
    expect(levers(items).map((x) => x.check)).not.toContain('changed')
    for (const lang of ['en', 'de'] as const) {
      const heatmap = scene('matrix', context(items, sketchOf(items), undefined, lang), VIEW)!
      expect(plain(heatmap.headline)).not.toMatch(/, ?\.$|3-way/)
      for (const [id, x] of Object.entries(heatmap.picture!.labels)) if (id.startsWith('col:')) expect(plain(x.small!)).toMatch(/\w{3}/)
    }
  })
})
