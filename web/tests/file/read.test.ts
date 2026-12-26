import { gzipSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { FileError } from '../../src/file/contract.ts'
import { headerOf } from '../../src/file/read.ts'
import { dayText, styleOf } from '../../src/file/xlsx.ts'
import { bytes, csv, file, lines, rowsOf, tablesOf, xlsx, zip, type Cell } from './make.ts'

const HEAD = ['Bestellnummer', 'Position', 'Lieferant', 'Bestelldatum', 'Bezahlt am']
const DATA = [
  ['4500000001', '10', 'Süden & Höhe', '03.01.2018', '14.02.2018'],
  ['4500000001', '20', 'Süden & Höhe', '03.01.2018', ''],
  ['4500000002', '10', 'Größe "XL", GmbH', '05.01.2018', '28.02.2018'],
]
const TABLE = [HEAD, ...DATA]

/** Windows-1252 has these letters at the same place as Latin-1. */
const latin = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
const utf16 = (text: string, big = false, mark = true) => {
  const out = new Uint8Array((text.length + (mark ? 1 : 0)) * 2)
  const view = new DataView(out.buffer)
  ;[...(mark ? ['\ufeff'] : []), ...text].forEach((c, i) => view.setUint16(i * 2, c.charCodeAt(0), !big))
  return out
}

describe('text files', () => {
  test.each([[','], [';'], ['\t'], ['|']])('delimiter %j', async (d) => {
    expect(await rowsOf(csv('a.csv', TABLE, d))).toEqual(TABLE)
  })

  test.each<[string, Uint8Array]>([
    ['UTF-8', bytes(lines(TABLE))],
    ['UTF-8 with its mark', bytes('\ufeff' + lines(TABLE))],
    ['Windows-1252', latin(lines(TABLE))],
    ['UTF-16 as SAP writes it', utf16(lines(TABLE, '\t'))],
    ['UTF-16, high byte first', utf16(lines(TABLE), true)],
    ['UTF-16 without its mark', utf16(lines(TABLE), false, false)],
  ])('%s', async (_, content) => {
    expect(await rowsOf(file('a.csv', content))).toEqual(TABLE)
  })

  test.each([['\r\n'], ['\r'], ['\n']])('line end %j, with and without the last one', async (end) => {
    const text = lines(TABLE).replaceAll('\n', end)
    expect(await rowsOf(file('a.csv', text))).toEqual(TABLE)
    expect(await rowsOf(file('a.csv', text.slice(0, -end.length)))).toEqual(TABLE)
  })

  test('quotes hold line breaks, delimiters and quotes; a lone quote is just a character', async () => {
    const rows = [['Order', 'Vendor', 'Paid on'], ['1', 'two\nlines', 'x'], ['2', 'a "b", c', ''], ['3', '19" rack', 'z']]
    expect(await rowsOf(file('a.csv', 'Order,Vendor,Paid on\n1,"two\nlines",x\n2,"a ""b"", c",\n3,19" rack,z\n'))).toEqual(rows)
    expect(await rowsOf(file('a.csv', 'Order,Vendor,Paid on\n1,"open,x\n2,b,y\n'))).toEqual([rows[0], ['1', '"open', 'x'], ['2', 'b', 'y']])
  })

  test("Excel's hints: sep= in the first line and =\"0010\"", async () => {
    expect(await rowsOf(file('a.csv', 'sep=;\nBestellung;Position\n="0045";="00010"\n4;5\n'))).toEqual([['Bestellung', 'Position'], ['0045', '00010'], ['4', '5']])
  })

  test('title lines, blank lines and totals around the table', async () => {
    const text = `Auswertung Bestellungen;;;;\nStand: 31.12.2018;;;;\n\n${lines(TABLE, ';')}\n;;;;\nSumme;;;;\n`
    expect(await rowsOf(file('a.csv', text))).toEqual(TABLE)
  })

  test('SAP list with frames, dashed lines and a repeated header on every page', async () => {
    const wide = HEAD.map((h, c) => Math.max(h.length, ...DATA.map((r) => r[c].length)))
    const line = (r: string[]) => `|${r.map((s, c) => s.padEnd(wide[c])).join('|')}|`
    const rule = '-'.repeat(wide.reduce((n, w) => n + w + 1, 1))
    const page = [rule, line(HEAD), rule, ...DATA.map(line), rule]
    const text = ['25.12.2018     Dynamische Listenausgabe      1', '', ...page, '', ...page].join('\r\n')
    expect(await rowsOf(file('liste.txt', utf16(text)))).toEqual([HEAD, ...DATA, ...DATA])
  })

  test('two header lines: groups above, the same names below', async () => {
    const text = 'Bestellung;;Rechnung;\nNummer;Datum;Nummer;Datum\n45001;01.02.2018;R1;03.02.2018\n45002;02.02.2018;R2;04.02.2018\n'
    expect((await rowsOf(file('a.csv', text)))[0]).toEqual(['Bestellung Nummer', 'Bestellung Datum', 'Rechnung Nummer', 'Rechnung Datum'])
  })

  test('columns without any names are called A, B, C', async () => {
    expect(await rowsOf(csv('a.csv', DATA))).toEqual([['A', 'B', 'C', 'D', 'E'], ...DATA])
  })

  test('a long file is read in pieces without losing a cell', async () => {
    // Quotes, umlauts and line breaks fall on the borders between the pieces somewhere.
    const rows: Cell[][] = [HEAD]
    for (let i = 0; i < 120_000; i++) rows.push([`45${i}`, String(i % 90), i % 3 ? `Käufer ${i % 977}` : `Höhe "${i % 7}"\nGmbH; Köln`, `0${1 + (i % 9)}.01.2018`, i % 5 ? '14.02.2018' : ''])
    const text = lines(rows, ';')
    expect(text.length).toBeGreaterThan(4 << 20)
    const same = (got: string[][]) => got.length === rows.length && got.every((r, i) => r.every((s, c) => s === rows[i][c]))
    expect(same(await rowsOf(file('a.csv', text)))).toBe(true)
    expect(same(await rowsOf(file('a.csv', latin(text))))).toBe(true)
    expect(same(await rowsOf(file('a.txt', utf16(text))))).toBe(true)
    expect(same(await rowsOf(file('a.csv.gz', gzipSync(text))))).toBe(true)
  })

  test('files with the same columns are one table, others are not', async () => {
    const two = await tablesOf(csv('jan.csv', TABLE), csv('feb.csv', [HEAD, DATA[2]], ';'), csv('other.csv', [['Order', 'Paid on'], ['1', '2'], ['3', '4']]))
    expect(two.map((t) => t.rows.length)).toEqual([5, 3])
  })

  test('the header is the line with the most known names', () => {
    expect(headerOf([['Report'], ['Company', 'North'], ['PO number', 'Order date', 'x'], ['1', '2018-01-01', 'y']])).toBe(2)
    expect(headerOf([['Commande', 'Fournisseur', 'Le'], ['4501', 'Nord', '01/02/2018']])).toBe(0)
    expect(headerOf([['4501', 'Nord', '01/02/2018'], ['4502', 'Sud', '01/02/2018']])).toBe(-1)
  })
})

describe('Excel', () => {
  const sheet = (rows: Cell[][]) => [{ name: 'Tabelle1', rows }]
  const styled = (v: string | number, style: number) => ({ xml: `<c s="${style}"><v>${v}</v></c>` })

  test('texts, numbers and gaps', async () => {
    const rows: Cell[][] = [['Order', 'Vendor', 'Value', 'Paid on'], [4500000001, 'A & <B>', 12.5, null], ['0045', null, 1e-7, 'x']]
    expect(await rowsOf(file('a.xlsx', xlsx(sheet(rows))))).toEqual([['Order', 'Vendor', 'Value', 'Paid on'], ['4500000001', 'A & <B>', '12.5', ''], ['0045', '', '1e-7', 'x']])
  })

  test('days and times, by built-in and own formats', async () => {
    const formats = [14, 'dd\\.mm\\.yyyy;@', '[$-407]d. mmmm yyyy', 'yyyy-mm-dd hh:mm', '#,##0.00', 21, '0.00 &quot;day&quot;']
    const cells = [43101, 43101.5, 43101, 43101.75, 43101, 0.25, 43101]
    const rows = [['Order', 'B', 'C', 'D', 'E', 'F', 'G'], ...[1, 2].map((n) => [n, ...cells.slice(1).map((v, i) => styled(v, i + 2))])]
    const got = await rowsOf(file('a.xlsx', xlsx([{ name: 'x', rows }], { formats })))
    expect(got[1]).toEqual(['1', '2018-01-01 12:00:00', '2018-01-01', '2018-01-01 18:00:00', '43101', '06:00:00', '43101'])
  })

  test('workbooks that count from 1904', async () => {
    const rows = [['Order', 'Paid on'], [1, styled(41639, 1)], [2, styled(41640, 1)]]
    expect((await rowsOf(file('a.xlsx', xlsx([{ name: 'x', rows }], { formats: [14], from1904: true }))))[1]).toEqual(['1', '2018-01-01'])
    expect(dayText(41639.5, 'date', true)).toBe('2018-01-01 12:00:00')
  })

  test('formats that look like dates but are not', () => {
    for (const code of ['General', '0.00', '[Red]0;-0', '"Tag" 0', '[h]:mm']) expect(styleOf(170, code), code).toBe(undefined)
    for (const code of ['TT.MM.JJJJ', 'dd/mm/yy', 'mmm yy', '[$-409]d-mmm-yy;@']) expect(styleOf(170, code), code).toBe('date')
    for (const code of ['hh:mm:ss', 'h:mm AM/PM', 'mm:ss.0']) expect(styleOf(170, code), code).toBe('clock')
  })

  test('other ways to write a cell', async () => {
    const xml = (s: string) => ({ xml: s })
    const rows = [
      ['Order', 'Vendor', 'Storno', 'Paid on', 'Text'],
      [xml('<c t="inlineStr"><is><t>45</t></is></c>'), xml('<c t="str"><f>A1&amp;"x"</f><v>K&amp;M</v></c>'), xml('<c t="b"><v>1</v></c>'), xml('<c t="d"><v>2018-01-05</v></c>'), xml('<c t="inlineStr"><is><r><t>ri</t></r><r><t>ch</t></r></is></c>')],
      [xml('<c t="n"><v>46</v></c>'), xml('<c t="e"><v>#N/A</v></c>'), xml('<c t="b"><v>0</v></c>'), xml('<c s="1"/>'), xml('<c><f>1+1</f><v>2</v></c>')],
    ]
    expect((await rowsOf(file('a.xlsx', xlsx([{ name: 'x', rows }], { formats: [14] })))).slice(1)).toEqual([['45', 'K&M', '1', '2018-01-05', 'rich'], ['46', '', '0', '', '2']])
  })

  test('formatted texts, phonetic notes and Excel\'s own escapes in the shared list', async () => {
    const extra = '<si><r><rPr><b/></rPr><t>Süd</t></r><r><t>en</t></r><rPh sb="0" eb="1"><t>no</t></rPh></si><si><t>a_x000D_b</t></si><si/><si><t>end</t></si>'
    const s = (n: number) => ({ xml: `<c t="s"><v>${n}</v></c>` })
    const rows = [['Order', 'Vendor'], [1, s(2)], [2, s(3)], [3, s(4)], [4, s(5)]]
    expect((await rowsOf(file('a.xlsx', xlsx([{ name: 'x', rows }], { extra })))).slice(1).map((r) => r[1])).toEqual(['Süden', 'a\rb', '', 'end'])
  })

  test('sheets: notes are passed over, hidden ones are left out', async () => {
    const book = xlsx([
      { name: 'Info', rows: [['Export aus SAP'], ['bitte beachten']] },
      { name: 'Alt', rows: TABLE, hidden: true },
      { name: 'EKKO', rows: [['EBELN', 'BEDAT'], ['1', '20180101'], ['2', '20180102']] },
      { name: 'EKBE', rows: TABLE },
    ])
    expect((await tablesOf(file('sap.xlsx', book))).map((t) => [t.name, t.rows.length])).toEqual([['sap.xlsx: EKKO', 3], ['sap.xlsx: EKBE', 4]])
  })

  test('a workbook written with other prefixes and paths', async () => {
    const book = zip({
      'xl/workbook.xml': '<x:workbook xmlns:x="m" xmlns:rel="r"><x:sheets><x:sheet name="T" sheetId="1" rel:id="R1"/></x:sheets></x:workbook>',
      'xl/_rels/workbook.xml.rels': "<Relationships><Relationship Target='/xl/worksheets/first.xml' Id='R1'/></Relationships>",
      'xl/worksheets/first.xml':
        '<x:worksheet xmlns:x="m"><x:sheetData><x:row><x:c t="inlineStr"><x:is><x:t>Order</x:t></x:is></x:c><x:c t="inlineStr"><x:is><x:t>Paid on</x:t></x:is></x:c></x:row>' +
        '<x:row><x:c><x:v>1</x:v></x:c><x:c><x:v>2</x:v></x:c></x:row><x:row><x:c><x:v>3</x:v></x:c><x:c><x:v>4</x:v></x:c></x:row></x:sheetData></x:worksheet>',
    }, { method: 0 })
    expect(await rowsOf(file('a.xlsx', book))).toEqual([['Order', 'Paid on'], ['1', '2'], ['3', '4']])
  })
})

describe('packed files', () => {
  test('gz, and a zip with several files in it', async () => {
    expect(await rowsOf(file('a.csv.gz', gzipSync(lines(TABLE))))).toEqual(TABLE)
    const packed = zip({ 'export/a.csv': lines(TABLE), '__MACOSX/a.csv': 'x', 'b.xlsx': xlsx([{ name: 'x', rows: [['Order', 'Paid on'], [1, 2], [3, 4]] }]), 'readme.md': '# hi' })
    expect((await tablesOf(file('all.zip', packed))).map((t) => [t.name, t.rows.length])).toEqual([['a.csv', 4], ['b.xlsx', 3]])
  })
})

describe('XES', () => {
  test('one row per event, with what the case says repeated', async () => {
    const xes = `<?xml version="1.0"?><!-- a > comment --><log xmlns="http://www.xes-standard.org/">
      <global scope="event"><string key="concept:name" value="__INVALID__"/></global>
      <trace><string key="concept:name" value="45_1"/>
        <event><string key="concept:name" value="Order &amp; more"/><date key="time:timestamp" value="2018-01-02T12:00:00.000+01:00"/></event>
        <event><string key="concept:name" value="Pay"><string key="nested" value="x"/></string><date key="time:timestamp" value="2018-02-02T12:00:00.000+01:00"/></event>
        <string key="Vendor" value="V1"/>
      </trace><trace><string key="concept:name" value="45_2"/></trace></log>`
    expect(await rowsOf(file('a.xes', xes))).toEqual([
      ['case:concept:name', 'concept:name', 'time:timestamp', 'case:Vendor'],
      ['45_1', 'Order & more', '2018-01-02T12:00:00.000+01:00', 'V1'],
      ['45_1', 'Pay', '2018-02-02T12:00:00.000+01:00', 'V1'],
    ])
  })
})

describe('wrong files are named', () => {
  const xls = (inside = '') => Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, ...utf16(inside, false, false)])
  test.each<[string, string, string | Uint8Array, string]>([
    ['empty', 'a.csv', '', 'empty: a.csv'],
    ['PDF', 'a.pdf', '%PDF-1.7 ...', 'format: pdf'],
    ['old Excel', 'a.xls', xls(), 'format: xls'],
    ['Excel with a password', 'a.xlsx', xls('EncryptedPackage'), 'format: locked'],
    ['web page', 'export.xls', '<html><table><tr><td>1</td></tr></table></html>', 'format: html'],
    ['XML that is no log', 'a.xml', '<?xml version="1.0"?><orders><order id="1"/></orders>', 'format: xml'],
    ['JSON', 'a.json', '[{"order": 1}]', 'format: json'],
    ['picture', 'a.png', Uint8Array.from([0x89, 0x50, 0x4e, 0x47, ...new Array(200).fill(1)]), 'format: binary'],
    ['zip without tables', 'a.zip', zip({ 'a.md': '# hi' }), 'format: zip'],
    ['zip with a password', 'a.zip', zip({ 'a.csv': 'x' }, { flags: 1 }), 'format: locked'],
    ['binary workbook', 'a.xlsb', zip({ 'xl/workbook.bin': 'x' }), 'format: xlsb'],
    ['OpenDocument', 'a.ods', zip({ 'content.xml': '<x/>' }), 'format: ods'],
    ['half a workbook', 'a.xlsx', xlsx([{ name: 'x', rows: TABLE }]).subarray(0, 900), 'format: broken'],
    ['half a gz', 'a.csv.gz', gzipSync(lines(TABLE)).subarray(0, 60), 'format: broken'],
  ])('%s', async (_, name, content, message) => {
    const e = await tablesOf(file(name, content)).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(FileError)
    expect((e as Error).message).toBe(message)
  })

  test('a text or a single column is no table', async () => {
    expect(await tablesOf(file('a.txt', 'Dear team,\nplease find attached.\n'))).toEqual([])
    expect(await tablesOf(file('a.csv', 'Order\n1\n2\n'))).toEqual([])
    expect(await tablesOf(file('a.csv', 'Order,Paid on\n'))).toEqual([])
  })
})
