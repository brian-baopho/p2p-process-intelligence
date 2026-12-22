// The action plan: three levers a purchasing team can really pull, and what the counts would
// look like. It is arithmetic on today's cases, not a forecast, and it never adds the levers up
// to one figure: an item can have rework and an early invoice, so the sum would count it twice.

import { div, excessBy, type FrameworkStep, frameworkScenario } from './kpi.ts'
import type { Dataset } from './types.ts'

export interface PlanInput {
  contracts: { vendors: FrameworkStep; adoption: number }
  rework: { segments: number; adoption: number }
  duties: { rules: string[]; adoption: number }
}

export const DEFAULT_PLAN: PlanInput = {
  contracts: { vendors: 10, adoption: 0.8 },
  rework: { segments: 3, adoption: 0.5 },
  duties: { rules: ['SOD-1', 'SOD-3'], adoption: 1 },
}

export interface LeverResult {
  today: number
  avoided: number
  after: number
  base: number
  rateToday: number | null
  rateAfter: number | null
}

const lever = (today: number, avoided: number, base: number): LeverResult => ({
  today,
  avoided,
  after: today - avoided,
  base,
  rateToday: div(today, base),
  rateAfter: div(today - avoided, base),
})

/** Segments with more rework than the overall rate gives, worst first. */
export const reworkSegments = (d: Dataset) => excessBy(d.cube, 'rework', 'segment').rows.filter((r) => r.excess > 0)

export function plan(d: Dataset, p: PlanInput) {
  const o = d.metrics.overview
  const s = frameworkScenario(d.metrics, p.contracts.vendors, p.contracts.adoption)
  const segments = reworkSegments(d).slice(0, p.rework.segments)
  const rework = segments.reduce((a, r) => a + r.excess, 0) * p.rework.adoption
  // Rules overlap on items, so the largest share the top people can clear is bounded by the total.
  const people = d.metrics.sod_top_person_by_rule.filter((r) => p.duties.rules.includes(r.rule_id))
  const duties = Math.min(
    people.reduce((a, r) => a + r.n_items, 0) * p.duties.adoption,
    o.n_sod_conflict_items,
  )
  return {
    contracts: lever(s.items_today, s.items_avoided, o.n_invoiced_items),
    rework: { ...lever(o.n_rework, rework, o.n_items), segments },
    duties: { ...lever(o.n_sod_conflict_items, duties, o.n_items), people },
  }
}

export type PlanResult = ReturnType<typeof plan>
