import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { BIT, NEVER, PAID, RULE_SHIFT, type Check, type Items } from '../../src/data/items.ts'
import { csv, daysOf, file, nameOf, openAll, pathOf, problems, rowsOf, type Cell } from './make.ts'

const golden = JSON.parse(readFileSync(new URL('../golden/fixture.json', import.meta.url), 'utf8'))
const fixture = () => file('mini_bpic2019.xes', readFileSync(new URL('../../../tests/fixtures/mini_bpic2019.xes', import.meta.url)))

/** The dbt results of the fixture, counted from the items. */
function expectGolden(items: Items, flowNames: string[] = golden.flows.map((f: { flow: string }) => f.flow)) {
  const { bits, times, dims, n } = items
  const count = (test: (i: number) => boolean) =>
    flowNames.map((f) => Array.from({ length: n }, (_, i) => +(nameOf(items, 'flow', i) === f && test(i))).reduce((a, b) => a + b, 0))
  const has = (c: Check) => (i: number) => !!(bits[i] & BIT[c])
  const paid = (i: number) => !!(bits[i] & PAID)
  const invoiced = (i: number) => dims.flow.names[dims.flow.of[i]] !== flowNames[3]
  const dbt = (column: string) => golden.flows.map((f: Record<string, number>) => f[column])
  expect(count(() => true)).toEqual(dbt('n_items'))
  expect(count((i) => paid(i) && invoiced(i))).toEqual(dbt('n_completed'))
  expect(count((i) => paid(i) && invoiced(i) && !(bits[i] & 15))).toEqual(dbt('n_clean'))
  expect(count(has('early'))).toEqual(dbt('n_invoice_before_po'))
  expect(count(has('prepaid'))).toEqual(dbt('n_paid_before_goods_receipt'))
  expect(count(has('changed'))).toEqual(dbt('n_rework'))
  expect(count(has('duties'))).toEqual(dbt('n_sod_conflict_items'))
  expect(Array.from(bits, (b) => b >> RULE_SHIFT).filter(Boolean)).toEqual([1])
  const waits = Array.from({ length: n }, (_, i) => i).filter((i) => paid(i) && invoiced(i)).map((i) => (times!.paid[i] - times!.po[i]) / 1440)
  expect(waits.sort((a, b) => a - b)).toEqual(golden.days)
}

describe('the event log of the pipeline tests', () => {
  test('gives the numbers of dbt', async () => {
    const { items, inspection, notes, rows } = await openAll([fixture()])
    expect(inspection.kind).toBe('log')
    expect(inspection.questions).toEqual([])
    expect(items.checks).toEqual(['changed', 'early', 'duties', 'prepaid'])
    expect(notes).toEqual([{ code: 'oddDates', n: 1, total: 11 }])
    expect(rows).toBe(49)
    expectGolden(items)

    const { activities, from, steps, of } = items.paths!
    const paths = Array.from({ length: from.length - 1 }, (_, p) => ({
      variant: Array.from(steps.subarray(from[p], from[p + 1]), (s) => activities[s].name).join(' > '),
      n_items: Array.from(of).filter((x) => x === p).length,
    }))
    const key = (v: { variant: string; n_items: number }) => `${v.n_items} ${v.variant}`
    expect(paths.map(key).sort()).toEqual(golden.variants.map(key).sort())
    expect(paths[0].n_items).toBe(3)

    const follow = new Map<string, number>()
    for (let i = 0; i < items.n; i++) {
      const path = ['(start)', ...pathOf(items, i), '(end)']
      path.slice(1).forEach((b, k) => follow.set(`${path[k]} > ${b}`, (follow.get(`${path[k]} > ${b}`) ?? 0) + 1))
    }
    const dfg = golden.follows.map((e: { from_activity: string; to_activity: string; n_transitions: number }) => [`${e.from_activity} > ${e.to_activity}`, e.n_transitions])
    expect(Object.fromEntries(follow)).toEqual(Object.fromEntries(dfg))
  })

  test('says the same in German, as a semicolon file from Excel', async () => {
    const words: Record<string, string> = {
      'Create Purchase Order Item': 'Bestellung angelegt',
      'Record Goods Receipt': 'Wareneingang gebucht',
      'Vendor creates invoice': 'Rechnungsdatum Lieferant',
      'Record Invoice Receipt': 'Rechnung erfasst',
      'Clear Invoice': 'Rechnung bezahlt',
      'Change Price': 'Preis geändert',
      'Remove Payment Block': 'Zahlsperre aufgehoben',
      'Set Payment Block': 'Zahlsperre gesetzt',
      '3-way match, invoice after GR': '3-Wege-Abgleich, Rechnung nach Wareneingang',
      '3-way match, invoice before GR': '3-Wege-Abgleich, Rechnung vor Wareneingang',
      '2-way match': '2-Wege-Abgleich',
      Consignment: 'Konsignation',
    }
    const [head, ...rows] = await rowsOf(fixture())
    const at = (name: string) => head.indexOf(name)
    const from = ['case:Purchasing Document', 'case:Item', 'case:Item Category', 'concept:name', 'time:timestamp', 'org:resource'].map(at)
    const german: Cell[][] = rows.map((r) => {
      const [order, item, flow, step, time, who] = from.map((c) => r[c])
      const [y, m, d, clock] = [time.slice(0, 4), time.slice(5, 7), time.slice(8, 10), time.slice(11, 16)]
      return [order, item, words[flow], words[step], `${d}.${m}.${y} ${clock}`, who]
    })
    const { items, inspection } = await openAll([csv('protokoll.csv', [['Bestellung', 'Position', 'Prüfregel', 'Vorgang', 'Zeitpunkt', 'Bearbeiter'], ...german], ';')])
    expect(inspection.questions).toEqual([])
    expect(items.checks).toHaveLength(4)
    expectGolden(items)
  })
})

describe('other event logs', () => {
  const HEAD = ['Case ID', 'Activity', 'Date', 'Resource']

  test('dates without a time: steps of a day are in the usual order, and the same day is not "before"', async () => {
    const rows = [
      ['1', 'Invoice paid', '2018-03-09', 'eva'],
      ['1', 'Invoice posted', '2018-03-05', 'dan'],
      ['1', 'Goods received', '2018-03-05', 'cem'],
      ['1', 'Invoice dated by supplier', '2018-03-01', ''],
      ['1', 'Purchase order created', '2018-03-01', 'ann'],
      ['2', 'Purchase order created', '2018-03-02', 'ann'],
      ['2', 'Invoice dated by supplier', '2018-03-01', ''],
      ['2', 'Goods received', '2018-03-09', 'ann'],
      ['2', 'Invoice paid', '2018-03-09', 'eva'],
    ]
    const { items } = await openAll([csv('log.csv', [HEAD, ...rows])])
    expect(pathOf(items)).toEqual(['Purchase order created', 'Invoice dated by supplier', 'Goods received', 'Invoice posted', 'Invoice paid'])
    expect(problems(items)).toEqual({ '1': '', '2': 'early duties' })
  })

  test('day and time in two columns, and times that decide on the same day', async () => {
    const rows = [
      ['1', 'Create PO', '01.03.2018', '10:00:00', 'ann'],
      ['1', 'Pay invoice', '05.03.2018', '09:00:00', 'eva'],
      ['1', 'Goods receipt', '05.03.2018', '15:30:00', 'cem'],
      ['1', 'Post invoice', '04.03.2018', '08:00:00', 'dan'],
    ]
    const { items, inspection } = await openAll([csv('log.csv', [['Case', 'Activity', 'Datum', 'Uhrzeit', 'User'], ...rows])])
    expect(inspection.questions).toEqual([])
    expect(pathOf(items)).toEqual(['Create PO', 'Post invoice', 'Pay invoice', 'Goods receipt'])
    expect(problems(items)).toEqual({ '1': 'prepaid' })
  })

  test('without an invoice date the day of entry stands in, and the note says so', async () => {
    const rows = [
      ['1', 'Create PO', '2018-03-04', 'ann'],
      ['1', 'Post invoice', '2018-03-01', 'dan'],
      ['1', 'Pay invoice', '2018-03-09', 'dan'],
    ]
    const { items, notes } = await openAll([csv('log.csv', [HEAD, ...rows])])
    expect(problems(items)).toEqual({ '1': 'early duties' })
    expect(items.bits[0] >> RULE_SHIFT).toBe(8)
    expect(items.checks).toEqual(['early', 'duties'])
    expect(notes).toContainEqual({ code: 'noInvoiceDate', checks: ['early'], detail: 'booked' })
    expect(notes).toContainEqual({ code: 'noGoods', checks: ['prepaid'] })
  })

  test('jobs are not people, whatever they are called', async () => {
    const who = ['BATCH', 'WF-BATCH', 'batch_00', 'SYSTEM', 'NONE', '', 'Workflow']
    const rows = who.flatMap((u, i) => [[String(i + 1), 'Create PO', '2018-03-01', u], [String(i + 1), 'Goods received', '2018-03-04', u]])
    const { items } = await openAll([csv('log.csv', [HEAD, ...rows, ['99', 'Create PO', '2018-03-01', 'ann'], ['99', 'Goods received', '2018-03-04', 'ann']])])
    expect(Object.entries(problems(items)).filter(([, p]) => p)).toEqual([['99', 'duties']])
  })

  test('rows that say nothing are left out and counted, items with a far-off date too', async () => {
    const good = Array.from({ length: 30 }, (_, i) => [[`${i + 1}`, 'Create PO', '2018-03-01', 'ann'], [`${i + 1}`, 'Goods received', '2018-03-08', 'cem']]).flat()
    const bad = [['', 'Create PO', '2018-03-01', 'ann'], ['50', 'Create PO', 'n/a', 'ann'], ['51', '', '2018-03-01', 'ann'], ['52', 'Create PO', '1948-01-26', 'ann'], ['52', 'Goods received', '2018-03-01', 'ann']]
    const { items, notes, rows } = await openAll([csv('log.csv', [HEAD, ...good, ...bad])])
    expect(items.n).toBe(30)
    expect(rows).toBe(65)
    expect(notes).toContainEqual({ code: 'badRows', n: 3, total: 65 })
    expect(notes).toContainEqual({ code: 'oddDates', n: 1, total: 31 })
  })

  test('more than 255 different steps: the rare ones share a name', async () => {
    const rows = Array.from({ length: 400 }, (_, i) => [`${i % 40}`, i < 120 ? ['Create PO', 'Goods received', 'Post invoice'][Math.floor(i / 40)] : `Note ${String.fromCharCode(65 + (i % 26))}${i}`, '2018-03-01', 'ann'])
    const { items } = await openAll([csv('log.csv', [HEAD, ...rows])])
    expect(items.paths!.activities.length).toBe(256)
    expect(items.paths!.activities.map((a) => a.name)).toEqual(expect.arrayContaining(['Create PO', 'Goods received', 'Post invoice', '…']))
  })

  test('what is known about the items, and items without a step', async () => {
    const rows = [
      ['10', '1', 'North', 'Packaging', '100,50', 'Bestellung angelegt', '01.03.2018'],
      ['10', '1', 'North', 'Packaging', '120,00', 'Wareneingang', '05.03.2018'],
      ['10', '2', 'North', 'Logistics', '1.200,00', 'Bestellung angelegt', '01.03.2018'],
      ['11', '1', 'Other', 'Packaging', '5,00', 'Bestellung angelegt', '15.03.2018'],
    ]
    const { items, inspection } = await openAll([csv('log.csv', [['Bestellnummer', 'Pos.', 'Lieferant', 'Warengruppe', 'Wert', 'Vorgang', 'Datum'], ...rows], ';')])
    expect(inspection.questions).toEqual([])
    expect(items.dims.vendor.names).toEqual(['North', 'Other'])
    expect(items.dims.area.names).toEqual(['Packaging', 'Logistics'])
    expect(Array.from(items.value!)).toEqual([100.5, 1200, 5])
    expect(daysOf(items, 1)).toEqual(['2018-03-01', '', '', '', ''])
    expect(items.times!.goods[1]).toBe(NEVER)
    expect(Object.keys(problems(items))).toEqual(['10_00001', '10_00002', '11_00001'])
  })
})
