// The SQL shown next to a number must return that number. This side writes the statements and the
// app's own results to golden/sql.json; tests/test_sql_trace.py runs them in DuckDB.

import { expect, test } from 'vitest'
import type { ShareId, SpanId } from '../src/engine/measure.ts'
import { narrow } from '../src/engine/narrow.ts'
import { run, type Query, type Stat } from '../src/engine/query.ts'
import type { Filter } from '../src/engine/select.ts'
import { recountSql, toDax, toSql } from '../src/engine/sql.ts'
import { whatIf, type Fix } from '../src/engine/whatif.ts'
import { levers } from '../src/answer/causes.ts'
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
  [{ corrected: 'before' }],
  [{ corrected: 'after' }, { took: 'order_goods', days: [0, 7] }],
  [{ by: 'class', is: ['A'] }],
  [{ by: 'class', is: ['A', 'B'], not: true }],
  [{ step: 'Record Goods Receipt', times: 2 }],
  [{ step: 'Record Invoice Receipt', times: 3, not: true }, { by: 'type', is: ['Standard'] }],
  [{ weekday: ['sat', 'sun'] }],
  [{ weekday: ['sat', 'sun'], not: true }, { step: 'Create Purchase Requisition Item' }],
  [{ path: [1] }],
  [{ path: [2, 7, 7415] }],
]
/** A number on a page that looks at a part of the company. */
const WITHIN: Filter[] = [TRADING, [{ by: 'vendor', is: ['vendorID_0136', 'vendorID_0550'] }, { ordered: ['2018-03', '2018-04'] }], [{ path: [1, 2] }, { by: 'flow', is: ['3-way, invoice before GR'] }]]
const SHARES: ShareId[] = ['problem', 'changed', 'early', 'duties', 'prepaid', 'clean', 'paid', 'unpaid', 'blocked', 'rule:1', 'all:changed+duties', 'step:Change Price|Change Quantity']
const SPANS: SpanId[] = ['order_paid', 'order_goods', 'goods_booked', 'order_booked', 'booked_paid', 'bill_paid', 'bill_order']

const queries: Query[] = [
  ...WHERE.map((where): Query => ({ measure: 'items', stat: 'count', where })),
  ...WHERE.map((where): Query => ({ measure: 'items', stat: 'value', where })),
  ...SHARES.flatMap((measure, k) => {
    // Every measure with every filter once, and all ways to express it for the whole company.
    const stats: Stat[] = ['share', 'count', 'base', 'value']
    return [...stats.map((stat): Query => ({ measure, stat })), ...WHERE.slice(1).map((where, j): Query => ({ measure, stat: stats[(k + j) % 4], where }))]
  }),
  ...WITHIN.flatMap((within): Query[] => [
    { measure: 'items', stat: 'count', within },
    { measure: 'items', stat: 'value', where: [{ check: 'any' }], within },
    { measure: 'problem', stat: 'share', within },
    { measure: 'early', stat: 'base', where: [{ step: 'Change Price' }], within },
    { measure: 'duties', stat: 'value', within },
    { measure: 'order_paid', stat: 'median', within },
  ]),
  ...SPANS.flatMap((measure) => (['median', 'mean', 'p90', 'count'] as Stat[]).flatMap((stat): Query[] => [{ measure, stat }, { measure, stat, where: TRADING }])),
]

test('every number has an SQL statement, and the results are on file for DuckDB', async () => {
  const rows = queries.map((q) => ({ sql: toSql(q), value: run(company.items, q) }))
  await expect(JSON.stringify(rows, null, 1) + '\n').toMatchFileSnapshot('./golden/sql.json')
})

test('every "what if" has an SQL statement, too', async () => {
  const plan = levers(company.items)
  const packaging: Filter = [{ by: 'area', is: ['Packaging'] }]
  const all: Fix[][] = [
    plan,
    ...plan.map((x) => [x]),
    [{ check: 'changed', where: [], part: 0.5 }],
    [{ check: 'early', where: packaging, part: 'usual' }],
    [{ check: 'changed', where: [{ by: 'area', is: ['Sales'], not: true }], part: { like: [{ by: 'area', is: ['Sales'] }] } }],
    [{ check: 'early', where: TRADING, part: { like: [{ step: 'Create Purchase Requisition Item' }] } }, { check: 'duties', where: packaging }],
    [{ check: 'prepaid', where: [], part: 0.25 }, { check: 'changed', where: packaging, steps: ['Change Price', 'Change Quantity'] }],
    [{ check: 'changed', where: TRADING, steps: ['Change Quantity'], part: 0.75 }, { check: 'duties', where: TRADING }],
    company.items.checks.map((check) => ({ check, where: [] })),
  ]
  const rows = all.map((fixes) => {
    const { before, after, back } = whatIf(company.items, fixes)
    return { sql: recountSql(fixes), value: [before, after, back] }
  })
  for (const within of WITHIN) {
    const { before, after, back } = whatIf(narrow(company.items, company.sketch, within).items, plan)
    rows.push({ sql: recountSql(plan, within), value: [before, after, back] })
  }
  await expect(JSON.stringify(rows, null, 1) + '\n').toMatchFileSnapshot('./golden/recount.json')
})

test('DAX uses the same columns and no unknown placeholders', async () => {
  const columns = new Set<string>()
  for (const q of queries) {
    const dax = toDax(q)
    for (const [name] of dax.matchAll(/\w+\[\w+\]/g)) columns.add(name)
    expect(dax).not.toMatch(/undefined|NaN|Infinity/)
    expect((dax.match(/\(/g) ?? []).length).toBe((dax.match(/\)/g) ?? []).length)
  }
  // tests/test_powerbi_columns.py looks for each of them in the tables that Power BI gets.
  await expect(JSON.stringify([...columns].sort(), null, 1) + '\n').toMatchFileSnapshot('./golden/dax_columns.json')
  expect(toDax({ measure: 'changed', stat: 'share' })).toBe(
    'DIVIDE(\n  CALCULATE(\n      COUNTROWS(fct_items),\n      fct_items[in_scope] = TRUE(),\n      fct_items[has_rework] = TRUE()\n  ),\n  CALCULATE(\n      COUNTROWS(fct_items),\n      fct_items[in_scope] = TRUE()\n  )\n)',
  )
})
