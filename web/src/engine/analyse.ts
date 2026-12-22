// The dbt models in TypeScript: from a flat event table to the same bundle that `p2p web` writes.
// tests/engine.test.ts rebuilds the fixture log with this file and compares every number with
// what dbt computed for it, so a visitor's own log is measured with the same rules.

import type { Bundle, Edge, Metrics, VendorRisk } from '../core/types.ts'
import { type Catalog, classify, type Columns, guessRoles, type Role, type Roles, ROLES } from './map.ts'
import { LogError, type Table } from './read.ts'
import { type DateOrder, guessDateOrder, parseAmount, parseDate } from './values.ts'

export interface Options {
  name: string
  columns: Columns
  roles?: Roles
  dateOrder?: DateOrder
  /** Items with an event outside this window are left out and counted. */
  window?: [number, number]
  vendorMinItems?: number
  weights: Bundle['settings']['weights']
  catalog: Catalog
  now?: number
}

export interface Quality {
  n_rows: number
  n_bad_dates: number
  n_missing: number
  date_order_guessed: boolean
}

export interface Coverage {
  roles: Roles
  has: Record<'resource' | 'vendor' | 'area' | 'flow' | 'value', boolean>
}

export interface Analysis {
  bundle: Bundle
  quality: Quality
  coverage: Coverage
}

const SOD: [string, Role, Role][] = [
  ['SOD-1', 'order', 'receipt'],
  ['SOD-2', 'order', 'approve'],
  ['SOD-3', 'invoice', 'release'],
  ['SOD-4', 'invoice', 'pay'],
]
const FLOW_NAMES: Record<string, string> = {
  '3-way match, invoice after GR': '3-way, invoice after GR',
  '3-way match, invoice before GR': '3-way, invoice before GR',
  '2-way match': '2-way',
}
const DAY = 86_400
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Linear interpolation between order statistics, like quantile_cont in SQL. */
export function quantile(values: number[], q: number): number | null {
  if (!values.length) return null
  const s = Float64Array.from(values).sort()
  const pos = (s.length - 1) * q
  const lo = Math.floor(pos)
  return s[lo] + (s[Math.ceil(pos)] - s[lo]) * (pos - lo)
}

const isPerson = (r: string) => r !== '' && r !== 'NONE' && !/^(batch|system|robot|rpa\b)/i.test(r)

interface Item {
  id: string
  flow: string
  area: string
  vendor: string
  month: string
  value: number
  expectsInvoice: boolean
  paid3way: boolean
  completed: boolean
  clean: boolean
  early: boolean
  paidBeforeGr: boolean
  rework: boolean
  sod: boolean
  lifted: boolean
  daysToPay: number | null
  daysInvoiceToPay: number | null
  variant: string
  inScope: boolean
  events: { a: string; t: number; r: string }[]
}

export function countActivities(t: Table, columns: Columns): Map<string, number> {
  const counts = new Map<string, number>()
  for (const r of t.rows) {
    const a = r[columns.activity]
    if (a) counts.set(a, (counts.get(a) ?? 0) + 1)
  }
  return counts
}

export function analyse(t: Table, o: Options): Analysis {
  const c = o.columns
  if (c.case < 0 || c.activity < 0 || c.time < 0) throw new LogError('columns')
  const get = (r: string[], i: number) => (i < 0 ? '' : (r[i] ?? ''))
  const guess = guessDateOrder((function* () { for (const r of t.rows) yield get(r, c.time) })())
  const order = o.dateOrder ?? guess.order
  const counts = countActivities(t, c)
  const roles = o.roles ?? guessRoles(counts)
  const catalog = classify(counts.keys(), o.catalog, roles)
  const quality: Quality = {
    n_rows: t.rows.length,
    n_bad_dates: 0,
    n_missing: 0,
    date_order_guessed: !o.dateOrder && guess.ambiguous,
  }

  // --- events per item, in time order; equal times keep the order of the file
  const byCase = new Map<string, { about: string[]; events: { a: string; t: number; r: string; v: number }[] }>()
  // What is true for the whole item; some exports fill it only once it is known.
  const companyCol = t.columns.findIndex((n) => /^(case:)?(company|buchungskreis|company code)$/i.test(n))
  const aboutCols = [c.flow, c.area, c.vendor, c.order, companyCol]
  for (const r of t.rows) {
    const id = get(r, c.case)
    const a = get(r, c.activity)
    if (!id || !a) {
      quality.n_missing++
      continue
    }
    const time = parseDate(get(r, c.time), order)
    if (Number.isNaN(time)) {
      quality.n_bad_dates++
      continue
    }
    let e = byCase.get(id)
    if (!e) byCase.set(id, (e = { about: aboutCols.map((i) => get(r, i)), events: [] }))
    else for (let k = 0; k < aboutCols.length; k++) e.about[k] ||= get(r, aboutCols[k])
    const v = c.value < 0 ? NaN : parseAmount(get(r, c.value))
    e.events.push({ a, t: Math.floor(time / 1000), r: get(r, c.resource), v })
  }
  if (!byCase.size) throw new LogError('dates')

  const now = o.now ?? Date.now()
  const window = o.window ?? [Date.UTC(2000, 0, 1), now + DAY * 1000]
  const [lo, hi] = [window[0] / 1000, window[1] / 1000]
  // The order step only counts when some item inside the window has it.
  const hasOrder = roles.order !== '' && [...byCase.values()].some((x) => x.events.some((e) => e.a === roles.order) && x.events.every((e) => e.t >= lo && e.t < hi))
  const people = new Set<string>()
  const vendors = new Set<string>()
  const orders = new Set<string>()
  const companies = new Set<string>()
  const conflicts: { rule: string; person: string; item: Item }[] = []
  let nEvents = 0

  const items: Item[] = []
  for (const [id, { about, events }] of byCase) {
    events.sort((a, b) => a.t - b.t)
    nEvents += events.length
    const first: Partial<Record<Role, number>> = {}
    const who: Partial<Record<Role, Set<string>>> = {}
    let value = -Infinity
    let anyValue = -Infinity
    let rework = false
    let inScope = true
    const path: string[] = []
    for (const e of events) {
      if (isPerson(e.r)) people.add(e.r)
      if (e.t < lo || e.t >= hi) inScope = false
      if (catalog[e.a].rework) rework = true
      if (path[path.length - 1] !== e.a) path.push(e.a)
      if (e.v > anyValue) anyValue = e.v
      for (const role of ROLES) {
        if (roles[role] !== e.a) continue
        first[role] ??= e.t
        if (role === 'order' && e.v > value) value = e.v
        if (isPerson(e.r)) (who[role] ??= new Set()).add(e.r)
      }
    }
    const [rawFlow, area, vendor, purchaseOrder, company] = about
    const flow = FLOW_NAMES[rawFlow] ?? (rawFlow || 'All items')
    const known = /^(3-way|2-way|Consignment)/.test(flow)
    const expectsInvoice = flow !== 'Consignment'
    // Without a known match type, only items that did get a receipt can be paid before it.
    const needsReceipt = known ? flow.startsWith('3-way') : first.receipt !== undefined
    // A log without an order step starts its clock at the first event of the item.
    const ordered = hasOrder ? first.order : events[0].t
    const paid = first.pay
    const completed = expectsInvoice && paid !== undefined
    const early = hasOrder && first.vendor_invoice !== undefined && ordered !== undefined && first.vendor_invoice < ordered
    const paidBeforeGr = needsReceipt && paid !== undefined && (first.receipt === undefined || paid < first.receipt)
    const broken = SOD.flatMap(([rule, a, b]) => [...(who[a] ?? [])].filter((p) => who[b]?.has(p)).map((person) => ({ rule, person })))
    if (vendor) vendors.add(vendor)
    if (companyCol >= 0) companies.add(company)
    const item: Item = {
      id,
      flow,
      area: area || '(blank)',
      vendor,
      month: ordered === undefined ? '' : new Date(ordered * 1000).toISOString().slice(0, 7),
      value: Number.isFinite(value) ? value : !hasOrder && Number.isFinite(anyValue) ? anyValue : 0,
      expectsInvoice,
      paid3way: needsReceipt && paid !== undefined,
      completed,
      clean: completed && !rework && !early && !paidBeforeGr && !broken.length,
      early,
      paidBeforeGr,
      rework,
      sod: broken.length > 0,
      lifted: roles.release !== '' && events.some((e) => e.a === roles.release),
      daysToPay: completed && ordered !== undefined ? (paid - ordered) / DAY : null,
      daysInvoiceToPay: first.invoice !== undefined && paid !== undefined && paid >= first.invoice ? (paid - first.invoice) / DAY : null,
      variant: path.join(' > '),
      inScope,
      events,
    }
    items.push(item)
    if (inScope) {
      orders.add(purchaseOrder || id)
      for (const b of broken) conflicts.push({ ...b, item })
    }
  }

  const scope = items.filter((i) => i.inScope)
  if (!scope.length) throw new LogError('dates')
  const count = (list: Item[], f: (i: Item) => boolean) => list.reduce((n, i) => n + (f(i) ? 1 : 0), 0)
  const total = (list: Item[], f: (i: Item) => number) => list.reduce((n, i) => n + f(i), 0)
  const share = (a: number, b: number) => (b ? a / b : null)
  const days = (list: Item[], f: (i: Item) => number | null) => list.map(f).filter((x) => x !== null)

  // --- cube and day bins
  const dated = scope.filter((i) => i.month)
  const sorted = (f: (i: Item) => string) => [...new Set(dated.map(f))].sort(cmp)
  const dims = { flow: sorted((i) => i.flow), spend_area: sorted((i) => i.area), month: sorted((i) => i.month) }
  const at = {
    flow: new Map(dims.flow.map((v, i) => [v, i])),
    area: new Map(dims.spend_area.map((v, i) => [v, i])),
    month: new Map(dims.month.map((v, i) => [v, i])),
  }
  const cells = new Map<string, { k: [number, number, number]; items: Item[] }>()
  for (const i of dated) {
    const k: [number, number, number] = [at.flow.get(i.flow)!, at.area.get(i.area)!, at.month.get(i.month)!]
    const key = k.join()
    const cell = cells.get(key)
    if (cell) cell.items.push(i)
    else cells.set(key, { k, items: [i] })
  }
  const ordering = [...cells.values()].sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2])
  const col = (f: (list: Item[]) => number) => ordering.map((x) => f(x.items))
  const cube: Bundle['cube'] = {
    flow: ordering.map((x) => x.k[0]),
    spend_area: ordering.map((x) => x.k[1]),
    month: ordering.map((x) => x.k[2]),
    n_items: col((l) => l.length),
    value_units: col((l) => total(l, (i) => i.value)),
    n_invoiced_items: col((l) => count(l, (i) => i.expectsInvoice)),
    n_completed: col((l) => count(l, (i) => i.completed)),
    n_clean: col((l) => count(l, (i) => i.clean)),
    n_invoice_before_po: col((l) => count(l, (i) => i.early)),
    invoice_before_po_value_units: col((l) => total(l, (i) => (i.early ? i.value : 0))),
    n_paid_3way: col((l) => count(l, (i) => i.paid3way)),
    n_paid_before_goods_receipt: col((l) => count(l, (i) => i.paidBeforeGr)),
    n_rework: col((l) => count(l, (i) => i.rework)),
    n_sod_conflict_items: col((l) => count(l, (i) => i.sod)),
  }
  const bins: Bundle['days'] = { flow: [], spend_area: [], month: [], day: [], n_items: [] }
  for (const { k, items: list } of ordering) {
    const byDay = new Map<number, number>()
    for (const i of list) {
      if (i.daysToPay === null) continue
      const d = Math.min(Math.floor(i.daysToPay), 365)
      byDay.set(d, (byDay.get(d) ?? 0) + 1)
    }
    for (const [d, n] of [...byDay].sort((a, b) => a[0] - b[0])) {
      bins.flow.push(k[0])
      bins.spend_area.push(k[1])
      bins.month.push(k[2])
      bins.day.push(d)
      bins.n_items.push(n)
    }
  }

  // --- directly-follows graph
  const edges = new Map<string, Map<string, { n: number; items: number; last: Item | null; hours: number[] }>>()
  const touch = (from: string, to: string, item: Item, hours: number | null) => {
    let m = edges.get(from)
    if (!m) edges.set(from, (m = new Map()))
    let e = m.get(to)
    if (!e) m.set(to, (e = { n: 0, items: 0, last: null, hours: [] }))
    e.n++
    if (e.last !== item) {
      e.items++
      e.last = item
    }
    if (hours !== null) e.hours.push(hours)
  }
  for (const i of scope) {
    touch('(start)', i.events[0].a, i, null)
    i.events.forEach((e, k) => {
      const next = i.events[k + 1]
      touch(e.a, next ? next.a : '(end)', i, next ? (next.t - e.t) / 3600 : null)
    })
  }
  const dfg: Edge[] = [...edges].flatMap(([from_activity, m]) =>
    [...m].map(([to_activity, e]) => ({
      from_activity,
      to_activity,
      n_transitions: e.n,
      n_items: e.items,
      median_hours: quantile(e.hours, 0.5),
    })),
  )
  dfg.sort((a, b) => b.n_transitions - a.n_transitions || cmp(a.from_activity, b.from_activity) || cmp(a.to_activity, b.to_activity))

  // --- variants
  const group = (list: Item[], key: (i: Item) => string) => {
    const m = new Map<string, Item[]>()
    for (const i of list) {
      const k = key(i)
      const g = m.get(k)
      if (g) g.push(i)
      else m.set(k, [i])
    }
    return m
  }
  let running = 0
  const variants = [...group(scope, (i) => i.variant)]
    .sort((a, b) => b[1].length - a[1].length || cmp(a[0], b[0]))
    .map(([variant, list], k) => {
      running += list.length
      const d = days(list, (i) => i.daysToPay)
      return {
        variant_rank: k + 1,
        variant,
        n_items: list.length,
        share_of_items: list.length / scope.length,
        cumulative_share: running / scope.length,
        clean_rate: share(count(list, (i) => i.clean), count(list, (i) => i.completed)),
        avg_days_po_to_payment: d.length ? d.reduce((a, b) => a + b, 0) / d.length : null,
      }
    })

  // --- segregation of duties
  const sod = SOD.map(([rule_id]) => {
    const hits = conflicts.filter((x) => x.rule === rule_id)
    return {
      rule_id,
      n_items: new Set(hits.map((x) => x.item)).size,
      n_people: new Set(hits.map((x) => x.person)).size,
      value_units: hits.reduce((n, x) => n + x.item.value, 0),
    }
  })
  const sodTop = SOD.flatMap(([rule_id]) => {
    const byPerson = new Map<string, number>()
    for (const x of conflicts) if (x.rule === rule_id) byPerson.set(x.person, (byPerson.get(x.person) ?? 0) + 1)
    const top = [...byPerson].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0]
    return top ? [{ rule_id, person: top[0], n_items: top[1] }] : []
  })

  // --- rework kinds
  const reworkItems = new Map<string, Item[]>()
  for (const i of scope) {
    if (!i.rework) continue
    for (const a of new Set(i.events.filter((e) => catalog[e.a].rework).map((e) => e.a))) {
      const g = reworkItems.get(a)
      if (g) g.push(i)
      else reworkItems.set(a, [i])
    }
  }
  const rework = [...reworkItems]
    .map(([activity, list]) => ({
      activity,
      n_items: list.length,
      median_days_po_to_payment: quantile(days(list, (i) => i.daysToPay), 0.5),
    }))
    .sort((a, b) => b.n_items - a.n_items || cmp(a.activity, b.activity))

  // --- vendors
  const perVendor = [...group(scope.filter((i) => i.vendor), (i) => i.vendor)].map(([vendor_id, list]) => ({
    vendor_id,
    list,
    value: total(list, (i) => i.value),
    early: count(list, (i) => i.early),
    invoiced: count(list, (i) => i.expectsInvoice),
  }))
  const large = perVendor.filter((v) => v.invoiced >= 30).length
  const minItems = o.vendorMinItems ?? (large >= 5 ? 30 : 5)
  const scored = perVendor
    .filter((v) => v.invoiced >= minItems)
    .map((v) => ({
      ...v,
      a: v.early / v.invoiced,
      r: count(v.list, (i) => i.rework) / v.list.length,
      b: count(v.list, (i) => i.expectsInvoice && i.lifted) / v.invoiced,
    }))
  const scale = (key: 'a' | 'r' | 'b') => {
    const all = scored.map((v) => v[key])
    const min = all.reduce((a, b) => Math.min(a, b), Infinity)
    const span = all.reduce((a, b) => Math.max(a, b), -Infinity) - min
    return (x: number) => (span > 0 ? (x - min) / span : 0)
  }
  const [sa, sr, sb] = [scale('a'), scale('r'), scale('b')]
  const w = o.weights
  const raw = (v: (typeof scored)[number]) => w.after_the_fact * sa(v.a) + w.rework * sr(v.r) + w.payment_block * sb(v.b)
  const risk: VendorRisk[] = scored
    .sort((x, y) => raw(y) - raw(x) || y.value - x.value || cmp(x.vendor_id, y.vendor_id))
    .map((v, k) => ({
      vendor_id: v.vendor_id,
      risk_rank: k + 1,
      risk_score: Math.round(raw(v) * 10) / 10,
      n_items: v.list.length,
      n_invoiced_items: v.invoiced,
      after_the_fact_rate: v.a,
      rework_rate: v.r,
      payment_block_rate: v.b,
      after_the_fact_scaled: sa(v.a),
      rework_scaled: sr(v.r),
      payment_block_scaled: sb(v.b),
    }))

  const allValue = perVendor.reduce((n, v) => n + v.value, 0)
  let cum = 0
  const pareto = perVendor
    .sort((a, b) => b.value - a.value || cmp(a.vendor_id, b.vendor_id))
    .map((v) => {
      const before = allValue ? cum / allValue : 0
      cum += v.value
      return { share: allValue ? v.value / allValue : 0, cum: allValue ? cum / allValue : 0, cls: before < 0.8 ? 'A' : before < 0.95 ? 'B' : 'C' }
    })
  const early = perVendor.reduce((n, v) => n + v.early, 0)
  const byEarly = [...perVendor].sort((a, b) => b.early - a.early || cmp(a.vendor_id, b.vendor_id))
  const topShare = (n: number) => share(byEarly.slice(0, n).reduce((s, v) => s + v.early, 0), early)

  // --- headline numbers
  const nCompleted = count(scope, (i) => i.completed)
  const nInvoiced = count(scope, (i) => i.expectsInvoice)
  const nEarly = count(scope, (i) => i.early)
  const nPaid3 = count(scope, (i) => i.paid3way)
  const nPbr = count(scope, (i) => i.paidBeforeGr)
  const nRework = count(scope, (i) => i.rework)
  const nSod = count(scope, (i) => i.sod)
  const value = total(scope, (i) => i.value)
  const earlyValue = total(scope, (i) => (i.early ? i.value : 0))
  const toPay = (list: Item[]) => days(list, (i) => i.daysToPay)
  const med = (list: Item[]) => quantile(toPay(list), 0.5)
  const [mr, mn] = [med(scope.filter((i) => i.rework)), med(scope.filter((i) => !i.rework))]
  const clsShare = (k: string) => pareto.filter((p) => p.cls === k)

  const metrics: Metrics = {
    overview: {
      n_items: scope.length,
      n_purchase_orders: orders.size,
      value_units: value,
      n_invoiced_items: nInvoiced,
      n_completed: nCompleted,
      clean_rate: share(count(scope, (i) => i.clean), nCompleted),
      n_invoice_before_po: nEarly,
      invoice_before_po_rate: share(nEarly, nInvoiced),
      invoice_before_po_value_units: earlyValue,
      n_paid_before_goods_receipt: nPbr,
      paid_before_goods_receipt_rate: share(nPbr, nPaid3),
      n_rework: nRework,
      rework_rate: share(nRework, scope.length),
      n_sod_conflict_items: nSod,
      median_days_po_to_payment: med(scope),
      p90_days_po_to_payment: quantile(toPay(scope), 0.9),
      median_days_invoice_to_payment: quantile(days(scope, (i) => i.daysInvoiceToPay), 0.5),
      n_items_excluded_bad_dates: items.length - scope.length,
      n_events: nEvents,
      n_people: people.size,
      n_companies: companies.size,
      n_vendors: vendors.size,
      median_days_po_to_payment_rework: mr,
      median_days_po_to_payment_no_rework: mn,
    },
    derived: {
      invoice_before_po_value_share: share(earlyValue, value),
      rework_extra_median_days: mr !== null && mn !== null ? mr - mn : null,
      sod_item_share: share(nSod, scope.length),
    },
    variants: {
      n_variants: variants.length,
      variants_for_80pct: variants.filter((v) => v.cumulative_share <= 0.8).length + 1,
      top_variant_share: variants[0].share_of_items,
      top2_variant_share: variants[1]?.cumulative_share ?? null,
    },
    sod_rules: sod,
    sod_top_person_by_rule: sodTop,
    n_sod_people: new Set(conflicts.map((x) => x.person)).size,
    invoice_before_po_vendors: {
      top_vendor: byEarly[0]?.vendor_id ?? null,
      top_vendor_n_invoice_before_po: byEarly[0]?.early ?? null,
      top_vendor_n_items: byEarly[0]?.list.length ?? null,
      top_vendor_share: topShare(1),
      top3_vendor_share: topShare(3),
      top5_vendor_share: topShare(5),
      top10_vendor_share: topShare(10),
      top25_vendor_share: topShare(25),
    },
    payment_blocks: [...group(scope.filter((i) => i.completed && i.paid3way), (i) => i.flow)]
      .sort((a, b) => cmp(a[0], b[0]))
      .map(([flow, list]) => ({
        flow,
        blocked_share: share(count(list, (i) => i.lifted), list.length),
        median_days_invoice_to_payment_blocked: quantile(days(list.filter((i) => i.lifted), (i) => i.daysInvoiceToPay), 0.5),
        median_days_invoice_to_payment_unblocked: quantile(days(list.filter((i) => !i.lifted), (i) => i.daysInvoiceToPay), 0.5),
      })),
    vendor_pareto: {
      n_vendors: perVendor.length,
      n_class_a: clsShare('A').length,
      n_class_b: clsShare('B').length,
      n_class_c: clsShare('C').length,
      top10_value_share: pareto[9]?.cum ?? null,
      class_a_value_share: pareto.length ? clsShare('A').reduce((n, p) => n + p.share, 0) : null,
    },
  }

  return {
    bundle: {
      name: o.name,
      dims,
      cube,
      days: bins,
      dfg,
      variants: variants.slice(0, 50),
      sod,
      rework,
      risk,
      pareto: { cumulative_share: pareto.map((p) => Math.round(p.cum * 1e6) / 1e6), abc_class: pareto.map((p) => p.cls).join('') },
      settings: { vendor_min_items: minItems, weights: w },
      catalog,
      metrics,
    },
    quality,
    coverage: {
      roles,
      has: {
        resource: c.resource >= 0 && people.size > 0,
        vendor: c.vendor >= 0,
        area: c.area >= 0,
        flow: c.flow >= 0,
        value: c.value >= 0 && value > 0,
      },
    },
  }
}
