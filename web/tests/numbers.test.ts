// The browser counts items; dbt counts items. Both must agree, for the main numbers in
// reports/metrics.json and for many combinations of filters computed by app/kpi_core.py.

import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { itemName, NEVER, vendorId } from '../src/data/items.ts'
import { groups, openMonths, rate, share, shareBy, span, spanBy, valueShare } from '../src/engine/measure.ts'
import { select, type Filter } from '../src/engine/select.ts'
import { whatIf } from '../src/engine/whatif.ts'
import { company } from './data.ts'
import golden from './golden/real.json'

const metrics = JSON.parse(readFileSync(new URL('../../reports/metrics.json', import.meta.url), 'utf8'))
const { items } = company
const o = metrics.overview

describe('main numbers equal reports/metrics.json', () => {
  test('counts and rates', () => {
    expect(items.n).toBe(o.n_items)
    expect(share(items, 'changed')).toEqual({ hit: o.n_rework, base: o.n_items })
    expect(share(items, 'early')).toEqual({ hit: o.n_invoice_before_po, base: o.n_invoiced_items })
    expect(share(items, 'duties').hit).toBe(o.n_sod_conflict_items)
    expect(share(items, 'prepaid').hit).toBe(o.n_paid_before_goods_receipt)
    expect(rate(share(items, 'prepaid'))).toBeCloseTo(o.paid_before_goods_receipt_rate, 12)
    expect(share(items, 'clean').base).toBe(o.n_completed)
    expect(rate(share(items, 'clean'))).toBeCloseTo(o.clean_rate, 12)
    expect(share(items, 'problem').hit).toBe(51_696)
  })

  test('order values', () => {
    let sum = 0
    for (const v of items.value!) sum += v
    expect(sum).toBe(o.value_units)
    expect(rate(valueShare(items, 'early'))).toBeCloseTo(metrics.derived.invoice_before_po_value_share, 12)
  })

  test('large and small vendors', () => {
    const { of, names } = items.dims.vendor
    const value = new Float64Array(names.length)
    const kind = new Map<number, number>()
    for (let i = 0; i < items.n; i++) {
      value[of[i]] += items.value![i]
      kind.set(of[i], items.dims.class!.of[i])
    }
    // The ten largest vendors, and how many are A, B and C.
    expect(value.sort().slice(-10).reduce((a, b) => a + b) / o.value_units).toBeCloseTo(metrics.vendor_pareto.top10_value_share, 12)
    expect([0, 1, 2].map((k) => [...kind.values()].filter((x) => x === k).length)).toEqual(['a', 'b', 'c'].map((k) => metrics.vendor_pareto[`n_class_${k}`]))
  })

  test('times', () => {
    expect(span(items, 'order_paid').median).toBeCloseTo(o.median_days_po_to_payment, 9)
    expect(span(items, 'order_paid').p90).toBeCloseTo(o.p90_days_po_to_payment, 9)
    expect(span(items, 'booked_paid').median).toBeCloseTo(o.median_days_invoice_to_payment, 9)
    const changed = select(items, [{ check: 'changed' }])
    const steady = select(items, [{ check: 'changed', not: true }])
    expect(span(items, 'order_paid', changed).median).toBeCloseTo(o.median_days_po_to_payment_rework, 9)
    expect(span(items, 'order_paid', steady).median).toBeCloseTo(o.median_days_po_to_payment_no_rework, 9)
  })

  test('by flow', () => {
    const clean = shareBy(items, 'clean', groups(items, 'flow'))
    const early = shareBy(items, 'early', groups(items, 'flow'))
    const days = spanBy(items, 'order_paid', groups(items, 'flow'))
    for (const f of metrics.by_flow) {
      const at = clean.findIndex((g) => g.name === f.flow)
      expect(clean[at].items).toBe(f.n_items)
      expect(clean[at].base).toBe(f.n_completed)
      expect(early[at].hit).toBe(f.n_invoice_before_po)
      if (f.n_completed) {
        expect(rate(clean[at])).toBeCloseTo(f.clean_rate, 12)
        expect(days[at].median).toBeCloseTo(f.median_days_po_to_payment, 9)
      }
    }
  })

  test('payment blocks', () => {
    for (const f of metrics.payment_blocks) {
      const flow: Filter = [{ by: 'flow', is: [f.flow] }]
      const booked = share(items, 'blocked', select(items, flow))
      expect(rate(booked)).toBeGreaterThan(0)
      const blocked = span(items, 'booked_paid', select(items, [...flow, { step: 'Remove Payment Block' }]))
      expect(blocked.median).toBeCloseTo(f.median_days_invoice_to_payment_blocked, 9)
    }
  })

  test('two duties in one hand', () => {
    metrics.sod_rules.forEach((r: { n_items: number }, k: number) => {
      let n = 0
      for (const m of select(items, [{ rule: k + 1 }])) n += m
      expect(n).toBe(r.n_items)
    })
  })

  test('early invoices per vendor', () => {
    const v = metrics.invoice_before_po_vendors
    const by = shareBy(items, 'early', groups(items, 'vendor')).sort((a, b) => b.hit - a.hit)
    expect(by[0]).toMatchObject({ name: v.top_vendor, hit: v.top_vendor_n_invoice_before_po, items: v.top_vendor_n_items })
    const ten = by.slice(0, 10).reduce((s, g) => s + g.hit, 0)
    expect(ten / o.n_invoice_before_po).toBeCloseTo(v.top10_vendor_share, 12)
  })

  test('kinds of change', () => {
    for (const r of metrics.top_rework) {
      const mask = select(items, [{ step: r.activity }])
      expect(mask.reduce((s, x) => s + x, 0)).toBe(r.n_items)
      expect(span(items, 'order_paid', mask).median).toBeCloseTo(r.median_days_po_to_payment, 9)
    }
  })

  test('paths', () => {
    const counts = new Uint32Array(items.paths!.from.length - 1)
    for (const v of items.paths!.of) counts[v]++
    expect(counts.length).toBe(metrics.variants.n_variants)
    expect(counts[0] / items.n).toBeCloseTo(metrics.variants.top_variant_share, 12)
  })
})

describe('filters equal app/kpi_core.py', () => {
  test.each(golden.slices.map((s) => [`${s.flows} | ${s.areas} | ${s.months}`, s] as const))('%s', (_, s) => {
    const filter: Filter = []
    if (s.flows.length) filter.push({ by: 'flow', is: s.flows })
    if (s.areas.length) filter.push({ by: 'area', is: s.areas })
    const wide = select(items, filter)
    expect([...openMonths(items, wide)].sort()).toEqual(s.open)
    const mask = s.months ? select(items, [...filter, { ordered: [s.months[0], s.months[1]] }]) : wide
    const k = s.kpis as Record<string, number | null>
    expect(mask.reduce((a, b) => a + b, 0)).toBe(k.n_items)
    expect(share(items, 'changed', mask).hit).toBe(k.n_rework)
    expect(share(items, 'early', mask).hit).toBe(k.n_invoice_before_po)
    expect(share(items, 'prepaid', mask).hit).toBe(k.n_paid_before_goods_receipt)
    expect(share(items, 'duties', mask).hit).toBe(k.n_sod_conflict_items)
    expect(share(items, 'clean', mask).base).toBe(k.n_completed)
    if (k.clean_rate !== null) expect(rate(share(items, 'clean', mask))).toBeCloseTo(k.clean_rate, 12)
    // The cube keeps days in whole bins, so its median may be off by less than a day.
    if (k.median_days !== null) expect(Math.abs(span(items, 'order_paid', mask).median - k.median_days)).toBeLessThan(1)
  })
})

describe('what if', () => {
  const six = [197, 316, 176, 269, 555, 673].map(vendorId)
  const early = shareBy(items, 'early', groups(items, 'vendor'))
    .sort((a, b) => b.hit - a.hit)
    .slice(0, 10)
    .map((g) => g.name)
  const fixes = [
    { check: 'early', where: [{ by: 'vendor', is: early }] },
    { check: 'changed', where: [{ by: 'area', is: ['Trading & End Products'] }, { by: 'vendor', is: six }] },
    { check: 'duties', where: [] },
  ] as Parameters<typeof whatIf>[1]

  test('three fixes together reach more items than one by one', () => {
    const r = whatIf(items, fixes)
    expect(r.before).toBe(51_696)
    expect(r.back).toBe(11_987)
    expect(r.alone.reduce((a, b) => a + b, 0)).toBe(11_621)
    expect(r.together).toBe(366)
    expect(r.moved.reduce((a, b) => a + b, 0)).toBe(r.back)
  })

  test('the original items stay as they were', () => {
    whatIf(items, fixes)
    expect(share(items, 'changed').hit).toBe(o.n_rework)
  })

  test('fixing everything leaves nothing', () => {
    const all = whatIf(items, items.checks.map((check) => ({ check, where: [] })))
    expect(all.after).toBe(0)
    expect(rate(share(all.items, 'clean'))).toBe(1)
  })
})

test('one item can be followed step by step', () => {
  const { steps, paths, times } = items
  const i = items.bits.findIndex((b) => (b & 2) > 0)
  expect(itemName(items, i)).toMatch(/^\d{10}_\d{5}$/)
  const n = steps!.from[i + 1] - steps!.from[i]
  expect(n).toBe(paths!.from[paths!.of[i] + 1] - paths!.from[paths!.of[i]])
  for (let k = steps!.from[i] + 1; k < steps!.from[i + 1]; k++) expect(steps!.day[k]).toBeGreaterThanOrEqual(steps!.day[k - 1])
  expect(times!.bill[i]).toBeLessThan(times!.po[i])
  expect(times!.bill[i]).not.toBe(NEVER)
})
