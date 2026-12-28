// From a dropped file to tables. What a file is gets decided by its first bytes, because
// "export.xls" from SAP is often plain text. Large files are read in pieces, in a worker.

import { FileError } from './contract.ts'
import { isName } from './names.ts'
import { Column, type Table } from './table.ts'
import { parseDate } from './values.ts'
import { readZip } from './xlsx.ts'
import { join, readXes, type Chunks } from './xml.ts'

const SLICE = 4 << 20
/** More rows than this do not fit into one browser tab; the visitor is told. */
const MAX_ROWS = 5_000_000
/** The line with the column names is looked for in this many rows. */
const HEAD = 100

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export type Seen = (bytes: number) => void

/** Gives the bytes in pieces, so that a large file never has to be in memory as a whole. */
export async function* slices(file: Blob, seen: Seen): Chunks {
  for (let at = 0; at < file.size; at += SLICE) {
    const b = new Uint8Array(await file.slice(at, at + SLICE).arrayBuffer())
    seen(b.length)
    yield b
  }
}

/** Unpacks as it reads. The small pieces are put together, which makes the rest faster. */
export async function* inflate(packed: Blob, format: 'gzip' | 'deflate-raw', seen: Seen): Chunks {
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(b, out) {
      seen(b.length)
      out.enqueue(b)
    },
  })
  const reader = packed.stream().pipeThrough(count).pipeThrough(new DecompressionStream(format)).getReader()
  const room = new Uint8Array(1 << 20)
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (size && (done || size + value.length > room.length)) {
        yield room.slice(0, size)
        size = 0
      }
      if (done) return
      if (value.length > room.length) yield value
      else {
        room.set(value, size)
        size += value.length
      }
    }
  } catch (e) {
    throw e instanceof TypeError ? new FileError('format', 'broken') : e
  } finally {
    void reader.cancel().catch(() => {})
  }
}

/** UTF-16 is recognised by its mark or, without one, by the zero in every second byte. */
function utf16(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return 'utf-16le'
  if (b[0] === 0xfe && b[1] === 0xff) return 'utf-16be'
  const zeros = [0, 0]
  const n = Math.min(b.length, 2000)
  for (let i = 0; i < n; i++) if (!b[i]) zeros[i % 2]++
  return zeros[1] > n * 0.3 && zeros[0] < n * 0.05 ? 'utf-16le' : zeros[0] > n * 0.3 && zeros[1] < n * 0.05 ? 'utf-16be' : ''
}

/** Counts letters written the UTF-8 way against bytes that cannot be UTF-8. */
function utf8ness(b: Uint8Array): number {
  let score = 0
  let i = 0
  // A piece can start in the middle of a letter.
  while (i < 3 && (b[i] & 0xc0) === 0x80) i++
  for (; i < b.length; i++) {
    const c = b[i]
    if (c < 128) continue
    const more = c >= 0xf0 ? 3 : c >= 0xe0 ? 2 : c >= 0xc2 ? 1 : 0
    let k = 1
    while (k <= more && (b[i + k] & 0xc0) === 0x80) k++
    if (more && k > more) score++
    else if (i + more < b.length) score--
    i += k - 1
  }
  return score
}

const WINDOWS = Array.from({ length: 256 }, (_, c) => encoder.encode(new TextDecoder('windows-1252').decode(new Uint8Array([c]))))

function fromWindows(b: Uint8Array): Uint8Array {
  let size = b.length
  for (let i = 0; i < b.length; i++) if (b[i] > 127) size += WINDOWS[b[i]].length - 1
  if (size === b.length) return b
  const out = new Uint8Array(size)
  for (let i = 0, j = 0; i < b.length; i++) {
    if (b[i] < 128) out[j++] = b[i]
    else for (const c of WINDOWS[b[i]]) out[j++] = c
  }
  return out
}

/** Turns everything into UTF-8. SAP writes UTF-16, and Excel's plain CSV is Windows-1252. */
async function* utf8(chunks: Chunks): Chunks {
  let wide: TextDecoder | null = null
  let score = 0
  let first = true
  for await (let b of chunks) {
    if (first) {
      first = false
      const name = utf16(b)
      if (name) wide = new TextDecoder(name)
      else if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
        b = b.subarray(3)
        score = 1
      }
    }
    if (wide) yield encoder.encode(wide.decode(b, { stream: true }))
    else {
      score ||= utf8ness(b)
      yield score < 0 ? fromWindows(b) : b
    }
  }
}

const letter = (c: number): string => (c >= 26 ? letter(Math.floor(c / 26) - 1) : '') + String.fromCharCode(65 + (c % 26))
/** A text can name a column if it has letters and is neither a date nor a sentence. */
const isLabel = (s: string) => s.length < 80 && /\p{L}/u.test(s) && parseDate(s) !== parseDate(s)
const isRule = (s: string) => /^[-=_+|* ]{3,}$/.test(s)

/** Finds the line that names the columns. The result is -1 when the data starts at once. */
export function headerOf(rows: string[][]): number {
  const cells = rows.map((r) => r.filter(Boolean))
  const wide = cells.map((c) => c.length).filter((n) => n > 1).sort((a, b) => a - b)
  const usual = wide[wide.length >> 1] ?? 2
  let first = -1
  let best = -1
  let most = 1
  cells.forEach((c, i) => {
    if (c.length < Math.max(2, usual / 2) || c.filter(isLabel).length < c.length * 0.8) return
    if (first < 0) first = i
    const known = c.filter(isName).length
    // "Order" and "Invoice" may stand above "Number, Date, Number, Date": the fuller line has the names.
    if (known > most || (i && best === i - 1 && known === most && c.length > cells[best].length)) [best, most] = [i, known]
  })
  if (best >= 0) return best
  // Names in another language still show as a line of labels above lines that hold numbers and dates.
  const next = cells[first + 1]
  return first >= 0 && next && next.filter(isLabel).length < next.length ? first : -1
}

/** Takes cells row by row, finds the header and fills the columns below it. */
export class Rows {
  private head: string[][] | null = [[]]
  private columns: (Column | undefined)[] = []
  private touched = new Uint32Array(64)
  private n = 0
  table: Table | null = null

  constructor(
    private name: string,
    /** These tables were read before; one with the same header is continued. */
    private tables: Table[],
  ) {}

  get full(): boolean {
    return !!this.table && this.table.rows >= MAX_ROWS
  }

  cell(c: number, b: Uint8Array, from: number, to: number): void {
    // Blanks around a value mean nothing; SAP pads its lists with them, some with C2 A0.
    while (from < to && (b[from] <= 32 || (b[from] === 0xc2 && b[from + 1] === 0xa0 && ++from))) from++
    while (from < to && (b[to - 1] <= 32 || (b[to - 1] === 0xa0 && b[to - 2] === 0xc2 && to--))) to--
    // ="0010" keeps Excel from dropping the zeros.
    if (b[from] === 61 && b[from + 1] === 34 && b[to - 1] === 34 && to - from > 2) [from, to] = [from + 2, to - 1]
    if (from >= to || c > 2000) return
    if (this.head) {
      this.head[this.head.length - 1][c] = decoder.decode(b.subarray(from, to))
      return
    }
    const column = (this.columns[c] ??= this.unnamed(c))
    column.set(this.table!.rows, b, from, to)
    if (this.n === this.touched.length) {
      const more = new Uint32Array(this.n * 2)
      more.set(this.touched)
      this.touched = more
    }
    this.touched[this.n++] = c
  }

  text(c: number, s: string): void {
    const b = encoder.encode(s)
    this.cell(c, b, 0, b.length)
  }

  endRow(): void {
    if (this.head) {
      const row = this.head[this.head.length - 1]
      if (!row.length || (row.filter(Boolean).length === 1 && isRule(row.find(Boolean)!))) this.head[this.head.length - 1] = []
      else if (this.head.length === HEAD) this.start()
      else this.head.push([])
      return
    }
    // A single value in a wide table is a page title, a dashed line or a total.
    if (this.n > 1 || (this.n === 1 && this.columns.length < 3)) this.table!.rows++
    else this.dropRow()
    this.n = 0
  }

  /** Forgets the cells of a row that is not complete. */
  dropRow(): void {
    if (this.head) this.head[this.head.length - 1] = []
    else for (let i = 0; i < this.n; i++) this.columns[this.touched[i]]!.put(this.table!.rows, 0)
    this.n = 0
  }

  /** Returns the finished table, or null when the file held none. */
  finish(): Table | null {
    if (this.head) this.start()
    const table = this.table
    if (!table) return null
    if (this.full) table.cut = true
    dropRepeatedHeaders(table)
    return table
  }

  private start(): void {
    const rows = this.head!.filter((r) => r.length)
    this.head = null
    const at = headerOf(rows)
    const width = Math.max(0, ...rows.map((r) => r.length))
    if (width < 2 || rows.length - at < 2) return void (this.table = null)
    const names = at < 0 ? Array.from({ length: width }, (_, c) => letter(c)) : named(rows, at)
    const same = this.tables.find((t) => !t.cut && sameNames(t.columns, names))
    if (same) {
      let k = 0
      names.forEach((name, c) => {
        if (name) this.columns[c] = same.columns[k++]
      })
      this.table = same
    } else {
      names.forEach((name, c) => {
        if (name) this.columns[c] = new Column(name)
      })
      this.table = { name: this.name, rows: 0, columns: this.columns.filter((c) => c !== undefined) }
      this.tables.push(this.table)
    }
    for (const row of rows.slice(at + 1)) {
      // Some lists name the columns twice, first the field and then its meaning.
      const cells = row.filter(Boolean)
      if (at >= 0 && cells.length > 2 && cells.filter(isName).length > cells.length / 2) continue
      row.forEach((s, c) => s && this.text(c, s))
      this.endRow()
    }
  }

  /** A column without a name is kept only if something is in it. */
  private unnamed(c: number): Column {
    const column = new Column(letter(c))
    this.table!.columns.push(column)
    return column
  }
}

const sameNames = (columns: Column[], names: string[]) => {
  const have = names.filter(Boolean)
  return have.length > 1 && have.length <= columns.length && have.every((n, k) => columns[k].name === n)
}

/** Names the columns. Two "Date" columns under "Order" and "Invoice" get both parts. */
function named(rows: string[][], at: number): string[] {
  const names = Array.from(rows[at], (s) => (s ?? '').replace(/\s+/g, ' '))
  const above = at ? rows[at - 1] : []
  const groups = above.filter(Boolean)
  if (groups.length < 2 || !groups.every(isLabel) || new Set(names.filter(Boolean)).size === names.filter(Boolean).length) return names
  let group = ''
  return names.map((name, c) => {
    group = above[c] || group
    return name && names.indexOf(name) !== names.lastIndexOf(name) ? `${group} ${name}`.trim() : name
  })
}

/** Lists with page breaks repeat their header; those lines are taken out again. */
function dropRepeatedHeaders(table: Table): void {
  const where = table.columns.map((c) => c.find(c.name))
  const some = where.flatMap((k, c) => (k ? [c] : []))
  if (some.length < 2) return
  let to = 0
  for (let row = 0; row < table.rows; row++) {
    let same = 0
    for (const c of some) if (table.columns[c].codes[row] === where[c]) same++
    if (same * 2 > some.length && same > 1) continue
    if (to !== row) for (const c of table.columns) c.put(to, c.codes[row] ?? 0)
    to++
  }
  for (let row = to; row < table.rows; row++) for (const c of table.columns) c.put(row, 0)
  table.rows = to
}

const [TAB, NEWLINE, RETURN, QUOTE] = [9, 10, 13, 34]
const DELIMITERS = [TAB, 59, 124, 44]

/** Finds the character that splits most lines into the same number of cells. */
function delimiterOf(b: Uint8Array): number {
  const lines: number[][] = [[0, 0, 0, 0]]
  let quoted = false
  for (let i = 0; i < b.length && lines.length < 200; i++) {
    const c = b[i]
    if (c === QUOTE) quoted = !quoted
    else if (c === NEWLINE || (c === RETURN && b[i + 1] !== NEWLINE)) {
      // A quote that is never closed is just a character.
      quoted = false
      lines.push([0, 0, 0, 0])
    } else if (!quoted) {
      const k = DELIMITERS.indexOf(c)
      if (k >= 0) lines[lines.length - 1][k]++
    }
  }
  let best = 44
  let most = 0
  DELIMITERS.forEach((d, k) => {
    const often = new Map<number, number>()
    for (const l of lines) if (l[k]) often.set(l[k], (often.get(l[k]) ?? 0) + 1)
    for (const [cells, times] of often) if (cells * times > most) [best, most] = [d, cells * times]
  })
  return best
}

/** Returns the place of the closing quote, 0 if the text is not really in quotes, and -1 if it goes on. */
function closing(b: Uint8Array, from: number, delimiter: number, last: boolean): number {
  for (let i = from + 1; ; i++) {
    i = b.indexOf(QUOTE, i)
    if (i < 0) return last || b.length - from > 1 << 16 ? 0 : -1
    if (b[i + 1] === QUOTE) i++
    else {
      let k = i + 1
      while (b[k] === 32) k++
      if (k >= b.length) return last ? i : -1
      return b[k] === delimiter || b[k] === NEWLINE || b[k] === RETURN ? i : 0
    }
  }
}

function withoutDoubles(b: Uint8Array): Uint8Array {
  if (b.indexOf(QUOTE) < 0) return b
  const out = new Uint8Array(b.length)
  let n = 0
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i]
    if (b[i] === QUOTE && b[i + 1] === QUOTE) i++
  }
  return out.subarray(0, n)
}

/** Reads all complete lines and returns where the first incomplete one starts. */
function readLines(b: Uint8Array, delimiter: number, rows: Rows, last: boolean): number {
  const n = b.length
  let line = 0
  let at = 0
  let c = 0
  while (at < n && !rows.full) {
    let end = 0
    if (b[at] === QUOTE) {
      end = closing(b, at, delimiter, last)
      if (end < 0) break
      if (end) {
        const inner = withoutDoubles(b.subarray(at + 1, end))
        rows.cell(c, inner, 0, inner.length)
        at = end + 1
        while (b[at] === 32) at++
      }
    }
    const from = at
    while (at < n && b[at] !== delimiter && b[at] !== NEWLINE && b[at] !== RETURN) at++
    if (at === n && !last) break
    if (!end) rows.cell(c, b, from, at)
    if (b[at] === delimiter && at < n) {
      c++
      at++
      if (at < n || !last) continue
    }
    rows.endRow()
    c = 0
    line = at = b[at] === RETURN && b[at + 1] === NEWLINE ? at + 2 : at + 1
  }
  if (line < n && !rows.full) rows.dropRow()
  return Math.min(line, n)
}

async function readText(name: string, chunks: Chunks, tables: Table[]): Promise<void> {
  const rows = new Rows(name, tables)
  let rest: Uint8Array = new Uint8Array(0)
  let delimiter = 0
  for await (const chunk of chunks) {
    let b = join(rest, chunk)
    if (!delimiter) {
      // Excel can name the character itself in the first line.
      const hint = /^sep=(.)\r?\n/i.exec(decoder.decode(b.subarray(0, 10)))
      if (hint) b = b.subarray(hint[0].length)
      delimiter = hint ? hint[1].charCodeAt(0) : delimiterOf(b.subarray(0, 1 << 17))
    }
    rest = b.subarray(readLines(b, delimiter, rows, false))
    if (rest.length > 4 * SLICE) throw new FileError('noTable', name)
    if (rows.full) break
  }
  if (rest.length && !rows.full) readLines(rest, delimiter || 44, rows, true)
  rows.finish()
}

const starts = (b: Uint8Array, bytes: number[]) => bytes.every((x, i) => b[i] === x)

/** Reads one file and adds what it holds to `tables`. */
export async function read(file: Blob & { name: string }, tables: Table[], seen: Seen): Promise<void> {
  if (!file.size) throw new FileError('empty', file.name)
  const b = new Uint8Array(await file.slice(0, 1 << 16).arrayBuffer())
  // Not loaded on demand: Safari would start the worker's own code a second time and forget what is open.
  if (starts(b, [0x50, 0x4b, 3, 4])) return readZip(file, tables, seen)
  if (starts(b, [0x25, 0x50, 0x44, 0x46])) throw new FileError('format', 'pdf')
  if (starts(b, [0xd0, 0xcf, 0x11, 0xe0])) {
    // This is the old Excel format. A workbook with a password hides inside the same wrapper.
    const all = [b, new Uint8Array(await file.slice(-(1 << 16)).arrayBuffer())].map((x) => decoder.decode(x.filter((c) => c)))
    throw new FileError('format', all.some((x) => x.includes('EncryptedPackage')) ? 'locked' : 'xls')
  }
  if (starts(b, [0x1f, 0x8b])) return readPlain(file.name.replace(/\.gz$/i, ''), () => inflate(file, 'gzip', seen), tables)
  return readPlain(file.name, () => slices(file, seen), tables)
}

/** Reads XES, CSV and their relatives; `open` starts from the beginning. */
export async function readPlain(name: string, open: () => Chunks, tables: Table[]): Promise<void> {
  const chunks = utf8(open())[Symbol.asyncIterator]()
  const { value, done } = await chunks.next()
  if (done) throw new FileError('empty', name)
  const b: Uint8Array = value
  const kind = kindOf(b)
  if (kind) throw new FileError('format', kind)
  async function* all(): Chunks {
    yield b
    for (let next = await chunks.next(); !next.done; next = await chunks.next()) yield next.value
  }
  if (/^\s*</.test(decoder.decode(b.subarray(0, 200)))) tables.push(await readXes(name, all(), MAX_ROWS))
  else await readText(name, all(), tables)
}

/** Recognises text files that are no table, or none this app can open. */
function kindOf(b: Uint8Array): string {
  const head = decoder.decode(b.subarray(0, 1 << 16))
  if (/^\s*(<!doctype html|<html|<head|<table|mime-version:)/i.test(head)) return 'html'
  if (/^\s*</.test(head)) return /<(\w+:)?log[\s>]/.test(head) ? '' : 'xml'
  if (/^\s*(\{\s*["}]|\[\s*[[{"\]])/.test(head)) return 'json'
  let odd = 0
  for (let i = 0; i < Math.min(b.length, 4000); i++) if (b[i] < 9 || (b[i] > 13 && b[i] < 32)) odd++
  return odd > 8 ? 'binary' : ''
}
