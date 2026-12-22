// Automatic findings. Mirrors app/signals.py (the rules and their reasons are written there and
// in ADR 0009); tests/parity.test.ts checks that both find the same things.

import { apply, div, excessBy, groupBy, ISSUES, monthMaturity, rate, settledRange, sum } from './kpi.ts'
import type { CubeRow, Dataset, Filters, Issue, Metrics, VendorRisk } from './types.ts'

export type Check = Exclude<Issue, 'not_clean'>
export const CHECKS: Check[] = ['rework', 'invoice_before_po', 'sod', 'paid_before_gr']

const MIN_BASE = 100
const MIN_EXTRA = 20
const MIN_RATIO = 1.5
const MIN_Z = 4
const MONTH_SIGMA = 3
const MIN_MONTHS = 6
const PERSON_SHARE = 0.25

export interface CheckResult {
  issue: Check
  cases: number
  base: number
  rate: number
  rest_rate: number
  ratio: number
  extra: number
}

interface Base {
  id: string
  extra: number
}
export interface SegmentFinding extends Base {
  kind: 'segment'
  spend_area: string
  flow: string
  checks: CheckResult[]
}
export interface MonthFinding extends Base {
  kind: 'month'
  spend_area: string
  flow: string
  issue: Check
  month: string
  cases: number
  base: number
  rate: number
  usual_rate: number
  ratio: number
}
export interface VendorFinding extends Base {
  kind: 'vendor'
  vendor_id: string
  cases: number
  base: number
  rate: number
  share: number
}
export interface PersonFinding extends Base {
  kind: 'person'
  rule_id: string
  person: string
  cases: number
  base: number
  n_people: number
  share: number
}
export type Finding = SegmentFinding | MonthFinding | VendorFinding | PersonFinding

/** Distance from the expected count in binomial standard errors. */
const zScore = (observed: number, base: number, p: number) =>
  !base || p <= 0 || p >= 1 ? 0 : (observed - base * p) / Math.sqrt(base * p * (1 - p))

export function segmentFindings(rows: CubeRow[]): SegmentFinding[] {
  const found = new Map<string, SegmentFinding>()
  for (const issue of CHECKS) {
    const { rows: segments } = excessBy(rows, issue, 'segment')
    const cases = segments.reduce((a, s) => a + s.observed, 0)
    const base = segments.reduce((a, s) => a + s.base, 0)
    for (const s of segments) {
      const restBase = base - s.base
      if (s.base < MIN_BASE || restBase < MIN_BASE) continue
      const rest = (cases - s.observed) / restBase
      const own = s.observed / s.base
      if (rest <= 0 || s.excess < MIN_EXTRA || own / rest < MIN_RATIO) continue
      if (zScore(s.observed, s.base, rest) < MIN_Z) continue
      let f = found.get(s.key)
      if (!f) {
        f = { id: `segment|${s.key}`, kind: 'segment', spend_area: s.area, flow: s.flow, extra: 0, checks: [] }
        found.set(s.key, f)
      }
      f.extra += s.excess
      f.checks.push({
        issue,
        cases: s.observed,
        base: s.base,
        rate: own,
        rest_rate: rest,
        ratio: own / rest,
        extra: s.excess,
      })
    }
  }
  for (const f of found.values()) f.checks.sort((a, b) => b.extra - a.extra)
  return [...found.values()]
}

export function monthFindings(rows: CubeRow[]): MonthFinding[] {
  const out: MonthFinding[] = []
  for (const part of groupBy(rows, (r) => `${r.area}|${r.flow}`).values()) {
    const { area, flow } = part[0]
    for (const issue of CHECKS) {
      const [num, den] = ISSUES[issue]
      const p = rate(part, issue)
      const months = [...groupBy(part, (r) => r.month)]
        .map(([month, r]) => ({ month, t: sum(r) }))
        .filter((m) => m.t[den] > 0)
        .sort((a, b) => a.month.localeCompare(b.month))
      if (months.length < MIN_MONTHS || p === null || p <= 0 || p >= 1) continue
      const z = months.map((m) => zScore(m.t[num], m.t[den], p))
      let moving = 0
      for (let i = 1; i < z.length; i++) moving += Math.abs(z[i] - z[i - 1])
      const sigma = Math.max(1, moving / (z.length - 1) / 1.128)
      months.forEach((m, i) => {
        const x = m.t[num]
        const n = m.t[den]
        const extra = x - n * p
        if (n < MIN_BASE || extra < MIN_EXTRA || x / n / p < MIN_RATIO || z[i] <= MONTH_SIGMA * sigma) return
        out.push({
          id: `month|${area}|${flow}|${issue}|${m.month}`,
          kind: 'month',
          spend_area: area,
          flow,
          issue,
          month: m.month,
          cases: x,
          base: n,
          rate: x / n,
          usual_rate: p,
          ratio: x / n / p,
          extra,
        })
      })
    }
  }
  return out
}

export function vendorFindings(risk: VendorRisk[], m: Metrics): VendorFinding[] {
  const o = m.overview
  const p = div(o.n_invoice_before_po, o.n_invoiced_items) ?? 0
  if (p <= 0) return []
  return risk.flatMap((r) => {
    const n = r.n_invoiced_items
    const cases = Math.round(r.after_the_fact_rate * n)
    const extra = cases - n * p
    if (extra < MIN_EXTRA || r.after_the_fact_rate / p < MIN_RATIO || zScore(cases, n, p) < MIN_Z) return []
    return [
      {
        id: `vendor|${r.vendor_id}`,
        kind: 'vendor' as const,
        vendor_id: r.vendor_id,
        cases,
        base: n,
        rate: r.after_the_fact_rate,
        share: cases / o.n_invoice_before_po,
        extra,
      },
    ]
  })
}

export function personFindings(m: Metrics): PersonFinding[] {
  return m.sod_top_person_by_rule.flatMap((top) => {
    const rule = m.sod_rules.find((r) => r.rule_id === top.rule_id)
    if (!rule || !rule.n_items) return []
    const share = top.n_items / rule.n_items
    if (share < PERSON_SHARE || top.n_items < MIN_EXTRA) return []
    return [
      {
        id: `person|${top.rule_id}`,
        kind: 'person' as const,
        rule_id: top.rule_id,
        person: top.person,
        cases: top.n_items,
        base: rule.n_items,
        n_people: rule.n_people,
        share,
        extra: top.n_items,
      },
    ]
  })
}

export function find(rows: CubeRow[], all: { risk: VendorRisk[]; metrics: Metrics } | null): Finding[] {
  const out: Finding[] = [...segmentFindings(rows), ...monthFindings(rows)]
  if (all) out.push(...vendorFindings(all.risk, all.metrics), ...personFindings(all.metrics))
  return out.sort((a, b) => b.extra - a.extra || (a.id < b.id ? -1 : 1))
}

/** Findings for the current filters, always on settled months. */
export function findingsFor(d: Dataset, f: Filters): Finding[] {
  const scope = apply(d.cube, { ...f, months: null })
  const span = settledRange(monthMaturity(scope))
  let window = span
  if (f.months) {
    window = span
      ? [f.months[0] > span[0] ? f.months[0] : span[0], f.months[1] < span[1] ? f.months[1] : span[1]]
      : f.months
  }
  const everything = !f.flows.length && !f.areas.length && !f.months
  return find(apply(scope, { flows: [], areas: [], months: window }), everything ? d : null)
}
