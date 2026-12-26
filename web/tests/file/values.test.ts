import { describe, expect, test } from 'vitest'
import { Column } from '../../src/file/table.ts'
import { amountsOf, dayOrder, isTick, parseDate, parseSerial, saysYes, userKind } from '../../src/file/values.ts'

const iso = (t: number) => (t === t ? new Date(t).toISOString().slice(0, 16).replace('T00:00', '') : '')

describe('dates', () => {
  test.each([
    ['2018-01-03', '2018-01-03'],
    ['2018/1/3', '2018-01-03'],
    ['20180103', '2018-01-03'],
    ['20180103101500', '2018-01-03T10:15'],
    ['20180103 101500', '2018-01-03T10:15'],
    ['2018-01-03 10:15', '2018-01-03T10:15'],
    ['2018-01-03T10:15:00Z', '2018-01-03T10:15'],
    ['2018-01-03T10:15:00.000+01:00', '2018-01-03T09:15'],
    ['2018-01-03T00:00:00+02:00', '2018-01-03'],
    ['03.01.2018', '2018-01-03'],
    ['3.1.18', '2018-01-03'],
    ['3. 1. 2018', '2018-01-03'],
    ['03.01.2018 10:15:30', '2018-01-03T10:15'],
    ['03.01.2018, 10:15 Uhr', '2018-01-03T10:15'],
    ['Mi, 03.01.2018', '2018-01-03'],
    ['Mittwoch, 3. Januar 2018', '2018-01-03'],
    ['3. März 2018', '2018-03-03'],
    ['3-Mar-2018', '2018-03-03'],
    ['3 Mai 18', '2018-05-03'],
    ['Dec 3, 2018', '2018-12-03'],
    ['3rd December 2018', '2018-12-03'],
    ['1/3/2018 9:05 PM', '2018-03-01T21:05'],
    ['12/01/2018 12:05 AM', '2018-01-12T00:05'],
  ])('%s', (text, expected) => {
    expect(iso(parseDate(text))).toBe(expected)
  })

  test('slashes and hyphens follow the order of the column, dots are always day first', () => {
    expect(['1/3/2018', '1-3-2018', '1.3.2018'].map((s) => iso(parseDate(s, 'mdy')))).toEqual(['2018-01-03', '2018-01-03', '2018-03-01'])
  })

  test('what is no date, or stands for none', () => {
    for (const s of ['', '-', '00.00.0000', '00000000', '31.12.9999', '1900-01-01', '1970-01-01', '30.02.2018', '2018-13-01', '4500000001', '101', '2018', '01.2018', '12.50', '1,234.50', 'Order 1', 'may be', '10:15'])
      expect(parseDate(s), s).toBeNaN()
  })

  test('as numbers: Excel days, Unix seconds and milliseconds; never the order numbers of SAP', () => {
    expect(['43103', '43103.5', '1514937600', '1514937600000'].map((s) => iso(parseSerial(s)))).toEqual(['2018-01-03', '2018-01-03T12:00', '2018-01-03', '2018-01-03'])
    for (const s of ['4500000001', '4100000001', '10', '00010', '101', '99999', '2018-01-03']) expect(parseSerial(s), s).toBeNaN()
  })

  test('day or month first is decided by the whole column', () => {
    expect(dayOrder(['03/04/2018', '25/04/2018'])).toBe('dmy')
    expect(dayOrder(['03/04/2018', '04/25/2018'])).toBe('mdy')
    expect(dayOrder(['03/04/2018', '05/05/2018'])).toBe('either')
    expect(dayOrder(['05/05/2018', '03.04.2018', '2018-04-03'])).toBe(null)
  })
})

test('amounts: the whole column tells which mark stands before the cents', () => {
  const read = (...texts: string[]) => {
    const column = new Column('Wert')
    texts.forEach((s, row) => column.setText(row, s))
    return Array.from(column.codes.subarray(0, texts.length), (code) => amountsOf(column)[code])
  }
  expect(read('1.234,56', '12,5', '1.000')).toEqual([1234.56, 12.5, 1000])
  expect(read('1,234.56', '12.5', '1,000')).toEqual([1234.56, 12.5, 1000])
  expect(read('1.234', '5.000')).toEqual([1234, 5000])
  expect(read('1,234', '5,000')).toEqual([1234, 5000])
  expect(read('1.234.567', '12')).toEqual([1234567, 12])
  // SAP writes the minus behind the number.
  expect(read('12,50-', '-3,10', '(4,00)', '7,25 €', 'EUR 8,00')).toEqual([-12.5, -3.1, -4, 7.25, 8])
  expect(read('n/a', '5,10')).toEqual([NaN, 5.1])
})

test('yes, no and ticks', () => {
  for (const s of ['x', 'X', 'ja', 'yes', 'TRUE', '1', '3', 'geändert']) expect(saysYes(s), s).toBe(true)
  for (const s of ['', '0', '0,00', 'nein', 'no', 'false', '-', 'n/a', 'none']) expect(saysYes(s), s).toBe(false)
  expect(['X', 'ja', 'nein', '0'].every(isTick)).toBe(true)
  expect(isTick('3-way')).toBe(false)
})

test('jobs and interfaces are not people', () => {
  for (const s of ['BATCH', 'WF-BATCH', 'batch_07', 'Batch 1', 'BATCHUSER', 'SAP_WFRT', 'SYSTEM', 'RFCUSER', 'Workflow', 'svc-bot', 'Automatic run', 'EDI']) expect(userKind(s), s).toBe('batch')
  for (const s of ['MUSTER', 'user_012', 'P001', 'Erika Muster', 'ABOT01', 'WOLF', 'EDITH', '10023', 'JOBST']) expect(userKind(s), s).toBe('person')
  for (const s of ['', 'NONE', 'n/a', 'unbekannt', '-']) expect(userKind(s), s).toBe('none')
})
