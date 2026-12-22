// The browser code against the reference answers of the Python side (tests/make_golden.py).
import { describe, expect, it } from 'vitest'
import bundle from '../src/data/p2p.json'
import { apply, excessBy, frameworkScenario, kpis, monthMaturity, settledRange, unpack } from '../src/core/kpi.ts'
import { find } from '../src/core/signals.ts'
import type { Bundle, Filters, Issue } from '../src/core/types.ts'
import golden from './golden/real.json'
import { same } from './same.ts'

const d = unpack(bundle as unknown as Bundle)

describe('KPIs equal the Python core', () => {
  for (const s of golden.slices) {
    it(`flows=${s.flows} areas=${s.areas} months=${s.months}`, () => {
      const f: Filters = { flows: s.flows, areas: s.areas, months: s.months as Filters['months'] }
      const k = kpis(apply(d.cube, f), apply(d.days, f))
      const { value_units: _, ...expected } = s.kpis
      const { n_invoiced_items: __, ...got } = k
      same(got, expected)
      const maturity = monthMaturity(apply(d.cube, { ...f, months: null }))
      expect(maturity.filter((m) => m.is_open).map((m) => m.month)).toEqual(s.open)
      expect(settledRange(maturity)).toEqual(s.settled)
    })
  }
})

it('drivers equal the Python core', () => {
  for (const [issue, rows] of Object.entries(golden.drivers)) {
    const got = excessBy(d.cube, issue as Issue, 'segment').rows.slice(0, rows.length)
    same(
      got.map((r) => [r.area, r.flow, r.observed, r.base, r.excess]),
      rows,
    )
  }
})

it('automatic findings equal the Python detectors', () => {
  const span = settledRange(monthMaturity(d.cube))!
  const settled = apply(d.cube, { flows: [], areas: [], months: span })
  same(find(settled, d), golden.findings)
  const part = apply(settled, { flows: [], areas: ['Sales', 'Logistics'], months: null })
  same(find(part, null), golden.findings_filtered)
})

it('the framework what-if equals the Python core', () => {
  for (const s of golden.scenarios) {
    same(frameworkScenario(d.metrics, s.n_vendors as 1 | 3 | 5 | 10 | 25, s.adoption), s)
  }
})
