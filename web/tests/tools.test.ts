import { expect, it } from 'vitest'
import { checkNumbers } from '../src/ask/guard.ts'
import { runTool, TOOLS } from '../src/ask/tools.ts'
import { edgeId, pathEdges, processMap } from '../src/core/graph.ts'
import { unpack } from '../src/core/kpi.ts'
import { DEFAULT_PLAN, plan } from '../src/core/plan.ts'
import type { Bundle } from '../src/core/types.ts'
import bundle from '../src/data/p2p.json'
import golden from './golden/real.json'
import { same } from './same.ts'

const d = unpack(bundle as unknown as Bundle)
const CALLS: Record<string, [string, unknown]> = {
  get_kpis: ['get_kpis', {}],
  get_kpis_settled: ['get_kpis', { spend_areas: ['Packaging'], settled_only: true }],
  issue_drivers: ['issue_drivers', { issue: 'rework', by: 'spend_area' }],
  month_trend: ['month_trend', {}],
  vendor_watchlist: ['vendor_watchlist', { limit: 3 }],
  vendor_profile: ['vendor_profile', { vendor_id: 'vendorID_0550' }],
  framework_what_if: ['framework_what_if', { n_vendors: 5, adoption: 0.6 }],
  top_paths: ['top_paths', { limit: 3 }],
  sod_rules: ['sod_rules', {}],
  slowest_handovers: ['slowest_handovers', {}],
  list_findings: ['list_findings', { limit: 5 }],
  list_dimensions: ['list_dimensions', {}],
}

it.each(Object.entries(golden.tools))('%s answers like the Python tool', (key, expected) => {
  const [name, input] = CALLS[key]
  same(JSON.parse(JSON.stringify(runTool(d, name, input))), expected)
})

it('covers every tool', () => {
  expect(new Set(Object.values(CALLS).map(([n]) => n))).toEqual(new Set(TOOLS.map((t) => t.name)))
})

it('refuses wrong input with a message the model can act on', () => {
  const bad: [string, unknown, RegExp][] = [
    ['drop_table', {}, /unknown tool/],
    ['get_kpis', { spend_areas: ['Moon'] }, /allowed: .*Packaging/],
    ['get_kpis', { sql: 'select 1' }, /unknown argument sql/],
    ['get_kpis', { constructor: 1 }, /unknown argument/],
    ['get_kpis', { flows: 'x' }, /type array/],
    ['issue_drivers', {}, /missing argument issue/],
    ['framework_what_if', { n_vendors: 7 }, /one of 1, 3, 5/],
    ['framework_what_if', { adoption: 3 }, /between 0 and 1/],
    ['vendor_profile', { vendor_id: 'nobody' }, /not a scored vendor/],
  ]
  for (const [name, input, message] of bad) expect(() => runTool(d, name, input)).toThrow(message)
})

it('no tool result names a person', () => {
  for (const [name, input] of Object.values(CALLS)) expect(JSON.stringify(runTool(d, name, input))).not.toMatch(/user_\d/)
})

it('the number check finds invented figures and accepts rounded ones, in both languages', () => {
  const facts = [runTool(d, 'get_kpis', {}), { question: 'compare 2018-03' }]
  const ok = [
    '82% of 183,593 paid items go straight through (82.2%), so 18% do not.',
    '82,2 % von 183.593 bezahlten Positionen laufen glatt durch, der Median liegt bei 77 Tagen.',
    '1. Rework: 17.2%\n2. Median 77.0 days in 2018',
    'About 252k items.',
  ]
  for (const text of ok) expect(checkNumbers(text, facts).unknown, text).toEqual([])
  expect(checkNumbers('Rework costs 4.3 million euros and hits 31% of items.', facts).unknown).toEqual(['4.3 million', '31%'])
  expect(checkNumbers('Rework: 17,9 %', facts).unknown).toEqual(['17,9 %'])
  const pieces = checkNumbers('a 82% b 99% c', facts).pieces
  expect(pieces.map((p) => p.text).join('')).toBe('a 82% b 99% c')
})

it('the plan is the sum of its parts and never exceeds what is there', () => {
  const p = plan(d, DEFAULT_PLAN)
  expect(p.contracts.avoided).toBeCloseTo(3619 * d.metrics.invoice_before_po_vendors.top10_vendor_share! * 0.8, 6)
  expect(p.duties.avoided).toBe(1320 + 1074)
  expect(p.rework.segments[0]).toMatchObject({ area: 'Trading & End Products', flow: '3-way, invoice before GR' })
  const none = plan(d, { contracts: { vendors: 25, adoption: 0 }, rework: { segments: 0, adoption: 1 }, duties: { rules: [], adoption: 1 } })
  for (const x of Object.values(none)) expect([x.avoided, x.rateAfter]).toEqual([0, x.rateToday])
  const all = plan(d, { contracts: { vendors: 25, adoption: 1 }, rework: { segments: 99, adoption: 1 }, duties: { rules: ['SOD-1', 'SOD-2', 'SOD-3', 'SOD-4'], adoption: 1 } })
  for (const x of Object.values(all)) expect(x.after).toBeGreaterThanOrEqual(0)
})

it('the process map is connected at every level of detail', () => {
  for (const n of [4, 8, 14, 42]) {
    const m = processMap(d, n, true)
    const reach = new Set(['(start)'])
    for (let i = 0; i < m.nodes.length; i++) for (const e of m.edges) if (reach.has(e.from_activity)) reach.add(e.to_activity)
    expect(m.nodes.filter((x) => !reach.has(x.id)).map((x) => x.id), `${n} steps`).toEqual([])
    expect(m.edges.every((e) => e.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)))).toBe(true)
  }
  expect(pathEdges('A > B')).toEqual([edgeId('(start)', 'A'), edgeId('A', 'B'), edgeId('B', '(end)')])
})
