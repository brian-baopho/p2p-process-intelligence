import { describe, expect, test } from 'vitest'
import { PAID, RULE_SHIFT } from '../../src/data/items.ts'
import { csv, daysOf, nameOf, openAll, pathOf, problems, type Cell } from './make.ts'

const HEAD = ['Bestellnummer', 'Position', 'Lieferant', 'Bestelldatum', 'Wareneingang', 'Rechnungsdatum', 'Bezahlt am']
const list = (rows: Cell[][], head: Cell[] = HEAD) => [csv('liste.csv', [head, ...rows], ';')]
/** Enough unsuspicious rows to make up a list. */
const plain = (n: number, row: Cell[] = ['North', '03.01.2018', '15.01.2018', '16.01.2018', '20.02.2018']) =>
  Array.from({ length: n }, (_, i): Cell[] => [`45000${100 + i}`, '10', ...row])

describe('one row per order item', () => {
  test('early and prepaid compare days; the same day is neither', async () => {
    const rows = [
      ['1001', '10', 'North', '10.01.2018', '20.01.2018', '09.01.2018', '19.02.2018'],
      ['1002', '10', 'North', '10.01.2018', '20.01.2018', '10.01.2018', '20.01.2018'],
      ['1003', '10', 'North', '10.01.2018', '20.01.2018', '11.01.2018', '19.01.2018'],
      ['1004', '10', 'North', '10.01.2018', '', '11.01.2018', '19.01.2018'],
      ['1005', '10', 'North', '10.01.2018', '20.01.2018', '', ''],
    ]
    const { items, inspection, notes } = await openAll(list(rows))
    expect(inspection.kind).toBe('items')
    expect(inspection.questions).toEqual([])
    expect(items.checks).toEqual(['early', 'prepaid'])
    expect(problems(items)).toEqual({ '1001_00010': 'early', '1002_00010': '', '1003_00010': 'prepaid', '1004_00010': '', '1005_00010': '' })
    expect(Array.from(items.bits, (b) => b & PAID)).toEqual([16, 16, 16, 16, 0])
    expect(notes.map((n) => [n.code, n.checks])).toEqual([['noUsers', ['duties']], ['noChanges', ['changed']], ['noArea', undefined]])
    expect(daysOf(items, 2)).toEqual(['2018-01-10', '2018-01-20', '2018-01-11', '', '2018-01-19'])
    expect(pathOf(items, 2)).toEqual(['Create Purchase Order Item', 'Vendor creates invoice', 'Clear Invoice', 'Record Goods Receipt'])
  })

  test('an item without a goods receipt is only accused if the file says that it needs one', async () => {
    const rows = (rule: string) => [...plain(20).map((r) => [...r, rule]), ['2001', '10', 'North', '10.01.2018', '', '11.01.2018', '19.01.2018', rule]]
    const of = async (rule: string) => problems((await openAll(list(rows(rule), [...HEAD, 'Rechnungsprüfung']))).items)['2001_00010']
    expect(await of('3-Wege-Abgleich, Rechnung vor Wareneingang')).toBe('prepaid')
    expect(await of('2-Wege-Abgleich')).toBe('')
    expect(await of('Konsignation')).toBe('')
  })

  test("SAP's ticks for goods receipt and goods-receipt-based checking are the matching rule", async () => {
    const ticks = [['X', 'X'], ['X', ''], ['', '']]
    const rows = plain(30).map((r, i) => [...r, ...ticks[i % 3]])
    const { items, inspection } = await openAll(list(rows, [...HEAD, 'WEPOS', 'WEBRE']))
    expect(inspection.questions).toEqual([])
    expect([0, 1, 2].map((i) => nameOf(items, 'flow', i))).toEqual(['3-way, invoice after GR', '3-way, invoice before GR', '2-way'])
  })

  test.each<[string, string, Cell[]]>([
    ['a number', 'Anzahl Änderungen', ['0', '2', '', '1']],
    ['yes or no', 'Geändert', ['nein', 'ja', '', 'ja']],
    ['a tick', 'Changed', ['', 'X', '', 'x']],
    ['the day of the last change', 'Letzte Änderung', ['03.01.2018', '05.02.2018', '', '04.01.2018']],
  ])('changes as %s', async (_, name, values) => {
    const rows = plain(40).map((r, i) => [...r, values[i % 4]])
    const { items } = await openAll(list(rows, [...HEAD, name]))
    expect(items.checks).toContain('changed')
    expect(Object.values(problems(items)).slice(0, 4)).toEqual(['', 'changed', '', 'changed'])
  })

  test('each duties rule', async () => {
    const head = [...HEAD, 'Bestellt von', 'Freigegeben von', 'Wareneingang von', 'Rechnung gebucht von', 'Bezahlt von']
    const who = [
      ['ann', 'bob', 'cem', 'dan', 'eva'],
      ['ann', 'bob', 'ann', 'dan', 'eva'],
      ['ann', 'ANN', 'cem', 'dan', 'eva'],
      ['ann', 'bob', 'cem', 'dan', 'dan'],
      ['BATCH', 'BATCH', 'BATCH', 'BATCH', 'BATCH'],
      ['', '', '', '', ''],
    ]
    const { items, inspection } = await openAll(list(plain(30).map((r, i) => [...r, ...who[i % 6]]), head))
    expect(inspection.questions).toEqual([])
    expect(items.checks).toContain('duties')
    expect(Array.from(items.bits.subarray(0, 6), (b) => b >> RULE_SHIFT)).toEqual([0, 1, 2, 8, 0, 0])
  })

  test('an English list with other everyday names', async () => {
    const head = ['PO Number', 'Line', 'Supplier Name', 'Category', 'PO Date', 'Receipt Date', 'Invoice Date', 'Posting Date', 'Payment Date', 'Amount']
    const rows = Array.from({ length: 30 }, (_, i): Cell[] => [`PO-${1000 + i}`, '1', 'North', 'IT', '2018-01-03', '2018-01-15', '2018-01-16', '2018-01-18', '2018-02-20', '1,234.50'])
    const { items, inspection } = await openAll([csv('list.csv', [head, ...rows])])
    expect(inspection.questions).toEqual([])
    expect(daysOf(items)).toEqual(['2018-01-03', '2018-01-15', '2018-01-16', '2018-01-18', '2018-02-20'])
    expect(items.value![0]).toBe(1234.5)
    expect(Object.keys(problems(items))[0]).toBe('PO-1000_00001')
  })

  test('only an order date: nothing can be checked, but the items are there', async () => {
    const rows = plain(10).map((r) => r.slice(0, 4))
    const { items, notes } = await openAll(list(rows, HEAD.slice(0, 4)))
    expect(items.n).toBe(10)
    expect(items.checks).toEqual([])
    expect(notes.map((n) => n.code)).toEqual(['noGoods', 'noInvoiceDate', 'noPayment', 'noUsers', 'noChanges', 'noArea'])
  })

  test('several rows for one item: the first of each day counts', async () => {
    const rows = [
      ...plain(5),
      ['3001', '10', 'North', '10.01.2018', '25.01.2018', '12.01.2018', '19.02.2018'],
      ['3001', '10', 'North', '10.01.2018', '20.01.2018', '30.01.2018', '01.03.2018'],
    ]
    const { items } = await openAll(list(rows))
    expect(items.n).toBe(6)
    expect(daysOf(items, 5)).toEqual(['2018-01-10', '2018-01-20', '2018-01-12', '', '2018-02-19'])
  })
})

describe('a list and further tables', () => {
  test('orders of two years are put together', async () => {
    const second = plain(5).map(([, ...r], i) => [`46000${i}`, ...r])
    const { items, rows, notes, inspection } = await openAll([...list(plain(5)), csv('2019.csv', [['PO', 'Item', 'Vendor', 'Order date', 'Goods receipt', 'Invoice date', 'Paid on'], ...second])])
    expect(inspection.rows).toBe(10)
    expect([items.n, rows]).toEqual([10, 10])
    expect(notes).toContainEqual({ code: 'joined', n: 2, total: 2 })
  })

  test('payments by order number', async () => {
    const orders = plain(6).map((r) => r.slice(0, 6))
    const paid = orders.slice(0, 4).map((r) => [r[0], '20.02.2018'])
    const { items } = await openAll([...list(orders, HEAD.slice(0, 6)), csv('zahlungen.csv', [['Bestellung', 'Zahldatum'], ...paid], ';')])
    expect(items.checks).toContain('prepaid')
    expect(Array.from(items.bits, (b) => +!!(b & PAID))).toEqual([1, 1, 1, 1, 0, 0])
  })

  test('payments by invoice number; the same number of another vendor is another invoice', async () => {
    const head = [...HEAD.slice(0, 6), 'Referenz']
    const orders: Cell[][] = [
      ['4001', '10', 'North', '03.01.2018', '15.01.2018', '16.01.2018', 'R-1'],
      ['4002', '10', 'Other', '03.01.2018', '15.01.2018', '17.01.2018', 'R-1'],
      ['4003', '10', 'Other', '03.01.2018', '15.01.2018', '18.01.2018', 'R-2'],
      ['4004', '10', 'Other', '03.01.2018', '15.01.2018', '19.01.2018', 'R-3'],
    ]
    const paid = [['R-1', '16.01.2018', '10.01.2018'], ['R-1', '16.01.2018', '20.02.2018'], ['R-2', '18.01.2018', '21.02.2018'], ['R-7', '18.01.2018', '21.02.2018']]
    const { items, notes } = await openAll([...list(orders, head), csv('BSAK.csv', [['Referenz', 'Belegdatum', 'Ausgleichsdatum'], ...paid], ';')])
    expect([0, 1, 2, 3].map((i) => daysOf(items, i)[4])).toEqual(['2018-01-10', '', '2018-02-21', ''])
    expect(problems(items)['4001_00010']).toBe('prepaid')
    expect(notes).toContainEqual({ code: 'joined', n: 2, total: 2 })
  })

  test('a file that has nothing to do with the others is left out, and the note says so', async () => {
    const { items, notes } = await openAll([...list(plain(5)), csv('mitarbeiter.csv', [['Name', 'Eintritt'], ['Ann', '01.02.2017'], ['Bob', '01.03.2017']], ';')])
    expect(items.n).toBe(5)
    expect(notes).toContainEqual({ code: 'joined', n: 1, total: 2 })
  })
})
