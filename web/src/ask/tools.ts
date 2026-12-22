// The governed tools of app/kpi_tools.py in the browser. The question box and the optional
// Claude mode both read numbers only through these functions; tests/tools.test.ts compares their
// answers with the Python versions.

import {
  apply,
  excessBy,
  FRAMEWORK_STEPS,
  type FrameworkStep,
  frameworkScenario,
  groupBy,
  ISSUES,
  kpis,
  median,
  monthMaturity,
  OPEN_MONTH_RATIO,
  rate,
  riskPoints,
  settledRange,
  slowestHandovers,
  steps,
} from '../core/kpi.ts'
import { find } from '../core/signals.ts'
import type { Dataset, Filters, Issue } from '../core/types.ts'

const ATTRIBUTION =
  'BPI Challenge 2019 event log (van Dongen, 4TU.ResearchData), CC BY 4.0. ' +
  'Values are anonymised by a fixed factor: shares are meaningful, amounts are not.'
const OWN_LOG = "The visitor's own event log, analysed in the browser."

export const ISSUE_NAMES: Record<Issue, string> = {
  not_clean: 'Not straight through',
  rework: 'Rework',
  invoice_before_po: 'Invoice before order',
  sod: 'SoD conflict',
  paid_before_gr: 'Paid before receipt',
}
export const RULES: Record<string, { rule: string; why: string }> = {
  'SOD-1': { rule: 'Order and receive', why: 'One person could order goods and confirm a delivery that never came' },
  'SOD-2': { rule: 'Order and approve', why: 'One person could approve their own purchase' },
  'SOD-3': {
    rule: 'Book invoice and release block',
    why: 'One person could book an invoice and lift the block that stops it being paid',
  },
  'SOD-4': { rule: 'Book and clear invoice', why: 'One person could book an invoice and settle it without a second check' },
}

const r = (x: number | null | undefined, digits = 4): number | null => (x == null ? null : Number(x.toFixed(digits)))

function check(values: string[] | undefined, allowed: string[], name: string): string[] {
  const unknown = (values ?? []).filter((v) => !allowed.includes(v))
  if (unknown.length) throw new Error(`unknown ${name}: ${JSON.stringify(unknown)}; allowed: ${JSON.stringify(allowed)}`)
  return values ?? []
}

const clamp = (n: number | undefined, fallback: number, max: number) =>
  Math.max(1, Math.min(Math.trunc(n ?? fallback), max))

interface Scope {
  flows?: string[]
  spend_areas?: string[]
}
interface Window extends Scope {
  month_from?: string
  month_to?: string
  settled_only?: boolean
}

function scope(d: Dataset, a: Window): { f: Filters; open: string[] } {
  const all = d.dims.month
  const flows = check(a.flows, d.dims.flow, 'flows')
  const areas = check(a.spend_areas, d.dims.spend_area, 'spend_areas')
  let from = a.month_from ? check([a.month_from], all, 'month_from')[0] : all[0]
  let to = a.month_to ? check([a.month_to], all, 'month_to')[0] : all[all.length - 1]
  if (from > to) throw new Error('month_from must not be after month_to')
  const maturity = monthMaturity(apply(d.cube, { flows, areas, months: null }))
  if (a.settled_only) {
    const span = settledRange(maturity)
    if (span) {
      if (span[0] > from) from = span[0]
      if (span[1] < to) to = span[1]
    }
  }
  const open = maturity.filter((m) => m.is_open && m.month >= from && m.month <= to).map((m) => m.month)
  const full = from === all[0] && to === all[all.length - 1]
  return { f: { flows, areas, months: full ? null : [from, to] }, open }
}

const openCaveat = (open: string[]) =>
  open.length
    ? [
        `Order months ${open[0]} to ${open[open.length - 1]} were still open when the log ended: ` +
          'many items were not yet paid or reworked, so times and rates there look ' +
          'better than they will end up. Pass settled_only=true to leave them out.',
      ]
    : []

const source = (d: Dataset) => ('dataset' in d.metrics ? ATTRIBUTION : OWN_LOG)

export function list_dimensions(d: Dataset) {
  return {
    flows: d.dims.flow,
    spend_areas: d.dims.spend_area,
    order_months: d.dims.month,
    open_months: monthMaturity(d.cube).filter((m) => m.is_open).map((m) => m.month),
    issues: ISSUE_NAMES,
    framework_vendor_counts: [...FRAMEWORK_STEPS],
    source: source(d),
  }
}

export function get_kpis(d: Dataset, a: Window = {}) {
  const { f, open } = scope(d, a)
  const k = kpis(apply(d.cube, f), apply(d.days, f))
  const o = d.metrics.overview
  const all = !f.flows.length && !f.areas.length && !f.months
  return {
    filters: { flows: f.flows, spend_areas: f.areas, months: f.months ?? 'all' },
    n_items: k.n_items,
    n_paid_items: k.n_completed,
    straight_through_rate: r(k.clean_rate),
    invoice_before_order_rate: r(k.invoice_before_po_rate),
    invoice_before_order_value_share: r(k.invoice_before_po_value_share),
    paid_before_goods_receipt_rate: r(k.paid_before_goods_receipt_rate),
    rework_rate: r(k.rework_rate),
    sod_conflict_item_share: r(k.sod_item_share),
    median_days_order_to_payment: r(all ? o.median_days_po_to_payment : k.median_days, 1),
    p90_days_order_to_payment: r(all ? o.p90_days_po_to_payment : k.p90_days, 1),
    caveats: openCaveat(open),
    source: source(d),
  }
}

export function list_findings(d: Dataset, a: Scope & { limit?: number } = {}) {
  const { f } = scope(d, { ...a, settled_only: true })
  const found = find(apply(d.cube, f), f.flows.length || f.areas.length ? null : d)
  const round = (x: object) =>
    Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'number' ? r(v) : v]))
  return {
    findings: found.slice(0, clamp(a.limit, 8, 40)).map((x) => {
      const row = round(x) as Record<string, unknown>
      delete row.person
      if ('checks' in x) row.checks = x.checks.map(round)
      return row
    }),
    n_findings: found.length,
    method: 'extra = cases beyond the overall rate; minimum effect and z-score, ADR 0009',
    caveats: [
      'A finding says where to look first, not why it happens or who is at fault.',
      'One item can fail several checks, so extra cases of a segment can overlap.',
    ],
  }
}

export function issue_drivers(
  d: Dataset,
  a: Scope & { issue: Issue; by?: 'spend_area' | 'flow' | 'segment'; limit?: number; settled_only?: boolean },
) {
  if (!(a.issue in ISSUES)) throw new Error(`unknown issue ${a.issue}; allowed: ${Object.keys(ISSUES).join(', ')}`)
  const by = a.by ?? 'segment'
  if (!['spend_area', 'flow', 'segment'].includes(by)) throw new Error('by must be one of spend_area, flow, segment')
  const { f, open } = scope(d, { ...a, settled_only: a.settled_only ?? true })
  const ex = excessBy(apply(d.cube, f), a.issue, by === 'spend_area' ? 'area' : by)
  const over = ex.rows.filter((x) => x.excess > 0)
  const total = over.reduce((n, x) => n + x.excess, 0)
  return {
    issue: ISSUE_NAMES[a.issue],
    overall_rate: ex.rows.length ? r(ex.overall) : null,
    segments: over.slice(0, clamp(a.limit, 8, 25)).map((x) => ({
      segment: by === 'segment' ? `${x.area} / ${x.flow}` : x.key,
      cases: x.observed,
      base: x.base,
      rate: r(x.rate),
      expected_cases: r(x.expected, 1),
      excess_cases: r(x.excess, 1),
      share_of_all_excess: r(total ? x.excess / total : null),
    })),
    method: 'excess = observed - base x overall rate; sums to zero over all segments',
    caveats: openCaveat(open),
  }
}

export function month_trend(d: Dataset, a: Scope = {}) {
  const { f } = scope(d, a)
  const cube = apply(d.cube, f)
  const byMonth = groupBy(cube, (x) => x.month)
  return {
    months: monthMaturity(cube).map((m) => {
      const part = byMonth.get(m.month)!
      const settled = (issue: Issue) => (m.is_open ? null : rate(part, issue))
      const dirty = settled('not_clean')
      return {
        month: m.month,
        n_items: m.n_items,
        paid_share: r(m.paid_share),
        is_open: m.is_open,
        straight_through_rate: r(dirty === null ? null : 1 - dirty),
        invoice_before_order_rate: r(settled('invoice_before_po')),
        rework_rate: r(settled('rework')),
      }
    }),
    open_rule: `paid share < ${OPEN_MONTH_RATIO} x median month`,
  }
}

export function vendor_watchlist(d: Dataset, a: { limit?: number } = {}) {
  return {
    vendors: d.risk.slice(0, clamp(a.limit, 10, 50)).map((v) => {
      const p = riskPoints(v, d.settings.weights)
      return {
        rank: v.risk_rank,
        vendor_id: v.vendor_id,
        score: r(v.risk_score, 1),
        n_items: v.n_items,
        invoice_before_order_rate: r(v.after_the_fact_rate),
        rework_rate: r(v.rework_rate),
        payment_block_lifted_rate: r(v.payment_block_rate),
        points: { after_the_fact: r(p.after_the_fact, 1), rework: r(p.rework, 1), payment_block: r(p.payment_block, 1) },
      }
    }),
    n_scored_vendors: d.risk.length,
    weights: d.settings.weights,
    caveats: [
      `Only vendors with at least ${d.settings.vendor_min_items} items are scored.`,
      'A review priority, not a verdict: a high score means look first, not misconduct.',
    ],
  }
}

export function vendor_profile(d: Dataset, a: { vendor_id: string }) {
  const v = d.risk.find((x) => x.vendor_id === a.vendor_id)
  if (!v) {
    throw new Error(
      `${a.vendor_id} is not a scored vendor (fewer than ${d.settings.vendor_min_items} items, or unknown id)`,
    )
  }
  const p = riskPoints(v, d.settings.weights)
  const mid = (key: 'after_the_fact_rate' | 'rework_rate' | 'payment_block_rate') => r(median(d.risk.map((x) => x[key])))
  return {
    vendor_id: v.vendor_id,
    rank: v.risk_rank,
    of_scored_vendors: d.risk.length,
    score: r(v.risk_score, 1),
    n_items: v.n_items,
    points: { after_the_fact: r(p.after_the_fact, 1), rework: r(p.rework, 1), payment_block: r(p.payment_block, 1) },
    signals: {
      after_the_fact_rate: r(v.after_the_fact_rate),
      rework_rate: r(v.rework_rate),
      payment_block_rate: r(v.payment_block_rate),
    },
    median_scored_vendor: {
      after_the_fact_rate: mid('after_the_fact_rate'),
      rework_rate: mid('rework_rate'),
      payment_block_rate: mid('payment_block_rate'),
    },
  }
}

export function framework_what_if(d: Dataset, a: { n_vendors?: number; adoption?: number } = {}) {
  const n = a.n_vendors ?? 10
  const adoption = a.adoption ?? 0.8
  if (!FRAMEWORK_STEPS.includes(n as FrameworkStep)) throw new Error(`n_vendors must be one of ${FRAMEWORK_STEPS.join(', ')}`)
  if (!(adoption >= 0 && adoption <= 1)) throw new Error('adoption must be between 0 and 1')
  const s = frameworkScenario(d.metrics, n as FrameworkStep, adoption)
  return {
    n_vendors: n,
    adoption,
    share_of_cases_at_these_vendors: r(s.share_of_cases_at_these_vendors),
    items_today: s.items_today,
    items_avoided: Math.round(s.items_avoided),
    rate_today: r(s.rate_today),
    rate_after: r(s.rate_after),
    caveats: ['Arithmetic on exported shares; it assumes nothing else changes.'],
  }
}

export function top_paths(d: Dataset, a: { limit?: number } = {}) {
  return {
    paths: d.variants.slice(0, clamp(a.limit, 8, 50)).map((v) => ({
      rank: v.variant_rank,
      steps: steps(v.variant),
      share_of_items: r(v.share_of_items),
      cumulative_share: r(v.cumulative_share),
      straight_through_rate: r(v.clean_rate),
      avg_days_order_to_payment: r(v.avg_days_po_to_payment, 1),
    })),
    n_variants: d.metrics.variants.n_variants,
  }
}

export function sod_rules(d: Dataset) {
  const o = d.metrics.overview
  return {
    rules: d.sod.map((s) => ({
      rule_id: s.rule_id,
      rule: RULES[s.rule_id].rule,
      why_it_matters: RULES[s.rule_id].why,
      n_items: s.n_items,
      n_people: s.n_people,
      share_of_items: r(s.n_items / o.n_items),
      share_of_value: r(o.value_units ? s.value_units / o.value_units : null),
    })),
    caveats: ['One item can break several rules, so rule counts overlap.'],
  }
}

export function slowest_handovers(d: Dataset, a: { limit?: number } = {}) {
  return {
    handovers: slowestHandovers(d.dfg, clamp(a.limit, 5, 15)).map((e) => ({
      from: e.from_activity,
      to: e.to_activity,
      n_items: e.n_items,
      median_days: r(e.median_days, 1),
    })),
    caveats: ['Waits include agreed payment terms: a long wait before payment is not always a delay.'],
  }
}

// --- one description per tool, for Claude ---------------------------------------------------

type Json = Record<string, unknown>
export interface ToolSpec {
  name: string
  description: string
  input_schema: { type: 'object'; properties: Json; required?: string[]; additionalProperties: false }
  run: (d: Dataset, input: never) => unknown
}

const list = (description: string) => ({ type: 'array', items: { type: 'string' }, description })
const FLOWS = list('Flows to keep, exact names from list_dimensions. Leave out for all.')
const AREAS = list('Spend areas to keep, exact names from list_dimensions. Leave out for all.')
const MONTH = { type: 'string', description: 'Order month as YYYY-MM.' }
const SETTLED = { type: 'boolean', description: 'Leave out order months that were still open when the log ended.' }
const LIMIT = { type: 'integer', description: 'How many rows to return.' }
const tool = (name: string, description: string, properties: Json, run: ToolSpec['run'], required?: string[]): ToolSpec => ({
  name,
  description,
  input_schema: { type: 'object', properties, ...(required ? { required } : {}), additionalProperties: false },
  run,
})

export const TOOLS: ToolSpec[] = [
  tool('list_dimensions', 'The values every other tool accepts: flows, spend areas, order months, issues.', {}, list_dimensions),
  tool(
    'get_kpis',
    'Headline KPIs for a slice: straight-through, invoice before order, rework, segregation of duties, days from order to payment.',
    { flows: FLOWS, spend_areas: AREAS, month_from: MONTH, month_to: MONTH, settled_only: SETTLED },
    get_kpis,
  ),
  tool(
    'list_findings',
    'What stands out, found automatically and ranked by extra cases: weak segments, unusual months, vendors, segregation-of-duties rules. Start here for open questions such as "what should we look at first?".',
    { flows: FLOWS, spend_areas: AREAS, limit: LIMIT },
    list_findings,
  ),
  tool(
    'issue_drivers',
    'Where an issue concentrates: segments with more cases than the overall rate predicts. Use it for "why" and "where" questions.',
    {
      issue: { type: 'string', enum: Object.keys(ISSUES), description: 'Which issue to explain.' },
      by: { type: 'string', enum: ['spend_area', 'flow', 'segment'], description: 'segment = spend area x flow (default).' },
      flows: FLOWS,
      spend_areas: AREAS,
      settled_only: SETTLED,
      limit: LIMIT,
    },
    issue_drivers,
    ['issue'],
  ),
  tool('month_trend', 'Per order month: items, paid share, open flag and the main rates. Open months have no rates.', { flows: FLOWS, spend_areas: AREAS }, month_trend),
  tool('vendor_watchlist', 'Vendors ranked by review priority (0-100), with the points each signal adds.', { limit: LIMIT }, vendor_watchlist),
  tool(
    'vendor_profile',
    "One vendor's score and signals next to the median scored vendor.",
    { vendor_id: { type: 'string', description: 'Exact vendor id, such as vendorID_0550.' } },
    vendor_profile,
    ['vendor_id'],
  ),
  tool(
    'framework_what_if',
    'What-if: framework contracts with the N vendors behind most invoices before order. Arithmetic, not a forecast.',
    {
      n_vendors: { type: 'integer', enum: [...FRAMEWORK_STEPS], description: 'Number of vendors.' },
      adoption: { type: 'number', description: "Share (0-1) of those vendors' cases that move to the contract." },
    },
    framework_what_if,
  ),
  tool('top_paths', 'The most common activity sequences, with share, straight-through rate and days.', { limit: LIMIT }, top_paths),
  tool('sod_rules', 'Segregation-of-duties rules with items, number of people and share of order value.', {}, sod_rules),
  tool('slowest_handovers', 'Slowest common hand-overs between two steps (median wait in days).', { limit: LIMIT }, slowest_handovers),
]

/** Run a tool by name with untrusted input: unknown names, keys and wrong types are refused. */
export function runTool(d: Dataset, name: string, input: unknown): unknown {
  const spec = TOOLS.find((t) => t.name === name)
  if (!spec) throw new Error(`unknown tool ${name}`)
  const args = (input ?? {}) as Json
  if (typeof args !== 'object' || Array.isArray(args)) throw new Error('input must be an object')
  const props = spec.input_schema.properties as Record<string, { type: string; enum?: unknown[] }>
  for (const [k, v] of Object.entries(args)) {
    const p = Object.hasOwn(props, k) ? props[k] : undefined
    if (!p) throw new Error(`unknown argument ${k}; allowed: ${Object.keys(props).join(', ') || 'none'}`)
    const ok =
      p.type === 'array'
        ? Array.isArray(v) && v.every((x) => typeof x === 'string')
        : p.type === 'integer'
          ? Number.isInteger(v)
          : typeof v === p.type
    if (!ok) throw new Error(`argument ${k} must be of type ${p.type}`)
    if (p.enum && !p.enum.includes(v)) throw new Error(`argument ${k} must be one of ${p.enum.join(', ')}`)
  }
  for (const k of spec.input_schema.required ?? []) if (!(k in args)) throw new Error(`missing argument ${k}`)
  return spec.run(d, args as never)
}
