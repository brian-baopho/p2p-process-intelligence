// The shape of one analysed event log. Two producers write it: `p2p web` (Python, from the dbt
// results) and src/engine/analyse.ts (in the browser, from a file the visitor drops in).

export type Issue = 'not_clean' | 'rework' | 'invoice_before_po' | 'sod' | 'paid_before_gr'
export type Stage = 'requisition' | 'order' | 'receipt' | 'invoice' | 'payment'
export type StageOrRework = Stage | 'rework'

export interface CubeColumns {
  flow: number[]
  spend_area: number[]
  month: number[]
  n_items: number[]
  value_units: number[]
  n_invoiced_items: number[]
  n_completed: number[]
  n_clean: number[]
  n_invoice_before_po: number[]
  invoice_before_po_value_units: number[]
  n_paid_3way: number[]
  n_paid_before_goods_receipt: number[]
  n_rework: number[]
  n_sod_conflict_items: number[]
}

export interface Edge {
  from_activity: string
  to_activity: string
  n_transitions: number
  n_items: number
  median_hours: number | null
}

export interface Variant {
  variant_rank: number
  variant: string
  n_items: number
  share_of_items: number
  cumulative_share: number
  clean_rate: number | null
  avg_days_po_to_payment: number | null
}

export interface VendorRisk {
  vendor_id: string
  risk_rank: number
  risk_score: number
  n_items: number
  n_invoiced_items: number
  after_the_fact_rate: number
  rework_rate: number
  payment_block_rate: number
  after_the_fact_scaled: number
  rework_scaled: number
  payment_block_scaled: number
}

export interface Overview {
  n_items: number
  n_purchase_orders: number
  value_units: number | null
  n_invoiced_items: number
  n_completed: number
  clean_rate: number | null
  n_invoice_before_po: number
  invoice_before_po_rate: number | null
  invoice_before_po_value_units: number
  n_paid_before_goods_receipt: number
  paid_before_goods_receipt_rate: number | null
  n_rework: number
  rework_rate: number | null
  n_sod_conflict_items: number
  median_days_po_to_payment: number | null
  p90_days_po_to_payment: number | null
  median_days_invoice_to_payment: number | null
  n_items_excluded_bad_dates: number
  n_events: number
  n_people: number
  n_companies: number
  n_vendors: number
  median_days_po_to_payment_rework: number | null
  median_days_po_to_payment_no_rework: number | null
}

export interface Metrics {
  overview: Overview
  derived: {
    invoice_before_po_value_share: number | null
    rework_extra_median_days: number | null
    sod_item_share: number | null
  }
  variants: {
    n_variants: number
    variants_for_80pct: number
    top_variant_share: number | null
    top2_variant_share: number | null
  }
  sod_rules: { rule_id: string; n_items: number; n_people: number; value_units: number }[]
  sod_top_person_by_rule: { rule_id: string; person: string; n_items: number }[]
  n_sod_people: number
  invoice_before_po_vendors: {
    top_vendor: string | null
    top_vendor_n_invoice_before_po: number | null
    top_vendor_n_items: number | null
    top_vendor_share: number | null
    top3_vendor_share: number | null
    top5_vendor_share: number | null
    top10_vendor_share: number | null
    top25_vendor_share: number | null
  }
  payment_blocks: {
    flow: string
    blocked_share: number | null
    median_days_invoice_to_payment_blocked: number | null
    median_days_invoice_to_payment_unblocked: number | null
  }[]
  vendor_pareto: {
    n_vendors: number
    n_class_a: number
    n_class_b: number
    n_class_c: number
    top10_value_share: number | null
    class_a_value_share: number | null
  }
}

export interface Bundle {
  name: string
  dims: { flow: string[]; spend_area: string[]; month: string[] }
  cube: CubeColumns
  days: { flow: number[]; spend_area: number[]; month: number[]; day: number[]; n_items: number[] }
  dfg: Edge[]
  variants: Variant[]
  sod: { rule_id: string; n_items: number; n_people: number; value_units: number }[]
  rework: { activity: string; n_items: number; median_days_po_to_payment: number | null }[]
  risk: VendorRisk[]
  pareto: { cumulative_share: number[]; abc_class: string }
  settings: {
    vendor_min_items: number
    weights: { after_the_fact: number; rework: number; payment_block: number }
  }
  catalog: Record<string, { stage: Stage; rework: boolean }>
  metrics: Metrics
}

export interface CubeRow {
  flow: string
  area: string
  month: string
  n_items: number
  value_units: number
  n_invoiced_items: number
  n_completed: number
  n_clean: number
  n_not_clean: number
  n_invoice_before_po: number
  invoice_before_po_value_units: number
  n_paid_3way: number
  n_paid_before_goods_receipt: number
  n_rework: number
  n_sod_conflict_items: number
}

export interface DayRow {
  flow: string
  area: string
  month: string
  day: number
  n: number
}

/** A bundle unpacked into rows, ready for the KPI functions. */
export interface Dataset extends Omit<Bundle, 'cube' | 'days'> {
  cube: CubeRow[]
  days: DayRow[]
}

export interface Filters {
  flows: string[]
  areas: string[]
  /** First and last order month, both included, as YYYY-MM. */
  months: [string, string] | null
}

export const NO_FILTERS: Filters = { flows: [], areas: [], months: null }
