import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Bundle } from '../src/core/types.ts'
import { analyse, type Options } from '../src/engine/analyse.ts'
import { guessColumns, guessRoles } from '../src/engine/map.ts'
import { CsvReader, readFile, type Table, XesReader } from '../src/engine/read.ts'
import { guessDateOrder, parseAmount, parseDate } from '../src/engine/values.ts'
import fixture from './golden/fixture.json'
import { same } from './same.ts'

const xes = readFileSync(new URL('../../tests/fixtures/mini_bpic2019.xes', import.meta.url), 'utf8')
const golden = fixture as unknown as Bundle

function read(text: string, step = text.length): Table {
  const r = text.trimStart().startsWith('<') ? new XesReader() : new CsvReader()
  for (let i = 0; i < text.length; i += step) r.push(text.slice(i, i + step))
  return r.end()
}

const run = (t: Table, extra: Partial<Options> = {}) =>
  analyse(t, {
    name: 'mini_bpic2019.xes',
    columns: guessColumns(t),
    window: [Date.UTC(2017, 0, 1), Date.UTC(2019, 1, 1)],
    vendorMinItems: 1,
    weights: golden.settings.weights,
    catalog: golden.catalog,
    ...extra,
  })

/** dbt breaks ties between equally common paths by hash; put them in a common order. */
const byContent = (v: Bundle['variants']) =>
  v.map(({ variant_rank: _, cumulative_share: __, ...rest }) => rest).sort((a, b) => (a.variant < b.variant ? -1 : 1))

describe('the browser engine rebuilds what dbt computes for the fixture log', () => {
  const got = run(read(xes)).bundle
  for (const key of ['dims', 'cube', 'days', 'dfg', 'sod', 'rework', 'risk', 'pareto', 'settings'] as const) {
    it(key, () => same(got[key], golden[key]))
  }
  it('variants', () => {
    same(byContent(got.variants), byContent(golden.variants))
    same(got.variants.map((v) => v.cumulative_share), golden.variants.map((v) => v.cumulative_share))
  })
  it('metrics', () => {
    for (const [k, v] of Object.entries(got.metrics)) same(v, golden.metrics[k as keyof Bundle['metrics']], k)
  })
})

it('gives the same table however the file is cut into chunks', () => {
  const whole = read(xes)
  for (const step of [1, 7, 100, 4096]) expect(read(xes, step)).toEqual(whole)
  const csv = 'a;b;"c ""d"" ;\r\ne"\r\n1;2;3\r\n\r\n"x;y";;z'
  const expected = { columns: ['a', 'b', 'c "d" ;\r\ne'], rows: [['1', '2', '3'], ['x;y', '', 'z']] }
  for (const step of [1, 2, 3, 50]) expect(read(csv, step)).toEqual(expected)
})

it('an XES file and its CSV export give the same result', () => {
  const t = read(xes)
  const quote = (s: string) => `"${s.replace(/"/g, '""')}"`
  const csv = [t.columns, ...t.rows].map((r) => r.map(quote).join(',')).join('\n')
  expect(run(read(csv)).bundle).toEqual(run(t).bundle)
})

const GERMAN = `Bestellposition;Aktivität;Zeitstempel;Benutzer;Lieferant;Warengruppe;Nettowert
4711-10;Bestellung anlegen;01.03.2025 09:00;MEIER;L-1;Büro;1.250,00
4711-10;Wareneingang buchen;05.03.2025 10:30;MEIER;L-1;Büro;1.250,00
4711-10;Rechnung erfassen;07.03.2025 08:00;KURZ;L-1;Büro;1.250,00
4711-10;Zahlung ausführen;21.03.2025 08:00;LANG;L-1;Büro;1.250,00
4711-20;Bestellung anlegen;02.03.2025 09:00;MEIER;L-2;Labor;80,00
4711-20;Menge ändern;03.03.2025 09:00;MEIER;L-2;Labor;80,00
4711-20;Wareneingang buchen;04.03.2025 09:00;BAUER;L-2;Labor;80,00
4711-20;Rechnung erfassen;10.03.2025 09:00;KURZ;L-2;Labor;80,00
4711-20;Zahlung ausführen;12.03.2025 09:00;KURZ;L-2;Labor;80,00
`

it('understands a German ERP export without any help', () => {
  const t = read(GERMAN)
  const { bundle, coverage } = run(t, { window: undefined, now: Date.UTC(2026, 0, 1) })
  expect(coverage.roles).toEqual({
    order: 'Bestellung anlegen',
    approve: '',
    receipt: 'Wareneingang buchen',
    vendor_invoice: '',
    invoice: 'Rechnung erfassen',
    release: '',
    pay: 'Zahlung ausführen',
  })
  const o = bundle.metrics.overview
  expect([o.n_items, o.n_completed, o.n_rework, o.n_sod_conflict_items]).toEqual([2, 2, 1, 2])
  expect(o.value_units).toBe(1330)
  expect(o.median_days_po_to_payment).toBeCloseTo((19 + 23 / 24 + 10) / 2, 6)
  expect(bundle.dims.spend_area).toEqual(['Büro', 'Labor'])
})

it('takes the vendor from the first row that has one', () => {
  const late = GERMAN.replace('MEIER;L-1;Büro', 'MEIER;;Büro')
  const { bundle } = run(read(late), { window: undefined, now: Date.UTC(2026, 0, 1), vendorMinItems: 1 })
  expect(bundle.risk.map((v) => v.vendor_id).sort()).toEqual(['L-1', 'L-2'])
})

it('starts the clock at the first event when no item in the window was ordered', () => {
  const t = read(GERMAN.replace('01.03.2025', '01.03.1925').replace(/^4711-20;Bestellung.*\n/m, ''))
  const { bundle } = run(t, { window: undefined, now: Date.UTC(2026, 0, 1) })
  expect(bundle.dims.month).toEqual(['2025-03'])
  expect(bundle.cube.n_items).toEqual([1])
})

it('reads older Excel exports that are not UTF-8', async () => {
  const bytes = Uint8Array.from([...GERMAN].map((ch) => ch.charCodeAt(0)))
  const t = await readFile(new File([bytes], 'export.csv'))
  expect(t.columns[1]).toBe('Aktivität')
})

it('explains files it cannot use', async () => {
  const fails = async (text: string, name = 'x.csv') => readFile(new File([text], name)).then(() => 'ok', (e) => e.code)
  expect(await fails('')).toBe('empty')
  expect(await fails('a,b,c\n')).toBe('empty')
  expect(await fails('PK\u0003\u0004rest', 'x.xlsx')).toBe('format')
  expect(await fails('<html><body>x</body></html>', 'x.xes')).toBe('format')
  expect(await fails('<log></log>', 'x.xes')).toBe('noTraces')
  const t = read('case,activity,timestamp\n1,A,tomorrow\n')
  expect(() => run(t)).toThrow('dates')
})

it('parses dates and amounts as people export them', () => {
  const day = Date.UTC(2025, 2, 1)
  for (const s of ['2025-03-01', '01.03.2025', '1.3.25', '2025/3/1', '2025-03-01T01:00:00+01:00', '45717', String(day), String(day / 1000)]) {
    expect(parseDate(s), s).toBe(day)
  }
  expect(parseDate('03/01/2025', 'mdy')).toBe(day)
  expect(parseDate('03/01/2025 02:30 pm', 'mdy')).toBe(day + 14.5 * 3600_000)
  // Fractions of a second say nothing about the order of day and month.
  expect(parseDate('03/01/2025 00:00:00.000', 'mdy')).toBe(day)
  expect(parseDate('01.03.2025 00:00', 'mdy')).toBe(day)
  // SAP and Postgres.
  for (const s of ['20250301', '20250301000000', '2025-03-01 01:00:00+01', '2025-02-28 23:00:00.0-01']) expect(parseDate(s), s).toBe(day)
  for (const s of ['', 'x', '31.02.2025', '2025-13-01', '00000000', '20251301']) expect(parseDate(s)).toBeNaN()
  expect(guessDateOrder(['01/02/2025', '01/25/2025'])).toEqual({ order: 'mdy', ambiguous: false })
  expect(guessDateOrder(['01/02/2025'])).toEqual({ order: 'dmy', ambiguous: true })
  const amounts = { '1.234,56': 1234.56, '1,234.56': 1234.56, '1234.5': 1234.5, '12,5': 12.5, '€ 1.234.567': 1234567, '1,234,567': 1234567, '-80,00': -80, '1,234': 1234 }
  for (const [s, v] of Object.entries(amounts)) expect(parseAmount(s), s).toBe(v)
})

it('knows English activity names too', () => {
  const names = ['Create PO', 'Approve purchase order', 'Goods received', 'Enter invoice', 'Release invoice block', 'Payment made', 'Create requisition', 'Change PO']
  expect(guessRoles(new Map(names.map((n) => [n, 1])))).toEqual({
    order: 'Create PO',
    approve: 'Approve purchase order',
    receipt: 'Goods received',
    vendor_invoice: '',
    invoice: 'Enter invoice',
    release: 'Release invoice block',
    pay: 'Payment made',
  })
})
