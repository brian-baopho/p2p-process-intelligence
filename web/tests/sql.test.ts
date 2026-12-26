// The SQL shown next to a number must return that number. This side writes the statements and the
// app's own results to golden/sql.json; tests/test_sql_trace.py runs them in DuckDB.

import { expect, test } from 'vitest'
import type { ShareId, SpanId } from '../src/engine/measure.ts'
import { run, type Query, type Stat } from '../src/engine/query.ts'
import type { Filter } from '../src/engine/select.ts'
import { toDax, toSql } from '../src/engine/sql.ts'
import { company } from './data.ts'

const TRADING: Filter = [{ by: 'area', is: ['Trading & End Products'] }]
const WHERE: Filter[] = [
  [],
  TRADING,
  [{ by: 'vendor', is: ['vendorID_0550'], not: true }],
  [{ ordered: ['2018-03', '2018-04'] }, { check: 'any' }],
  [{ by: 'document', is: ['Framework order'] }],
  [{ took: 'order_goods', days: [7, 14] }],
  [{ took: 'order_goods', days: [91, Infinity] }, { paid: true }],
  [{ took: 'order_paid', days: [120, Infinity] }],
  [{ took: 'booked_paid', days: [0, 30] }],
  [{ step: 'Delete Purchase Order Item', not: true }, { check: 'any', not: true }],
  [{ rule: 2 }],
]
const SHARES: ShareId[] = ['problem', 'changed', 'early', 'duties', 'prepaid', 'clean', 'paid', 'unpaid', 'blocked', 'rule:1', 'all:changed+duties', 'step:Change Price|Change Quantity']
const SPANS: SpanId[] = ['order_paid', 'order_goods', 'goods_booked', 'order_booked', 'booked_paid', 'bill_paid', 'bill_order']

const queries: Query[] = [
  ...WHERE.map((where): Query => ({ measure: 'items', stat: 'count', where })),
  ...SHARES.flatMap((measure, k) => {
    // Every measure with every filter once, and all ways to express it for the whole company.
    const stats: Stat[] = ['share', 'count', 'base', 'value']
    return [...stats.map((stat): Query => ({ measure, stat })), ...WHERE.slice(1).map((where, j): Query => ({ measure, stat: stats[(k + j) % 4], where }))]
  }),
  ...SPANS.flatMap((measure) => (['median', 'mean', 'p90', 'count'] as Stat[]).flatMap((stat): Query[] => [{ measure, stat }, { measure, stat, where: TRADING }])),
]

test('every number has an SQL statement, and the results are on file for DuckDB', async () => {
  const rows = queries.map((q) => ({ sql: toSql(q), value: run(company.items, q) }))
  await expect(JSON.stringify(rows, null, 1) + '\n').toMatchFileSnapshot('./golden/sql.json')
})

test('DAX uses the same columns and no unknown placeholders', () => {
  for (const q of queries) {
    const dax = toDax(q)
    expect(dax).not.toMatch(/undefined|NaN|Infinity/)
    expect((dax.match(/\(/g) ?? []).length).toBe((dax.match(/\)/g) ?? []).length)
  }
  expect(toDax({ measure: 'changed', stat: 'share' })).toBe(
    'DIVIDE(\n  CALCULATE(\n      COUNTROWS(fct_items),\n      fct_items[in_scope] = TRUE(),\n      fct_items[has_rework] = TRUE()\n  ),\n  CALCULATE(\n      COUNTROWS(fct_items),\n      fct_items[in_scope] = TRUE()\n  )\n)',
  )
})
