// The sample file behind "Try it with a sample file": German column names, step names and dates.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { unpack } from '../src/core/kpi.ts'
import { plan, DEFAULT_PLAN } from '../src/core/plan.ts'
import { findingsFor } from '../src/core/signals.ts'
import { type Bundle, NO_FILTERS } from '../src/core/types.ts'
import bundle from '../src/data/p2p.json'
import { analyse } from '../src/engine/analyse.ts'
import { guessColumns } from '../src/engine/map.ts'
import { readFile } from '../src/engine/read.ts'

const file = readFileSync(new URL('../public/sample-log.csv', import.meta.url))
const table = await readFile(Object.assign(new Blob([file]), { name: 'sample-log.csv' }))
const a = analyse(table, {
  name: 'sample',
  columns: guessColumns(table),
  weights: { after_the_fact: 50, rework: 30, payment_block: 20 },
  catalog: (bundle as unknown as Bundle).catalog,
  vendorMinItems: 10,
})
const d = unpack(a.bundle)

describe('a German export is understood without help', () => {
  it('finds every column and every step', () => {
    expect(guessColumns(table)).toMatchObject({ case: 0, activity: 1, time: 2, resource: 3, vendor: 4, area: 5, value: 6 })
    expect(a.coverage.roles).toEqual({
      order: 'Bestellung angelegt',
      approve: 'Bestellung freigegeben',
      receipt: 'Wareneingang gebucht',
      vendor_invoice: 'Rechnung des Lieferanten',
      invoice: 'Rechnung gebucht',
      release: 'Zahlsperre aufgehoben',
      pay: 'Rechnung bezahlt',
    })
    expect(a.quality).toMatchObject({ n_bad_dates: 0, n_missing: 0, date_order_guessed: false })
  })
  it('finds the three problems that were put into the file', () => {
    const top = findingsFor(d, NO_FILTERS).flatMap((x) => (x.kind === 'segment' ? [[x.spend_area, x.checks[0].issue]] : []))
    expect(top).toEqual(expect.arrayContaining([['Marketing', 'invoice_before_po'], ['Verpackung', 'rework'], ['IT', 'sod']]))
    expect(d.metrics.sod_rules.filter((r) => r.n_items).length).toBeGreaterThan(1)
    expect(plan(d, DEFAULT_PLAN).rework.avoided).toBeGreaterThan(0)
  })
})
