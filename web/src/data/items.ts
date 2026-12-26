// The whole company as columns: one entry per purchase order item. The app never works on
// aggregates, so every filter, question and "what if" is counted item by item.

import { openPack } from './pack.ts'

/** Marks a step that never happened. */
export const NEVER = -1

export interface Dimension {
  names: string[]
  of: Uint8Array | Uint16Array
}

/** `class`: vendors in an ABC analysis by order value, see addClasses. */
export type DimensionId = 'vendor' | 'area' | 'type' | 'flow' | 'subarea' | 'document' | 'company' | 'class'

/** Minutes since `epoch`, or NEVER. */
export interface Times {
  po: Int32Array
  goods: Int32Array
  bill: Int32Array
  booked: Int32Array
  paid: Int32Array
}
export type Milestone = keyof Times

export interface Activity {
  name: string
  stage: string
  /** The step changes or reverses something that was already done (ADR 0003). */
  changes: boolean
  events: number
  items: number
  batch: number
  person: number
}

export interface Paths {
  activities: Activity[]
  /** Path number per item, 0 = most common. */
  of: Uint16Array | Uint32Array
  /** Steps of path p are `steps[from[p] .. from[p + 1]]`, as activity numbers. */
  from: Uint32Array
  steps: Uint8Array
}

export interface Steps {
  /** Steps of item i are `day[from[i] .. from[i + 1]]`, days since `epoch`. They match its path. */
  from: Uint32Array
  day: Uint16Array
  /** How many more times the same step followed right after it: 11 for twelve receipts in a row. */
  repeat: Uint16Array | Uint8Array
  /** Document number per item (an index into `orders`) and item number, as in the source. */
  order: Uint32Array
  orders: Float64Array | string[]
  no: Uint16Array | string[]
}

/** The item's own name in the source log, e.g. 4507001369_00010. */
export function itemName({ steps }: Items, i: number): string {
  if (!steps) return ''
  const no = steps.no[i]
  return `${steps.orders[steps.order[i]]}${no === '' ? '' : `_${String(no).padStart(5, '0')}`}`
}
/** The two parts of that name as people write them: order 4507001369, item 10. */
export function itemParts({ steps }: Items, i: number): { order: string; no: string } {
  if (!steps) return { order: '', no: '' }
  return { order: String(steps.orders[steps.order[i]]), no: String(steps.no[i]).replace(/^0+(?=.)/, '') }
}

/** Plain data only (typed arrays, lists, strings), so a worker can hand it over as it is. */
export interface Items {
  source: 'company' | 'file'
  /** What to call the data, e.g. the file name. */
  title: string
  n: number
  epoch: number
  dims: Partial<Record<DimensionId, Dimension>> & Record<'vendor' | 'area' | 'type' | 'flow', Dimension>
  /** Bits 0-3: the four checks; bit 4: paid; bits 8-11: which duties rule was broken. */
  bits: Uint16Array
  /** Which checks this data can support; a file without a user column cannot show duties. */
  checks: Check[]
  times?: Times
  paths?: Paths
  steps?: Steps
  /** Anonymised units, not euros: only shares mean something. */
  value?: Float64Array
}

export const CHECKS = ['changed', 'early', 'duties', 'prepaid'] as const
export type Check = (typeof CHECKS)[number]
export const BIT: Record<Check, number> = { changed: 1, early: 2, duties: 4, prepaid: 8 }
export const ANY_CHECK = 15
export const PAID = 16
export const RULE_SHIFT = 8

export interface Overview {
  n_items: number
  n_purchase_orders: number
  n_events: number
  n_vendors: number
  n_people: number
  n_items_excluded_bad_dates: number
  [name: string]: number
}

/** Facts about the public dataset that are not derived from the items in the browser. */
export interface CompanyFacts {
  generated: string
  dataset: { name: string; author: string; publisher: string; doi: string; licence: string }
  overview: Overview
  variants: { n_variants: number; variants_for_80pct: number; top_variant_share: number }
  duties: { people: number; items_top5_people: number; rules: { id: string; items: number; people: number }[] }
  areaClass: string[]
}

/** What the first screen needs before the times arrive. */
export interface Sketch {
  /** Usual days from order to goods per vendor, -1 when unknown. */
  wait: Int32Array
  /** Usual days a vendor's early invoices are early, -1 when there are none. */
  early: Int32Array
  firstDay: number
  ordersPerDay: Uint16Array
}

export interface Company {
  items: Items
  facts: CompanyFacts
  sketch: Sketch
}

interface CoreHead {
  n: number
  generated_at: string
  dataset: CompanyFacts['dataset']
  epoch: string
  vendors: number[]
  areas: string[]
  area_class: string[]
  types: string[]
  flows: string[]
  first_order_day: number
  overview: Overview
  variants: CompanyFacts['variants']
  duties: CompanyFacts['duties']
}

export const vendorId = (n: number) => `vendorID_${String(n).padStart(4, '0')}`

export function readCore(buffer: ArrayBuffer): Company {
  const pack = openPack<CoreHead>(buffer)
  const h = pack.head
  const n = h.n
  const count = pack.read('count', Uint32Array)
  const spread = <T extends Uint8Array | Uint16Array>(name: string, into: new (n: number) => T): T => {
    const runs = pack.read(name, into)
    const out = new into(n)
    for (let r = 0, at = 0; r < runs.length; r++) out.fill(runs[r], at, (at += count[r]))
    return out
  }
  return {
    items: {
      source: 'company',
      title: h.dataset.name,
      n,
      epoch: Date.parse(h.epoch + 'Z'),
      dims: {
        vendor: { names: h.vendors.map(vendorId), of: spread('vendor', Uint16Array) },
        area: { names: h.areas, of: spread('area', Uint8Array) },
        type: { names: h.types, of: spread('type', Uint8Array) },
        flow: { names: h.flows, of: spread('flow', Uint8Array) },
      },
      bits: spread('bits', Uint16Array),
      checks: [...CHECKS],
    },
    facts: {
      generated: h.generated_at,
      dataset: h.dataset,
      overview: h.overview,
      variants: h.variants,
      duties: h.duties,
      areaClass: h.area_class,
    },
    sketch: {
      wait: pack.read('vendor_wait', Int32Array),
      early: pack.read('vendor_early', Int32Array),
      firstDay: h.first_order_day,
      ordersPerDay: pack.read('orders_per_day', Uint16Array),
    },
  }
}

const cumulative = (lengths: ArrayLike<number>): Uint32Array => {
  const from = new Uint32Array(lengths.length + 1)
  for (let i = 0; i < lengths.length; i++) from[i + 1] = from[i] + lengths[i]
  return from
}

export function addPaths(items: Items, buffer: ArrayBuffer): void {
  const pack = openPack<{ subareas: string[]; documents: string[]; companies: string[]; activities: Activity[] }>(buffer)
  items.paths = {
    activities: pack.head.activities,
    of: pack.read('variant', Uint16Array),
    from: cumulative(pack.read('variant_length', Uint16Array)),
    steps: pack.read('variant_steps', Uint8Array),
  }
  items.dims.subarea = { names: pack.head.subareas, of: pack.read('subarea', Uint8Array) }
  items.dims.document = { names: pack.head.documents, of: pack.read('document', Uint8Array) }
  items.dims.company = { names: pack.head.companies, of: pack.read('company', Uint8Array) }
}

export function addTimes(items: Items, buffer: ArrayBuffer): void {
  const pack = openPack<object>(buffer)
  const po = pack.read('po', Int32Array)
  const after = (name: Milestone): Int32Array => {
    const t = pack.read(name, Int32Array)
    const low = pack.low(name) - 1
    for (let i = 0; i < t.length; i++) t[i] = t[i] ? po[i] + t[i] + low : NEVER
    return t
  }
  items.times = { po, goods: after('goods'), bill: after('bill'), booked: after('booked'), paid: after('paid') }
}

export function addValues(items: Items, buffer: ArrayBuffer): void {
  items.value = openPack<object>(buffer).read('value', Float64Array)
  addClasses(items)
}

/** A = the vendors behind the first 80% of the order value, B = the next 15%, C = the rest. */
export const CLASS_ENDS = [0.8, 0.95]
/**
 * The classes of kpi_vendor_pareto.sql: what counts is the share of all larger vendors, so the
 * vendor that crosses the 80% is still an A vendor.
 */
export function addClasses(items: Items): void {
  const { value } = items
  const { names, of } = items.dims.vendor
  if (!value || !names.some((x) => x)) return
  const sum = new Float64Array(names.length)
  for (let k = 0; k < items.n; k++) sum[of[k]] += value[k]
  const all = sum.reduce((a, b) => a + b, 0)
  const kind = new Uint8Array(names.length)
  let before = 0
  for (const k of names.map((_, k) => k).sort((a, b) => sum[b] - sum[a] || (names[a] < names[b] ? -1 : 1))) {
    kind[k] = CLASS_ENDS.filter((end) => before >= end * all).length
    before += sum[k]
  }
  items.dims.class = { names: ['A', 'B', 'C'], of: Uint8Array.from(of, (v) => kind[v]) }
}

export function addSteps(items: Items, buffer: ArrayBuffer): void {
  const pack = openPack<object>(buffer)
  const paths = items.paths
  if (!paths) throw new Error('Paths must be loaded before steps')
  const lengths = new Uint16Array(items.n)
  for (let i = 0; i < items.n; i++) lengths[i] = paths.from[paths.of[i] + 1] - paths.from[paths.of[i]]
  const from = cumulative(lengths)
  const first = pack.read('first_day', Uint16Array)
  const day = pack.read('day_delta', Uint16Array)
  for (let i = 0; i < items.n; i++) {
    let d = first[i]
    for (let k = from[i]; k < from[i + 1]; k++) day[k] = d += day[k]
  }
  items.steps = {
    from,
    day,
    repeat: pack.read('repeat', Uint16Array),
    order: pack.read('order', Uint32Array),
    orders: pack.read('order_ids', Float64Array), // document numbers need 33 bits
    no: pack.read('item_no', Uint16Array),
  }
}
