// KPI arithmetic in the browser. It mirrors app/kpi_core.py function by function, and
// tests/parity.test.ts compares both on the real results, so a number means the same thing in
// this app, in the Streamlit dashboard and in an assistant's answer.
//
// Rates are always sum(numerator) / sum(denominator), never an average of rates.

import type { Bundle, CubeRow, Dataset, DayRow, Edge, Filters, Issue, Metrics, VendorRisk } from './types.ts'

/** ADR 0007: a month is open when its paid share is below this part of the median month's. */
export const OPEN_MONTH_RATIO = 0.9

type Count = Exclude<keyof CubeRow, 'flow' | 'area' | 'month'>

/** Numerator and denominator of each check. */
export const ISSUES: Record<Issue, [Count, Count]> = {
  not_clean: ['n_not_clean', 'n_completed'],
  rework: ['n_rework', 'n_items'],
  invoice_before_po: ['n_invoice_before_po', 'n_invoiced_items'],
  sod: ['n_sod_conflict_items', 'n_items'],
  paid_before_gr: ['n_paid_before_goods_receipt', 'n_paid_3way'],
}

const COUNTS: Count[] = [
  'n_items',
  'value_units',
  'n_invoiced_items',
  'n_completed',
  'n_clean',
  'n_not_clean',
  'n_invoice_before_po',
  'invoice_before_po_value_units',
  'n_paid_3way',
  'n_paid_before_goods_receipt',
  'n_rework',
  'n_sod_conflict_items',
]

export function unpack(b: Bundle): Dataset {
  const { flow, spend_area, month } = b.dims
  const c = b.cube
  const cube: CubeRow[] = c.n_items.map((n, i) => ({
    flow: flow[c.flow[i]],
    area: spend_area[c.spend_area[i]],
    month: month[c.month[i]],
    n_items: n,
    value_units: c.value_units[i],
    n_invoiced_items: c.n_invoiced_items[i],
    n_completed: c.n_completed[i],
    n_clean: c.n_clean[i],
    n_not_clean: c.n_completed[i] - c.n_clean[i],
    n_invoice_before_po: c.n_invoice_before_po[i],
    invoice_before_po_value_units: c.invoice_before_po_value_units[i],
    n_paid_3way: c.n_paid_3way[i],
    n_paid_before_goods_receipt: c.n_paid_before_goods_receipt[i],
    n_rework: c.n_rework[i],
    n_sod_conflict_items: c.n_sod_conflict_items[i],
  }))
  const d = b.days
  const days: DayRow[] = d.n_items.map((n, i) => ({
    flow: flow[d.flow[i]],
    area: spend_area[d.spend_area[i]],
    month: month[d.month[i]],
    day: d.day[i],
    n,
  }))
  return { ...b, cube, days }
}

export function apply<T extends { flow: string; area: string; month: string }>(rows: T[], f: Filters): T[] {
  if (!f.flows.length && !f.areas.length && !f.months) return rows
  return rows.filter(
    (r) =>
      (!f.flows.length || f.flows.includes(r.flow)) &&
      (!f.areas.length || f.areas.includes(r.area)) &&
      (!f.months || (r.month >= f.months[0] && r.month <= f.months[1])),
  )
}

export function isFiltered(f: Filters): boolean {
  return f.flows.length > 0 || f.areas.length > 0 || f.months !== null
}

export const div = (a: number, b: number): number | null => (b ? a / b : null)

export function sum(rows: CubeRow[]): Record<Count, number> {
  const t = Object.fromEntries(COUNTS.map((c) => [c, 0])) as Record<Count, number>
  for (const r of rows) for (const c of COUNTS) t[c] += r[c]
  return t
}

/** Quantile from whole-day bins, interpolated inside the bin (items spread evenly). */
export function weightedQuantile(days: DayRow[], q: number): number | null {
  if (!days.length) return null
  const bins = new Map<number, number>()
  let total = 0
  for (const d of days) {
    bins.set(d.day, (bins.get(d.day) ?? 0) + d.n)
    total += d.n
  }
  const target = q * total
  let before = 0
  for (const day of [...bins.keys()].sort((a, b) => a - b)) {
    const n = bins.get(day)!
    if (before + n >= target) return day + (target - before) / n
    before += n
  }
  return null
}

export interface Kpis {
  n_items: number
  n_completed: number
  n_invoiced_items: number
  clean_rate: number | null
  n_invoice_before_po: number
  invoice_before_po_rate: number | null
  invoice_before_po_value_share: number | null
  n_paid_before_goods_receipt: number
  paid_before_goods_receipt_rate: number | null
  n_rework: number
  rework_rate: number | null
  n_sod_conflict_items: number
  sod_item_share: number | null
  median_days: number | null
  p90_days: number | null
}

export function kpis(cube: CubeRow[], days: DayRow[]): Kpis {
  const t = sum(cube)
  return {
    n_items: t.n_items,
    n_completed: t.n_completed,
    n_invoiced_items: t.n_invoiced_items,
    clean_rate: div(t.n_clean, t.n_completed),
    n_invoice_before_po: t.n_invoice_before_po,
    invoice_before_po_rate: div(t.n_invoice_before_po, t.n_invoiced_items),
    invoice_before_po_value_share: div(t.invoice_before_po_value_units, t.value_units),
    n_paid_before_goods_receipt: t.n_paid_before_goods_receipt,
    paid_before_goods_receipt_rate: div(t.n_paid_before_goods_receipt, t.n_paid_3way),
    n_rework: t.n_rework,
    rework_rate: div(t.n_rework, t.n_items),
    n_sod_conflict_items: t.n_sod_conflict_items,
    sod_item_share: div(t.n_sod_conflict_items, t.n_items),
    median_days: weightedQuantile(days, 0.5),
    p90_days: weightedQuantile(days, 0.9),
  }
}

/** KPIs of a slice; without filters the exact medians of the pipeline replace the binned ones. */
export function sliceKpis(d: Dataset, f: Filters): Kpis {
  const k = kpis(apply(d.cube, f), apply(d.days, f))
  if (isFiltered(f)) return k
  const o = d.metrics.overview
  return { ...k, median_days: o.median_days_po_to_payment, p90_days: o.p90_days_po_to_payment }
}

export function rate(rows: CubeRow[], issue: Issue): number | null {
  const [num, den] = ISSUES[issue]
  let a = 0
  let b = 0
  for (const r of rows) {
    a += r[num]
    b += r[den]
  }
  return div(a, b)
}

export function groupBy(rows: CubeRow[], key: (r: CubeRow) => string): Map<string, CubeRow[]> {
  const out = new Map<string, CubeRow[]>()
  for (const r of rows) {
    const k = key(r)
    const list = out.get(k)
    if (list) list.push(r)
    else out.set(k, [r])
  }
  return out
}

export interface MonthMaturity {
  month: string
  n_items: number
  paid_share: number | null
  is_open: boolean
}

export function median(values: number[]): number | null {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** Pass rows filtered by flow and area but not by month, so the reference is a typical month. */
export function monthMaturity(rows: CubeRow[]): MonthMaturity[] {
  const months = [...groupBy(rows, (r) => r.month)]
    .map(([month, part]) => {
      const t = sum(part)
      return { month, n_items: t.n_items, paid_share: div(t.n_completed, t.n_invoiced_items) }
    })
    .sort((a, b) => a.month.localeCompare(b.month))
  const reference = median(months.map((m) => m.paid_share).filter((x) => x !== null))
  return months.map((m) => ({
    ...m,
    is_open: m.paid_share !== null && reference !== null && m.paid_share < OPEN_MONTH_RATIO * reference,
  }))
}

/** First month up to the last settled month before the first open one. */
export function settledRange(maturity: MonthMaturity[]): [string, string] | null {
  const firstOpen = maturity.find((m) => m.is_open)?.month
  const settled = maturity.filter((m) => !m.is_open && (!firstOpen || m.month < firstOpen))
  return settled.length ? [settled[0].month, settled[settled.length - 1].month] : null
}

export interface Excess {
  key: string
  area: string
  flow: string
  observed: number
  base: number
  rate: number | null
  expected: number
  excess: number
}

export type Dimension = 'area' | 'flow' | 'segment'
export const segmentKey = (area: string, flow: string) => `${area}|${flow}`

/** Cases beyond what the overall rate would give. Sums to zero over all segments. */
export function excessBy(rows: CubeRow[], issue: Issue, by: Dimension): { overall: number; rows: Excess[] } {
  const [num, den] = ISSUES[issue]
  const overall = rate(rows, issue) ?? 0
  const key = by === 'segment' ? (r: CubeRow) => segmentKey(r.area, r.flow) : (r: CubeRow) => r[by]
  const out = [...groupBy(rows, key)].map(([k, part]) => {
    const t = sum(part)
    return {
      key: k,
      area: by === 'flow' ? '' : part[0].area,
      flow: by === 'area' ? '' : part[0].flow,
      observed: t[num],
      base: t[den],
      rate: div(t[num], t[den]),
      expected: t[den] * overall,
      excess: t[num] - t[den] * overall,
    }
  })
  return { overall, rows: out.sort((a, b) => b.excess - a.excess) }
}

export const FRAMEWORK_STEPS = [1, 3, 5, 10, 25] as const
export type FrameworkStep = (typeof FRAMEWORK_STEPS)[number]

/** Framework contracts with the N vendors behind most invoices before the order. */
export function frameworkScenario(m: Metrics, n: FrameworkStep, adoption: number) {
  const v = m.invoice_before_po_vendors
  const share = (n === 1 ? v.top_vendor_share : v[`top${n}_vendor_share`]) ?? 0
  const today = m.overview.n_invoice_before_po
  const avoided = today * share * adoption
  return {
    n_vendors: n,
    adoption,
    share_of_cases_at_these_vendors: share,
    items_today: today,
    items_avoided: avoided,
    items_after: today - avoided,
    rate_today: div(today, m.overview.n_invoiced_items),
    rate_after: div(today - avoided, m.overview.n_invoiced_items),
  }
}

export function riskPoints(v: VendorRisk, w: Dataset['settings']['weights']) {
  return {
    after_the_fact: w.after_the_fact * v.after_the_fact_scaled,
    rework: w.rework * v.rework_scaled,
    payment_block: w.payment_block * v.payment_block_scaled,
  }
}

const isEnd = (a: string) => a === '(start)' || a === '(end)'

/** Slowest hand-overs that a meaningful share of items take. */
export function slowestHandovers(dfg: Edge[], n = 3, minShare = 0.02): (Edge & { median_days: number })[] {
  const cases = dfg.filter((e) => e.from_activity === '(start)').reduce((a, e) => a + e.n_items, 0) || 1
  return dfg
    .filter(
      (e) =>
        e.from_activity !== e.to_activity &&
        !isEnd(e.from_activity) &&
        !isEnd(e.to_activity) &&
        e.median_hours !== null &&
        e.n_items >= minShare * cases,
    )
    .map((e) => ({ ...e, median_days: e.median_hours! / 24 }))
    .sort((a, b) => b.median_days - a.median_days)
    .slice(0, n)
}

export const steps = (variant: string): string[] =>
  variant
    .split('>')
    .map((s) => s.trim())
    .filter(Boolean)
