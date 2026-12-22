// Answers a parsed question from the governed tools. No text here contains a number that did not
// come out of a tool or the KPI core.

import { apply, div, excessBy, FRAMEWORK_STEPS, groupBy, type Kpis, monthMaturity, settledRange, sliceKpis } from '../core/kpi.ts'
import { findingsFor } from '../core/signals.ts'
import { type Dataset, type Filters, type Issue, NO_FILTERS } from '../core/types.ts'
import type { Dict } from '../i18n/en.ts'
import { describe, placeName } from '../i18n/findings.ts'
import type { Fmt } from '../i18n/format.ts'
import { activityName, areaName, flowName } from '../i18n/names.ts'
import { type MetricId, parse, type Question } from './parse.ts'
import { framework_what_if, slowest_handovers, sod_rules, top_paths, vendor_profile, vendor_watchlist } from './tools.ts'

export type Page = 'briefing' | 'process' | 'controls' | 'vendors' | 'plan' | 'log'

export interface Row {
  label: string
  value: number | null
  text: string
  strong?: boolean
}
export interface Answer {
  question: Question
  text: string
  notes: string[]
  table?: { value: string; rows: Row[] }
  /** Which governed tool or function the numbers came from. */
  source: string
  /** The page that shows the same numbers. No filters means the answer used the whole log. */
  go: { page: Page; filters?: Filters; vendor?: string; issue?: Issue }
  suggest: string[]
}

const MIN_RANK_ITEMS = 100

export const metricValue = (k: Kpis, m: MetricId): number | null =>
  ({
    clean: k.clean_rate,
    not_clean: k.clean_rate === null ? null : 1 - k.clean_rate,
    rework: k.rework_rate,
    invoice_before_po: k.invoice_before_po_rate,
    sod: k.sod_item_share,
    paid_before_gr: k.paid_before_goods_receipt_rate,
    days: k.median_days,
    items: k.n_items,
  })[m]

const metricBase = (k: Kpis, m: MetricId): number =>
  m === 'clean' || m === 'not_clean' || m === 'days' || m === 'paid_before_gr' ? k.n_completed : m === 'invoice_before_po' ? k.n_invoiced_items : k.n_items

export const metricText = (v: number | null, m: MetricId, f: Fmt) => (m === 'days' ? f.days(v) : m === 'items' ? f.n(v) : f.pct(v))

const issueOf = (m: MetricId | null): Issue => (m === null || m === 'clean' || m === 'days' || m === 'items' ? 'not_clean' : m)

export function suggestions(d: Dataset, t: Dict): string[] {
  const s = t.ask.suggest
  const o = d.metrics.overview
  return [
    s.findings,
    ...(o.n_rework ? [s.driversRework] : []),
    ...(o.n_invoice_before_po ? [s.vendors, s.whatIf] : []),
    s.slowest,
    ...(o.n_sod_conflict_items ? [s.sod] : []),
  ]
}

export function answer(raw: string, d: Dataset, t: Dict, f: Fmt, previous: Question | null = null): Answer {
  const q = parse(raw, d, previous)
  const a = t.ask
  const S = a.suggest
  const metric: MetricId = q.metric ?? 'clean'
  const months: Filters['months'] = q.months.length ? [q.months[0], q.months[q.months.length - 1]] : null
  const filters: Filters = { flows: q.flows, areas: q.areas, months }
  const scopeParts = [...q.areas.map((x) => areaName(x, f.lang)), ...q.flows.map((x) => flowName(x, f.lang)), ...(months ? [f.range(months)] : [])]
  const scope = scopeParts.length ? a.scopeIn(scopeParts.join(', ')) : a.scopeAll
  const done = (x: Omit<Answer, 'question' | 'suggest' | 'notes'> & { notes?: string[]; suggest?: string[] }): Answer => ({
    question: q,
    notes: [],
    suggest: [S.findings, S.slowest, S.define],
    ...x,
  })
  const openMonths = (fs: Filters) => {
    const open = monthMaturity(apply(d.cube, { ...fs, months: null })).filter((m) => m.is_open && (!fs.months || (m.month >= fs.months[0] && m.month <= fs.months[1])))
    return open.length ? f.range([open[0].month, open[open.length - 1].month]) : null
  }
  const kpiText = (m: MetricId, k: Kpis, where: string) => {
    const v = metricValue(k, m)
    return v === null ? a.noData(where) : a.kpi[m](metricText(v, m, f), f.n(metricBase(k, m)), where)
  }

  switch (q.intent) {
    case 'define': {
      const def = t.definition[metric]
      const k = sliceKpis(d, NO_FILTERS)
      return done({ text: def.text, notes: [kpiText(metric, k, '')], source: 'get_kpis', go: { page: 'briefing' }, suggest: [S.driversRework, S.findings, S.trend] })
    }

    case 'whatif': {
      const wanted = q.count ?? 10
      const n = FRAMEWORK_STEPS.reduce((best, s) => (Math.abs(s - wanted) < Math.abs(best - wanted) ? s : best))
      const r = framework_what_if(d, { n_vendors: n, adoption: q.share ?? 0.8 })
      return done({
        text: a.whatIf(n, f.pct(r.adoption, 0), f.n(r.items_avoided), f.pct(r.rate_today, 2), f.pct(r.rate_after, 2)),
        notes: [a.whatIfNote],
        source: 'framework_what_if',
        go: { page: 'plan' },
        suggest: [S.vendors, S.driversRework, S.findings],
      })
    }

    case 'vendor': {
      const id = q.vendors[0]
      if (!d.risk.some((v) => v.vendor_id === id)) {
        return done({ text: a.vendorUnknown(id, f.n(d.settings.vendor_min_items)), source: 'vendor_profile', go: { page: 'vendors' }, suggest: [S.vendors, S.findings] })
      }
      const v = vendor_profile(d, { vendor_id: id })
      return done({
        text: a.vendor(id, f.n(v.rank), f.n(v.of_scored_vendors), f.dec(v.score)),
        notes: [a.vendorSignals(f.pct(v.signals.after_the_fact_rate), f.pct(v.signals.rework_rate), f.pct(v.signals.payment_block_rate)), a.watchlistNote],
        source: 'vendor_profile',
        go: { page: 'vendors', vendor: id },
        suggest: [S.vendors, S.whatIf, S.findings],
      })
    }

    case 'vendors': {
      const v = d.metrics.invoice_before_po_vendors
      if (q.metric === 'invoice_before_po' && v.top_vendor && v.top_vendor_share !== null) {
        const steps = [
          [1, v.top_vendor_share],
          [3, v.top3_vendor_share],
          [5, v.top5_vendor_share],
          [10, v.top10_vendor_share],
          [25, v.top25_vendor_share],
        ] as const
        return done({
          text: `${a.topVendor(v.top_vendor, f.pct(v.top_vendor_share, 0), f.n(v.top_vendor_n_invoice_before_po))} ${a.topVendors(f.n(10), f.pct(v.top10_vendor_share, 0))}`,
          table: { value: a.col.share, rows: steps.map(([n, s]) => ({ label: `Top ${n}`, value: s, text: f.pct(s, 0), strong: n === 1 })) },
          source: 'framework_what_if',
          go: { page: 'vendors', vendor: v.top_vendor },
          suggest: [S.whatIf, S.driversRework, S.findings],
        })
      }
      const w = vendor_watchlist(d, { limit: q.count ?? 5 })
      if (!w.vendors.length) return done({ text: a.findingsNone, source: 'vendor_watchlist', go: { page: 'vendors' } })
      const byRework = q.metric === 'rework'
      const list = byRework
        ? [...d.risk].sort((x, y) => y.rework_rate - x.rework_rate).slice(0, q.count ?? 5).map((x) => ({ label: x.vendor_id, value: x.rework_rate, text: f.pct(x.rework_rate) }))
        : w.vendors.map((x) => ({ label: x.vendor_id, value: x.score, text: f.dec(x.score) }))
      return done({
        text: byRework ? a.rank(t.inline.rework, list[0].label, list[0].text, true) : a.watchlist(list[0].label, list[0].text),
        notes: [a.watchlistNote],
        table: { value: byRework ? t.metric.rework : a.col.score, rows: list.map((r, i) => ({ ...r, strong: i === 0 })) },
        source: 'vendor_watchlist',
        go: { page: 'vendors', vendor: list[0].label },
        suggest: [S.vendors, S.whatIf, S.findings],
      })
    }

    case 'paths': {
      const p = top_paths(d, { limit: 5 })
      return done({
        text: a.paths(f.pct(p.paths[0].share_of_items, 0), f.n(p.n_variants), f.n(d.metrics.variants.variants_for_80pct)),
        table: {
          value: a.col.share,
          rows: p.paths.map((x) => ({ label: x.steps.map((s) => activityName(s, f.lang)).join(', '), value: x.share_of_items, text: f.pct(x.share_of_items) })),
        },
        source: 'top_paths',
        go: { page: 'process' },
        suggest: [S.slowest, S.define, S.driversRework],
      })
    }

    case 'slowest': {
      const s = slowest_handovers(d, { limit: 5 }).handovers
      if (!s.length) return done({ text: a.findingsNone, source: 'slowest_handovers', go: { page: 'process' } })
      const name = (x: string) => activityName(x, f.lang)
      return done({
        text: a.slowest(name(s[0].from), name(s[0].to), f.days(s[0].median_days)),
        notes: [a.slowestNote],
        table: { value: a.col.days, rows: s.map((x, i) => ({ label: `${name(x.from)} → ${name(x.to)}`, value: x.median_days, text: f.days(x.median_days), strong: i === 0 })) },
        source: 'slowest_handovers',
        go: { page: 'process' },
        suggest: [S.paths, S.driversRework, S.findings],
      })
    }

    case 'sod': {
      const rules = [...sod_rules(d).rules].sort((x, y) => y.n_items - x.n_items)
      if (!rules[0].n_items) return done({ text: a.findingsNone, source: 'sod_rules', go: { page: 'controls', issue: 'sod' } })
      return done({
        text: a.sod(t.rule[rules[0].rule_id][0], f.n(rules[0].n_items), f.pct(rules[0].share_of_items)),
        notes: [a.sodNote],
        table: { value: a.col.items, rows: rules.map((r, i) => ({ label: t.rule[r.rule_id][0], value: r.n_items, text: f.n(r.n_items), strong: i === 0 })) },
        source: 'sod_rules',
        go: { page: 'controls', issue: 'sod' },
        suggest: [S.findings, S.driversRework, S.whatIf],
      })
    }

    case 'drivers': {
      const issue = issueOf(q.metric)
      const scoped: Filters = { flows: q.flows, areas: q.areas, months: null }
      const span = months ?? settledRange(monthMaturity(apply(d.cube, scoped)))
      const by = q.by === 'flow' ? 'flow' : q.by === 'area' ? 'area' : 'segment'
      const ex = excessBy(apply(d.cube, { ...scoped, months: span }), issue, by).rows.filter((r) => r.excess > 0.5)
      const label = (r: (typeof ex)[number]) => (by === 'segment' ? placeName(r.area, r.flow, f) : by === 'area' ? areaName(r.area, f.lang) : flowName(r.flow, f.lang))
      const total = ex.reduce((n, r) => n + r.excess, 0)
      return done({
        text: ex.length ? a.drivers(t.inline[issue], label(ex[0]), f.n(ex[0].excess), f.pct(div(ex[0].excess, total), 0)) : a.driversNone(t.inline[issue]),
        notes: [a.driversNote],
        table: ex.length ? { value: a.col.extra, rows: ex.slice(0, 5).map((r, i) => ({ label: label(r), value: r.excess, text: f.n(r.excess), strong: i === 0 })) } : undefined,
        source: 'issue_drivers',
        go: { page: 'controls', issue, filters: { ...scoped, months: span } },
        suggest: [S.trend, S.vendors, S.findings],
      })
    }

    case 'rank':
    case 'compare': {
      const m: MetricId = q.metric ?? 'clean'
      const by = q.intent === 'compare' ? (q.areas.length > 1 ? 'area' : q.flows.length > 1 ? 'flow' : 'month') : (q.by ?? 'area')
      const base: Filters = {
        flows: by === 'flow' && q.intent === 'compare' ? [] : q.flows,
        areas: by === 'area' && q.intent === 'compare' ? [] : q.areas,
        months: by === 'month' ? null : months,
      }
      const keys = [...groupBy(apply(d.cube, base), (r) => r[by]).keys()]
      const open = new Set(monthMaturity(apply(d.cube, base)).filter((x) => x.is_open).map((x) => x.month))
      const rows = keys
        .map((key) => {
          const one: Filters = { ...base, ...(by === 'area' ? { areas: [key] } : by === 'flow' ? { flows: [key] } : { months: [key, key] as [string, string] }) }
          const k = sliceKpis(d, one)
          return { key, k, v: metricValue(k, m), label: by === 'area' ? areaName(key, f.lang) : by === 'flow' ? flowName(key, f.lang) : f.month(key) }
        })
        .filter((r) => r.v !== null)
      if (q.intent === 'compare') {
        const wanted = by === 'area' ? q.areas : by === 'flow' ? q.flows : q.months
        const two = wanted.map((w) => rows.find((r) => r.key === w)).filter((r) => r !== undefined)
        if (two.length < 2) return done({ text: a.noData(scope), source: 'get_kpis', go: { page: 'controls', issue: issueOf(m) } })
        return done({
          text: a.compare(t.inline[m], two[0].label, metricText(two[0].v, m, f), two[1].label, metricText(two[1].v, m, f)),
          notes: by === 'month' && two.some((r) => open.has(r.key)) ? [a.openNote(openMonths(base)!)] : [],
          table: { value: t.metric[m], rows: two.map((r) => ({ label: r.label, value: r.v, text: metricText(r.v, m, f) })) },
          source: 'get_kpis',
          go: { page: 'controls', issue: issueOf(m), filters: base },
          suggest: [S.driversRework, S.trend, S.findings],
        })
      }
      const fair = rows
        .filter((r) => metricBase(r.k, m) >= MIN_RANK_ITEMS && !(by === 'month' && open.has(r.key)))
        .sort((x, y) => (q.high ? y.v! - x.v! : x.v! - y.v!))
      if (!fair.length) return done({ text: a.noData(scope), source: 'get_kpis', go: { page: 'controls' } })
      return done({
        text: a.rank(t.inline[m], fair[0].label, metricText(fair[0].v, m, f), q.high),
        notes: [a.rankNote(f.n(MIN_RANK_ITEMS))],
        table: { value: t.metric[m], rows: fair.slice(0, q.count ?? 5).map((r, i) => ({ label: r.label, value: r.v, text: metricText(r.v, m, f), strong: i === 0 })) },
        source: 'get_kpis',
        go: { page: 'controls', issue: issueOf(m), filters: base },
        suggest: [S.driversRework, S.trend, S.findings],
      })
    }

    case 'trend': {
      const m: MetricId = q.metric ?? 'clean'
      const base: Filters = { flows: q.flows, areas: q.areas, months: null }
      const maturity = monthMaturity(apply(d.cube, base))
      const inside = (x: string) => !months || q.months.length < 2 || (x >= months[0] && x <= months[1])
      const rows = maturity
        .filter((x) => !x.is_open && inside(x.month))
        .map((x) => ({ month: x.month, v: metricValue(sliceKpis(d, { ...base, months: [x.month, x.month] }), m) }))
        .filter((x) => x.v !== null)
      if (rows.length < 2) return done({ text: a.noData(scope), source: 'month_trend', go: { page: 'controls', issue: issueOf(m) } })
      const [first, last] = [rows[0], rows[rows.length - 1]]
      const open = openMonths(base)
      return done({
        text: a.trend(t.inline[m], f.month(first.month, 'long'), metricText(first.v, m, f), f.month(last.month, 'long'), metricText(last.v, m, f)),
        notes: open ? [a.trendNote(open)] : [],
        table: { value: t.metric[m], rows: rows.map((r) => ({ label: f.month(r.month), value: r.v, text: metricText(r.v, m, f) })) },
        source: 'month_trend',
        go: { page: 'controls', issue: issueOf(m), filters: base },
        suggest: [S.driversRework, S.findings, S.slowest],
      })
    }

    case 'kpi': {
      const k = sliceKpis(d, filters)
      const notes: string[] = []
      if (metric === 'days' && k.p90_days !== null) notes.push(a.p90(f.days(k.p90_days)))
      if (metric === 'invoice_before_po' && k.invoice_before_po_value_share !== null) notes.push(a.valueShare(f.pct(k.invoice_before_po_value_share)))
      if (scopeParts.length && metric !== 'items') notes.push(a.overall(metricText(metricValue(sliceKpis(d, NO_FILTERS), metric), metric, f)))
      const open = openMonths(filters)
      if (open && metric !== 'items') notes.push(a.openNote(open))
      return done({ text: kpiText(metric, k, scope), notes, source: 'get_kpis', go: { page: 'briefing', filters }, suggest: [S.driversRework, S.trend, S.findings] })
    }

    case 'overview': {
      const k = sliceKpis(d, filters)
      const all = sliceKpis(d, NO_FILTERS)
      const shown: MetricId[] = ['clean', 'rework', 'invoice_before_po', 'sod', 'days']
      const open = openMonths(filters)
      return done({
        text: k.n_items ? `${a.kpi.items(f.n(k.n_items), '', scope)} ${k.clean_rate === null ? '' : kpiText('clean', k, '')}`.trim() : a.noData(scope),
        notes: [...(k.clean_rate === null ? [] : [a.overall(metricText(metricValue(all, 'clean'), 'clean', f))]), ...(open ? [a.openNote(open)] : [])],
        table: k.n_items ? { value: a.col.value, rows: shown.map((m) => ({ label: t.metric[m], value: null, text: metricText(metricValue(k, m), m, f) })) } : undefined,
        source: 'get_kpis',
        go: { page: 'briefing', filters },
        suggest: [S.driversRework, S.findings, S.trend],
      })
    }

    case 'dimensions':
      return done({
        text: a.dimensions(f.n(d.dims.spend_area.length), f.n(d.dims.flow.length), f.month(d.dims.month[0], 'long'), f.month(d.dims.month[d.dims.month.length - 1], 'long')),
        source: 'list_dimensions',
        go: { page: 'controls' },
      })

    case 'findings': {
      const found = findingsFor(d, filters)
      const words = found.slice(0, 5).map((x) => describe(x, t, f))
      return done({
        text: found.length ? a.findings(words[0].title, found.length) : a.findingsNone,
        notes: words.length ? [words[0].step] : [],
        table: found.length ? { value: a.col.extra, rows: words.map((w, i) => ({ label: w.title, value: found[i].extra, text: f.n(found[i].extra), strong: i === 0 })) } : undefined,
        source: 'list_findings',
        go: { page: 'briefing', filters },
        suggest: [S.driversRework, S.vendors, S.whatIf],
      })
    }

    default:
      return done({ text: a.unknown, source: '', go: { page: 'briefing' }, suggest: suggestions(d, t) })
  }
}
