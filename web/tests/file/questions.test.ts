import { describe, expect, test } from 'vitest'
import { FileError } from '../../src/file/contract.ts'
import { openHere } from '../../src/file/open.ts'
import { csv, daysOf, file, openAll, problems, xlsx, type Cell } from './make.ts'

/** `n` items ordered on different days; each column is a function of the item's number. */
const table = (n: number, columns: Record<string, (i: number) => Cell>) =>
  [Object.keys(columns), ...Array.from({ length: n }, (_, i) => Object.values(columns).map((f) => f(i)))] as Cell[][]
const two = (n: number) => String(n).padStart(2, '0')
/** Day `i` of 2018, a little later for each step. */
const date = (i: number) => new Date(Date.UTC(2018, 0, 2 + i)).toISOString().slice(0, 10)
const id = (i: number) => 4500000100 + i
const errorOf = async (...files: File[]) => {
  const e = await openHere(files).then(() => null, (x: unknown) => x)
  expect(e).toBeInstanceOf(FileError)
  return `${(e as FileError).code} ${(e as FileError).detail}`
}
const asked = (q: { about: string; options: { label: string }[] }) => [q.about, ...q.options.map((o) => o.label)]

describe('03/04: March or April', () => {
  const slashed = (order: 'dmy' | 'mdy', last: number) =>
    table(40, {
      Order: id,
      'Order date': (i) => (order === 'dmy' ? `${two(1 + (i % last))}/0${1 + (i % 3)}/2018` : `0${1 + (i % 3)}/${two(1 + (i % last))}/2018`),
      'Paid on': (i) => (order === 'dmy' ? `${two(1 + (i % 12))}/0${4 + (i % 3)}/2018` : `0${4 + (i % 3)}/${two(1 + (i % 12))}/2018`),
    })

  test.each(['dmy', 'mdy'] as const)('no question when some day is above 12 (%s)', async (order) => {
    const { inspection, items } = await openAll([csv('a.csv', slashed(order, 28))])
    expect(inspection.questions).toEqual([])
    // The second column has no such day itself; it is written like the first one.
    expect([daysOf(items, 12)[0], daysOf(items, 1)[4]]).toEqual(['2018-01-13', '2018-05-02'])
  })

  test('one question when no date tells, the more likely order first; the answer decides', async () => {
    const opened = await openHere([csv('a.csv', slashed('mdy', 12))])
    const [q, ...rest] = opened.inspection.questions
    expect(rest).toEqual([])
    const samples = ['01/04/2018', '02/05/2018', '03/06/2018']
    expect(q).toEqual({ about: 'dateOrder', options: [{ value: 'mdy', label: '2018-01-04', samples }, { value: 'dmy', label: '2018-04-01', samples }] })
    const first = async (answers = {}) => daysOf((await opened.build(answers)).items, 1)
    expect((await first())[0]).toBe('2018-02-02')
    expect((await first({ dateOrder: 'mdy' }))[4]).toBe('2018-05-02')
    expect((await first({ dateOrder: 'dmy' }))[4]).toBe('2018-02-05')
    expect((await first({ chosen: { dateOrder: 'dmy' } }))[4]).toBe('2018-02-05')
  })

  test('dots and dashes are never unclear', async () => {
    const rows = table(20, { Bestellung: id, Bestelldatum: (i) => `03.0${1 + (i % 9)}.2018`, 'Bezahlt am': (i) => `2018-0${1 + (i % 9)}-04` })
    expect((await openHere([csv('a.csv', rows, ';')])).inspection.questions).toEqual([])
  })
})

describe('columns that could mean the same', () => {
  test('two equally good dates that differ are asked about', async () => {
    const rows = table(30, { 'PO Number': id, 'PO Date': (i) => date(i), 'Goods Receipt Date': (i) => date(i + 8), 'GR Date': (i) => date(i + 9), 'Invoice Date': (i) => date(i + 10), 'Payment Date': (i) => date(i + 30) })
    const opened = await openHere([csv('a.csv', rows)])
    expect(opened.inspection.questions.map(asked)).toEqual([['goods', 'Goods Receipt Date', 'GR Date']])
    const goods = async (chosen?: Record<string, string>) => daysOf((await opened.build({ chosen })).items)[1]
    expect(await goods()).toBe(date(8))
    expect(await goods({ goods: opened.inspection.questions[0].options[1].value })).toBe(date(9))
  })

  test('order numbers that could be a time are order numbers', async () => {
    for (const start of [45_000, 1_900_000_000, 4_500_000_000]) {
      const rows = table(30, { Bestellung: (i) => start + i, Wareneingang: (i) => date(i + 8), Zahlung: (i) => date(i + 30) })
      const { questions, map } = (await openHere([csv('a.csv', rows, ';')])).inspection
      expect(questions).toEqual([])
      expect([map.order, map.ordered, map.goods, map.paid]).toEqual([0, undefined, 1, 2])
    }
  })

  test('days as Excel and Unix count them', async () => {
    const rows = table(30, { Bestellnummer: id, Bestellung: (i) => 43_102 + i, Bezahlt: (i) => (1_514_851_200 + i * 86_400) })
    const { items } = await openAll([csv('a.csv', rows, ';')])
    expect(daysOf(items, 3)).toEqual([date(3), '', '', '', date(3)])
  })

  test('two equal columns are not', async () => {
    const rows = table(30, { 'PO Number': id, 'PO Date': (i) => date(i), 'Goods Receipt Date': (i) => date(i + 8), 'GR Date': (i) => date(i + 8), 'Payment Date': (i) => date(i + 30) })
    expect((await openHere([csv('a.csv', rows)])).inspection.questions).toEqual([])
  })

  test('"Belegdatum" next to a booking date: the order\'s day or the invoice\'s?', async () => {
    const rows = table(30, { Bestellung: id, Belegdatum: (i) => date(i), 'Gebucht am': (i) => date(i + 9), 'Bezahlt am': (i) => date(i + 30) })
    const { questions, map } = (await openHere([csv('a.csv', rows, ';')])).inspection
    expect(questions).toHaveLength(1)
    expect([map.bill, map.ordered]).toContain(1)
    expect(questions[0].options.map((o) => o.label)).toEqual(['Belegdatum', ''])
  })

  test('"Belegdatum" that differs within an order is the invoice\'s', async () => {
    const rows = table(30, { Bestellung: (i) => id(i >> 1), Position: (i) => 10 + (i % 2) * 10, Belegdatum: (i) => date(i * 2), 'Bezahlt am': (i) => date(i * 2 + 30) })
    const { questions, map } = (await openHere([csv('a.csv', rows, ';')])).inspection
    expect(questions).toEqual([])
    expect([map.bill, map.ordered]).toEqual([2, undefined])
  })
})

describe('names nobody knows', () => {
  const foreign = table(40, { Ref: (i) => `C-${id(i)}`, Fournisseur: (i) => `F${i % 5}`, 'Commande du': (i) => date(i), 'Reçu le': (i) => date(i + 8), 'Facture du': (i) => date(i + 10), 'Réglé le': (i) => date(i + 40) })

  test('at most three questions, with the usual order of the days as the guess', async () => {
    const opened = await openHere([csv('a.csv', foreign)])
    const { questions, kind, map } = opened.inspection
    expect(kind).toBe('items')
    expect(questions.length).toBeGreaterThan(0)
    expect(questions.length).toBeLessThanOrEqual(3)
    expect(map.order).toBe(0)
    expect(map.ordered).toBe(2)
    for (const q of questions) expect(q.options.at(-1)).toEqual({ value: '', label: '', samples: [] })
    // The visitor can put everything right.
    const { items } = await opened.build({ map: { order: 0, vendor: 1, ordered: 2, goods: 3, bill: 4, paid: 5 } })
    expect(daysOf(items)).toEqual([date(0), date(8), date(10), '', date(40)])
    expect(items.dims.vendor.names).toEqual(['F0', 'F1', 'F2', 'F3', 'F4'])
    expect(Object.keys(problems(items))[0]).toBe('C-4500000100')
  })

  test('an answer "not in this file" takes the column out', async () => {
    const opened = await openHere([csv('a.csv', foreign)])
    const { items } = await opened.build({ chosen: { ordered: '', goods: '', bill: '', paid: '5' } })
    expect(daysOf(items)).toEqual(['', '', '', '', date(40)])
  })

  test('a log without a header', async () => {
    const steps = ['Create PO', 'Goods received', 'Invoice posted', 'Invoice paid']
    const rows = Array.from({ length: 80 }, (_, i): Cell[] => [id(i >> 2), steps[i % 4], date((i >> 2) + (i % 4) * 5), ['ann', 'cem', 'dan', 'eva'][i % 4]])
    const { inspection } = await openHere([csv('a.csv', rows)])
    expect(inspection.kind).toBe('log')
    expect(inspection.columns.map((c) => c.name)).toEqual(['A', 'B', 'C', 'D'])
    expect([inspection.map.order, inspection.map.activity, inspection.map.time]).toEqual([0, 1, 2])
    expect(inspection.questions.map((q) => q.about)).toContain('order')
    expect(inspection.questions.length).toBeLessThanOrEqual(3)
  })
})

describe('the visitor decides', () => {
  const log = table(80, { Order: (i) => id(i >> 2), Step: (i) => ['Create PO', 'Goods received', 'Invoice posted', 'Invoice paid'][i % 4], 'Order date': (i) => date(i >> 2), Date: (i) => date((i >> 2) + (i % 4) * 5) })

  test('another kind of file, and back', async () => {
    const opened = await openHere([csv('a.csv', log)])
    expect(opened.inspection.kind).toBe('log')
    const asList = await opened.build({ kind: 'items' })
    expect([asList.items.n, asList.items.checks]).toEqual([20, []])
    const again = await opened.build()
    expect([again.items.n, again.items.checks]).toEqual([20, ['early', 'prepaid']])
    expect((await opened.build({ chosen: { kind: 'items' } })).items.checks).toEqual([])
  })

  test('the same file can be built many times and gives the same', async () => {
    const opened = await openHere([csv('a.csv', log)])
    const [a, b] = [await opened.build(), await opened.build()]
    expect(b).toEqual(a)
    expect(a.items.bits).not.toBe(b.items.bits)
  })

  test('progress only goes up, to 1', async () => {
    for (const files of [[csv('a.csv', log), csv('b.csv', log)], [file('a.xlsx', xlsx([{ name: 'x', rows: log }]))]]) {
      const seen: number[] = []
      await openHere(files, (share) => seen.push(share))
      expect(seen.at(-1)).toBe(1)
      expect([...new Set(seen)].sort((a, b) => a - b)).toEqual(seen)
    }
  })
})

describe('files that cannot be used', () => {
  test('say why', async () => {
    expect(await errorOf()).toBe('empty ')
    expect(await errorOf(file('notes.txt', 'Dear team,\nplease find attached.\n'))).toBe('noTable notes.txt')
    expect(await errorOf(csv('a.csv', table(20, { Order: id, Vendor: (i) => `V${i % 3}`, Value: (i) => i * 10 })))).toBe('noDates a.csv')
    expect(await errorOf(csv('a.csv', table(20, { Name: (i) => `Person ${String.fromCharCode(65 + i)}`, Birthday: (i) => date(i) })))).toMatch(/^no(Items|Dates) a\.csv$/)
  })
})

describe('exports of other systems need no question', () => {
  const de = (i: number) => date(i).split('-').reverse().join('.')
  const us = (i: number) => date(i).replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$2/$3/$1')
  const STEPS = ['Create Purchase Order Item', 'Record Goods Receipt', 'Record Invoice Receipt', 'Clear Invoice']
  const SCHRITTE = ['Bestellposition anlegen', 'Wareneingang buchen', 'Rechnung buchen', 'Rechnung ausgleichen']
  const days = (as: (i: number) => string, names: string) =>
    Object.fromEntries(names.split('|').map((name, k) => [name, (i: number) => as(i + [0, 9, 10, 40][k])]))

  const EXPORTS: [string, Record<string, (i: number) => Cell>, kind: string, map: Record<string, string>][] = [
    [
      'a process mining export: the step in two languages, day and time in one column',
      {
        _CASE_KEY: (i) => `800${id(i >> 2)}00010`,
        ACTIVITY_DE: (i) => SCHRITTE[i % 4],
        ACTIVITY_EN: (i) => STEPS[i % 4],
        EVENTTIME: (i) => `${date((i >> 2) + (i % 4) * 5)} 1${i % 4}:00:00`,
        USER_NAME: (i) => `USER${i % 7}`,
      },
      'log',
      { order: '_CASE_KEY', activity: 'ACTIVITY_DE', time: 'EVENTTIME', user: 'USER_NAME' },
    ],
    [
      'process mining: start and end of a step',
      { 'Case ID': (i) => `c${i >> 2}`, Activity: (i) => STEPS[i % 4], 'Start Timestamp': (i) => `${date(i)}T10:00:00`, 'Complete Timestamp': (i) => `${date(i)}T11:00:00`, Resource: (i) => `u${i % 5}` },
      'log',
      { order: 'Case ID', activity: 'Activity', time: 'Complete Timestamp', user: 'Resource' },
    ],
    [
      'names in camel case',
      { PurchaseOrderNumber: id, PurchaseOrderItem: () => 10, SupplierName: (i) => `S${i % 5}`, ...days(date, 'CreationDate|GoodsReceiptDate|SupplierInvoiceDate|ClearingDate'), NetAmount: (i) => 12.5 * i },
      'items',
      { order: 'PurchaseOrderNumber', item: 'PurchaseOrderItem', vendor: 'SupplierName', value: 'NetAmount', ordered: 'CreationDate', goods: 'GoodsReceiptDate', bill: 'SupplierInvoiceDate', paid: 'ClearingDate' },
    ],
    [
      'names in capitals',
      { PO_NUMBER: (i) => 1000 + i, PO_LINE_NUMBER: () => 1, VENDOR_NAME: (i) => `S${i % 5}`, ...days(date, 'PO_CREATION_DATE|RECEIPT_DATE|INVOICE_DATE|PAYMENT_DATE'), GL_DATE: (i) => date(i + 12), PO_AMOUNT: (i) => 12.5 * i },
      'items',
      { order: 'PO_NUMBER', item: 'PO_LINE_NUMBER', vendor: 'VENDOR_NAME', value: 'PO_AMOUNT', ordered: 'PO_CREATION_DATE', goods: 'RECEIPT_DATE', bill: 'INVOICE_DATE', paid: 'PAYMENT_DATE' },
    ],
    [
      'German with abbreviations',
      { 'Bestellnr.': (i) => `EB${1000 + i}`, 'Zeilennr.': () => 10000, Kreditorenname: (i) => `S${i % 5}`, ...days(de, 'Bestelldatum|Wareneingangsdatum|Kred.-Rechnungsdatum|Zahlungsdatum'), Buchungsdatum: (i) => de(i + 12) },
      'items',
      { order: 'Bestellnr.', item: 'Zeilennr.', vendor: 'Kreditorenname', ordered: 'Bestelldatum', goods: 'Wareneingangsdatum', bill: 'Kred.-Rechnungsdatum', booked: 'Buchungsdatum', paid: 'Zahlungsdatum' },
    ],
    [
      'a list kept by hand, with currency signs',
      { 'Bestell-Nr.': (i) => i + 1, Firma: (i) => `S${i % 5}`, Was: (i) => `Stifte ${i}`, ...days(de, 'Bestellt am|Geliefert am|Rechnung vom|Bezahlt am'), 'Betrag €': (i) => `${i},50 €` },
      'items',
      { order: 'Bestell-Nr.', vendor: 'Firma', value: 'Betrag €', ordered: 'Bestellt am', goods: 'Geliefert am', bill: 'Rechnung vom', paid: 'Bezahlt am' },
    ],
    [
      'US dates, and days that are only planned or agreed',
      { 'Order ID': (i) => `PO${1000 + i}`, 'Line Number': () => 1, 'Due Date': (i) => us(i + 41), 'Requested Delivery Date': (i) => us(i + 7), 'Confirmed Delivery': (i) => us(i + 8), ...days(us, 'Order Date|Receipt Date|Invoice Date|Paid Date') },
      'items',
      { order: 'Order ID', item: 'Line Number', ordered: 'Order Date', goods: 'Receipt Date', bill: 'Invoice Date', paid: 'Paid Date' },
    ],
    [
      'SAP order list without anything that happened later',
      { Einkaufsbeleg: (i) => id(i >> 1), Position: (i) => 10 + (i % 2) * 10, Einkaufsbelegart: () => 'NB', Belegdatum: (i) => de(i >> 1), 'Lieferant/Lieferwerk': (i) => `10000${i % 5}  Firma ${i % 5}`, Warengruppe: (i) => `0${i % 5}`, 'Löschkennzeichen': (i) => (i % 9 ? '' : 'L') },
      'items',
      { order: 'Einkaufsbeleg', item: 'Position', type: 'Einkaufsbelegart', vendor: 'Lieferant/Lieferwerk', area: 'Warengruppe', ordered: 'Belegdatum', changes: 'Löschkennzeichen' },
    ],
    [
      'SAP goods movements',
      { Bestellung: id, Position: () => 10, Bewegungsart: (i) => (i % 9 ? '101' : '102'), Buchungsdatum: de, Belegdatum: de, Materialbeleg: (i) => 5_000_000_000 + i, Benutzername: (i) => `USER${i % 4}` },
      'history',
      { order: 'Bestellung', item: 'Position', movement: 'Bewegungsart', posted: 'Buchungsdatum', document: 'Belegdatum', user: 'Benutzername' },
    ],
  ]

  test.each(EXPORTS)('%s', async (_, columns, kind, expected) => {
    const { inspection } = await openHere([csv('export.csv', table(kind === 'log' ? 200 : 60, columns), ';')])
    const map = Object.fromEntries(Object.entries(inspection.map).map(([field, c]) => [field, inspection.columns[c].name]))
    expect([inspection.kind, map, inspection.questions]).toEqual([kind, expected, []])
  })

  test('a day that may be planned, or the last of several, is asked about', async () => {
    for (const name of ['Delivery Date', 'Last Receipt Date']) {
      const rows = table(60, { 'PO Number': id, 'Order Date': date, [name]: (i) => date(i + 9), 'Invoice Date': (i) => date(i + 10), 'Payment Date': (i) => date(i + 40) })
      const { questions } = (await openHere([csv('a.csv', rows)])).inspection
      expect(questions.map(asked)).toEqual([['goods', name, '']])
    }
  })

  test('an unknown day is placed between the known ones', async () => {
    const guessed = async (after: number) => {
      const rows = table(60, { 'PO Number': id, 'Invoice Date': (i) => date(i + 10), Valeur: (i) => date(i + after), 'Order Date': (i) => (after < 0 ? '' : date(i)) })
      return (await openHere([csv('a.csv', rows)])).inspection
    }
    expect((await guessed(-3)).questions.map(asked)).toEqual([['ordered', 'Valeur', '']])
    // Order and invoice date are enough for one check, so there is nothing to ask.
    expect((await guessed(40)).questions).toEqual([])
  })
})
