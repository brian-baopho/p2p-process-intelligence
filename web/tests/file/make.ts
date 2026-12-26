// Writes small files the way other programs do, so the tests need no binary fixtures.

import { crc32, deflateRawSync } from 'node:zlib'
import { read } from '../../src/file/read.ts'
import { openHere } from '../../src/file/open.ts'
import { close, type Table } from '../../src/file/table.ts'
import type { Answers } from '../../src/file/contract.ts'
import { BIT, CHECKS, itemName, NEVER, type Items } from '../../src/data/items.ts'

export type Cell = string | number | null
export const bytes = (text: string) => new TextEncoder().encode(text)
export const file = (name: string, content: string | Uint8Array) => new File([content as Uint8Array<ArrayBuffer>], name)

export const lines = (rows: Cell[][], delimiter = ',') =>
  rows.map((r) => r.map((c) => { const s = String(c ?? ''); return s.includes(delimiter) || /["\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s }).join(delimiter)).join('\n') + '\n'
export const csv = (name: string, rows: Cell[][], delimiter = ',') => file(name, lines(rows, delimiter))

/** All tables of the files as rows of text, the header first. */
export async function tablesOf(...files: File[]): Promise<{ name: string; rows: string[][] }[]> {
  const tables: Table[] = []
  for (const f of files) await read(f, tables, () => {})
  return tables.map(close).map(({ name, rows, columns }) => ({
    name,
    rows: [columns.map((c) => c.name), ...Array.from({ length: rows }, (_, r) => columns.map((c) => c.text(c.codes[r])))],
  }))
}
export const rowsOf = async (...files: File[]) => (await tablesOf(...files))[0].rows

/** Opens files and builds the items in one go. */
export async function openAll(files: File[], answers?: Answers) {
  const opened = await openHere(files)
  return { ...opened, ...(await opened.build(answers)) }
}

export function zip(files: Record<string, string | Uint8Array>, { flags = 0, method = 8 } = {}): Uint8Array {
  const parts: Buffer[] = []
  const list: Buffer[] = []
  let at = 0
  for (const [name, content] of Object.entries(files)) {
    const raw = typeof content === 'string' ? Buffer.from(content) : Buffer.from(content)
    const packed = method === 8 ? deflateRawSync(raw) : raw
    const path = Buffer.from(name)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(flags, 6)
    head.writeUInt16LE(method, 8)
    head.writeUInt32LE(crc32(raw), 14)
    head.writeUInt32LE(packed.length, 18)
    head.writeUInt32LE(raw.length, 22)
    head.writeUInt16LE(path.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    head.copy(entry, 6, 4, 28)
    entry.writeUInt32LE(at, 42)
    list.push(entry, path)
    parts.push(head, path, packed)
    at += 30 + path.length + packed.length
  }
  const size = list.reduce((n, b) => n + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(list.length / 2, 8)
  end.writeUInt16LE(list.length / 2, 10)
  end.writeUInt32LE(size, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, ...list, end])
}

const letter = (c: number) => String.fromCharCode(65 + c)
export interface Sheet {
  name: string
  /** `<c>` elements by hand, or plain values. */
  rows: (Cell | { xml: string })[][]
  hidden?: boolean
}
/** A workbook; numbers are written as they are, texts into the shared list. `formats` become styles 1, 2 ... */
export function xlsx(sheets: Sheet[], { formats = [] as (string | number)[], from1904 = false, extra = '' } = {}): Uint8Array {
  const texts: string[] = []
  const cell = (v: Sheet['rows'][number][number], r: number, c: number) => {
    if (v === null) return ''
    if (typeof v === 'object') return v.xml.replace('<c', `<c r="${letter(c)}${r + 1}"`)
    if (typeof v === 'number') return `<c r="${letter(c)}${r + 1}"><v>${v}</v></c>`
    return `<c r="${letter(c)}${r + 1}" t="s"><v>${texts.push(`<t xml:space="preserve">${v.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t>`) - 1}</v></c>`
  }
  const body = sheets.map((s) => s.rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join('')}</row>`).join(''))
  const own = formats.flatMap((f, i) => (typeof f === 'string' ? [`<numFmt numFmtId="${170 + i}" formatCode="${f}"/>`] : []))
  return zip({
    'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns:r="r"><workbookPr${from1904 ? ' date1904="1"' : ''}/><sheets>${sheets
      .map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
    'xl/styles.xml': `<styleSheet><numFmts>${own.join('')}</numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/>${formats
      .map((f, i) => `<xf numFmtId="${typeof f === 'number' ? f : 170 + i}"/>`)
      .join('')}</cellXfs></styleSheet>`,
    'xl/sharedStrings.xml': `<sst>${texts.map((t) => `<si>${t}</si>`).join('')}${extra}</sst>`,
    ...Object.fromEntries(body.map((b, i) => [`xl/worksheets/sheet${i + 1}.xml`, `<worksheet><sheetData>${b}</sheetData></worksheet>`])),
  })
}

/** The checks an item fails, by its name; an item without any has ''. */
export const problems = (items: Items) =>
  Object.fromEntries(Array.from({ length: items.n }, (_, i) => [itemName(items, i), CHECKS.filter((c) => items.bits[i] & BIT[c]).join(' ')]))

/** The five days of an item, as in the file; '' for what never happened. */
export function daysOf(items: Items, i = 0): string[] {
  const { po, goods, bill, booked, paid } = items.times!
  return [po, goods, bill, booked, paid].map((t) => (t[i] === NEVER ? '' : new Date(items.epoch + t[i] * 60_000).toISOString().slice(0, 10)))
}

export function pathOf(items: Items, i = 0): string[] {
  const { of, from, steps, activities } = items.paths!
  return Array.from(steps.subarray(from[of[i]], from[of[i] + 1]), (s) => activities[s].name)
}

export const nameOf = (items: Items, dimension: 'vendor' | 'area' | 'type' | 'flow', i = 0) => items.dims[dimension].names[items.dims[dimension].of[i]]
