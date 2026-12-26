import { describe, expect, test } from 'vitest'
import { PAID, RULE_SHIFT } from '../../src/data/items.ts'
import { csv, daysOf, nameOf, openAll, pathOf, problems, type Cell } from './make.ts'

type Posting = [vgabe: string, bewtp: string, bwart: string, shkzg: string, posted: string, document: string, user: string]
const GR: Posting = ['1', 'E', '101', 'S', '20180115', '20180114', 'CEM']
const IR: Posting = ['2', 'Q', '', 'S', '20180120', '20180112', 'DAN']
/** What happens to each item besides a normal receipt and invoice. */
const CASES: Record<string, Posting[]> = {
  normal: [GR, IR],
  'receipt reversed': [GR, ['1', 'E', '102', 'H', '20180116', '20180116', 'CEM'], ['1', 'E', '101', 'S', '20180117', '20180117', 'CEM'], IR],
  'goods returned': [GR, ['1', 'E', '122', 'H', '20180116', '20180116', 'CEM'], IR],
  'return without a movement type': [GR, ['1', 'E', '', 'H', '20180116', '20180116', 'CEM'], IR],
  'credit memo': [GR, IR, ['2', 'Q', '', 'H', '20180125', '20180124', 'DAN']],
  'subsequent debit': [GR, IR, ['3', 'N', '', 'S', '20180125', '20180124', 'DAN']],
  service: [['9', 'D', '', 'S', '20180115', '20180115', 'CEM'], IR],
  'service taken back': [['9', 'D', '', 'S', '20180115', '20180115', 'CEM'], ['9', 'D', '', 'H', '20180116', '20180116', 'CEM'], IR],
  'delivery only': [['8', 'L', '', 'S', '20180113', '20180113', 'CEM'], GR],
  'same person': [['1', 'E', '101', 'S', '20180115', '20180114', 'ANN'], IR],
}
const NAMES = Object.keys(CASES)
const EKBE = ['EBELN', 'EBELP', 'VGABE', 'BEWTP', 'BWART', 'SHKZG', 'BUDAT', 'BLDAT', 'ERNAM']
const order = (i: number) => String(4500000001 + i)
const history = NAMES.flatMap((name, i) => CASES[name].map((p): Cell[] => [order(i), '00010', ...p]))
const ekbe = (head = EKBE, rows = history) => csv('EKBE.csv', [head, ...rows], ';')

const EKKO = [['EBELN', 'LIFNR', 'BEDAT', 'ERNAM', 'EKGRP'], ...NAMES.map((_, i) => [order(i), `10${i % 3}`, i === 9 ? '20180113' : '20180103', 'ANN', '001'])]
const EKPO = [['EBELN', 'EBELP', 'MATKL', 'NETWR', 'WEPOS', 'WEBRE', 'PSTYP', 'AEDAT'], ...NAMES.map((_, i) => [order(i), '00010', 'IT', String(100 + i), 'X', 'X', '0', '20180103'])]

const checksOf = (items: Parameters<typeof problems>[0]) => Object.fromEntries(Object.values(problems(items)).map((p, i) => [NAMES[i], p]))

describe('SAP order history', () => {
  test('alone it can only show what was taken back, and says what the other checks need', async () => {
    const { items, inspection, notes } = await openAll([ekbe()])
    expect(inspection.kind).toBe('history')
    expect(inspection.questions).toEqual([])
    expect(items.checks).toEqual(['changed'])
    expect(checksOf(items)).toEqual({
      normal: '',
      'receipt reversed': 'changed',
      'goods returned': 'changed',
      'return without a movement type': 'changed',
      'credit memo': 'changed',
      'subsequent debit': '',
      service: '',
      'service taken back': 'changed',
      'delivery only': '',
      'same person': '',
    })
    expect(notes).toEqual([
      { code: 'noOrderDate', checks: ['early'], table: 'EKKO' },
      { code: 'noPayment', checks: ['prepaid'], table: 'BSAK' },
      { code: 'noUsers', checks: ['duties'], table: 'EKKO' },
      { code: 'noChanges', checks: ['changed'], table: 'CDPOS' },
      { code: 'noVendor', table: 'EKKO' },
      { code: 'noArea', table: 'EKPO' },
    ])
    expect(daysOf(items)).toEqual(['', '2018-01-15', '2018-01-12', '2018-01-20', ''])
    expect(pathOf(items, 1)).toEqual(['Vendor creates invoice', 'Record Goods Receipt', 'Cancel Goods Receipt', 'Record Goods Receipt', 'Record Invoice Receipt'])
    expect(pathOf(items, 4).at(-1)).toBe('Credit Memo or Cancelled Invoice')
    expect(pathOf(items, 6)).toContain('Record Service Entry Sheet')
    expect(pathOf(items, 8)).toEqual(['Record Goods Receipt'])
    // Nobody says that goods are required, but where they came the payment can be compared with them.
    expect(nameOf(items, 'flow')).toBe('3-way')
  })

  test.each<[string, string[]]>([
    ['long German names', ['Einkaufsbeleg', 'Position', 'Vorgangsart', 'Bestellentwicklungstyp', 'Bewegungsart', 'Soll/Haben-Kennz.', 'Buchungsdatum', 'Belegdatum', 'Angelegt von']],
    ['short German names', ['EinkBeleg', 'Pos', 'VgA', 'BTy', 'BwA', 'S/H', 'Buch.dat.', 'Belegdat.', 'Angel. von']],
    ['English names', ['Purchasing Document', 'Item', 'Trans./event type', 'PO history category', 'Movement type', 'Debit/Credit Ind.', 'Posting Date', 'Document Date', 'Created by']],
  ])('%s give the same', async (_, head) => {
    const { items, inspection } = await openAll([ekbe(head)])
    expect(inspection.questions).toEqual([])
    expect(problems(items)).toEqual(problems((await openAll([ekbe()])).items))
    expect(daysOf(items)).toEqual(['', '2018-01-15', '2018-01-12', '2018-01-20', ''])
  })

  test.each([['VGABE'], ['BEWTP'], ['SHKZG'], ['BWART'], ['ERNAM']])('without %s', async (name) => {
    const c = EKBE.indexOf(name)
    const without = <T,>(r: T[]) => r.filter((_, k) => k !== c)
    const { items, inspection } = await openAll([ekbe(without(EKBE), history.map(without))])
    expect(inspection.questions).toEqual([])
    const all = checksOf(items)
    // Without the sign, only the movement type tells a return from a receipt.
    const lost = name === 'SHKZG' ? ['return without a movement type', 'credit memo', 'service taken back'] : []
    for (const x of ['receipt reversed', 'goods returned', 'return without a movement type', 'credit memo', 'service taken back']) expect(all[x], x).toBe(lost.includes(x) ? '' : 'changed')
  })

  test('with order heads and items: order date, buyer, vendor, area, rule and value', async () => {
    const { items, inspection, notes } = await openAll([csv('EKKO.csv', EKKO, ';'), csv('EKPO.csv', EKPO, ';'), ekbe()])
    expect(inspection.kind).toBe('history')
    expect(inspection.questions).toEqual([])
    expect(inspection.rows).toBe(history.length)
    expect(items.checks).toEqual(['changed', 'early', 'duties'])
    // EKPO also has the day of the last change, so nothing is missing for that check.
    expect(notes).toEqual([{ code: 'noPayment', checks: ['prepaid'], table: 'BSAK' }, { code: 'joined', n: 3, total: 3 }])
    expect(checksOf(items)['same person']).toBe('early duties')
    expect(items.bits[9] >> RULE_SHIFT).toBe(1)
    expect(daysOf(items)).toEqual(['2018-01-03', '2018-01-15', '2018-01-12', '2018-01-20', ''])
    expect([nameOf(items, 'vendor', 4), nameOf(items, 'area'), nameOf(items, 'flow'), items.value![3]]).toEqual(['101', 'IT', '3-way, invoice after GR', 103])
  })

  test('change documents name the item in one long key', async () => {
    const cdpos = [
      ['OBJECTCLAS', 'OBJECTID', 'TABNAME', 'TABKEY', 'FNAME', 'UDATE', 'USERNAME', 'TCODE'],
      ['EINKBELEG', order(0), 'EKPO', `100${order(0)}00010`, 'NETPR', '20180110', 'ANN', 'ME22N'],
      ['EINKBELEG', order(3), 'EKPO', `100${order(3)}00010`, 'KEY', '20180103', 'ANN', 'ME21N'],
      ['EINKBELEG', order(6), 'EKKO', `100${order(6)}`, 'ZTERM', '20180110', 'ANN', 'ME22N'],
      ['EINKBELEG', order(8), 'EKKO', `100${order(8)}`, 'FRGKE', '20180104', 'ANN', 'ME29N'],
    ]
    const { items, notes } = await openAll([ekbe(), csv('EKKO.csv', EKKO, ';'), csv('CDPOS.csv', cdpos, ';')])
    const all = checksOf(items)
    expect([all.normal, all.service, all['subsequent debit'], all['delivery only']]).toEqual(['changed', 'changed', '', 'duties'])
    expect(pathOf(items)).toContain('Change Price')
    expect(pathOf(items, 6)).toContain('Change payment term')
    expect(items.bits[8] >> RULE_SHIFT).toBe(2)
    expect(notes.map((n) => n.code)).not.toContain('noChanges')
  })

  test('the last change of an item, and payments by invoice number', async () => {
    const head = [...EKBE, 'XBLNR']
    const rows = history.map((r) => [...r, r[2] === '2' ? `R${String(r[0]).slice(-2)}` : ''])
    const ekpo = EKPO.map((r, i) => (i === 1 ? [...r.slice(0, 7), '20180118'] : r))
    const bsak = [['BUKRS', 'LIFNR', 'XBLNR', 'BLDAT', 'AUGDT', 'DMBTR'], ...NAMES.slice(0, 3).map((_, i) => ['1000', '100', `R0${i + 1}`, '20180112', i ? '20180220' : '20180110', '100.00'])]
    const { items, notes } = await openAll([ekbe(head, rows), csv('EKKO.csv', EKKO, ';'), csv('EKPO.csv', ekpo, ';'), csv('BSAK.csv', bsak, ';')])
    expect(items.checks).toEqual(['changed', 'early', 'duties', 'prepaid'])
    expect(checksOf(items).normal).toBe('changed prepaid')
    expect(pathOf(items)).toContain('Change Purchase Order Item')
    expect(Array.from(items.bits, (b) => +!!(b & PAID))).toEqual([1, 1, 1, 0, 0, 0, 0, 0, 0, 0])
    expect(items.value![0]).toBe(100)
    expect(notes.map((n) => n.code)).toEqual(['joined'])
  })

  test('without the day of the last change, a note says that changes of the order are not seen', async () => {
    const { items, notes } = await openAll([ekbe(), csv('EKKO.csv', EKKO, ';'), csv('EKPO.csv', EKPO.map((r) => r.slice(0, 7)), ';')])
    expect(items.checks).toContain('changed')
    expect(notes).toContainEqual({ code: 'noChanges', checks: ['changed'], table: 'CDPOS' })
  })

  test('two histories, e.g. of two years, are one', async () => {
    const second = history.map(([o, ...r]) => [String(+o! + 1000), ...r])
    const { items, inspection } = await openAll([ekbe(), csv('EKBE 2019.csv', [['Einkaufsbeleg', 'Pos.', 'VGABE', 'BEWTP', 'BWART', 'SHKZG', 'Buchungsdatum', 'Belegdatum', 'Angelegt von'], ...second])])
    expect(items.n).toBe(NAMES.length * 2)
    expect(inspection.rows).toBe(history.length * 2)
  })

  test('order date and vendor joined into the same sheet, both dates called "Belegdatum" and both people "Angelegt von"', async () => {
    const head = ['Einkaufsbeleg', 'Position', 'Belegdatum', 'Lieferant', 'Angelegt von', 'Vorgangsart', 'Bewegungsart', 'S/H', 'Buchungsdatum', 'Belegdatum', 'Angelegt von']
    const rows = history.map(([o, p, vgabe, , bwart, sign, posted, paper, who]) => [o, p, '20180113', '100', 'ANN', vgabe, bwart, sign, posted, paper, who])
    const { items, inspection } = await openAll([csv('sqvi.csv', [head, ...rows], ';')])
    expect(inspection.questions).toEqual([])
    expect(daysOf(items)).toEqual(['2018-01-13', '2018-01-15', '2018-01-12', '2018-01-20', ''])
    expect(checksOf(items)['same person']).toBe('early duties')
    expect(checksOf(items)['delivery only']).toBe('')
  })

  test('orders and items without their history are a list of orders', async () => {
    const { items, inspection, notes } = await openAll([csv('EKKO.csv', EKKO, ';'), csv('EKPO.csv', EKPO, ';')])
    expect(inspection.kind).toBe('items')
    expect(items.n).toBe(NAMES.length)
    expect(nameOf(items, 'vendor', 1)).toBe('101')
    expect(items.checks).toEqual(['changed'])
    expect(notes.map((n) => n.table)).toContain('EKBE')
  })
})
