// Reads Excel workbooks without a library. An .xlsx file is a zip of XML files: the sheets, one list of
// all texts, and the cell styles, which are the only sign that 43101 means 1 January 2018.

import { FileError } from './contract.ts'
import { inflate, read, readPlain, Rows, slices, type Seen } from './read.ts'
import type { Table } from './table.ts'
import { attributes, decode, join, nameStart, readXml, type Chunks } from './xml.ts'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

interface Entry {
  name: string
  packed: boolean
  size: number
  /** Its own header starts here in the zip. */
  at: number
}

const bytes = async (file: Blob, from: number, to: number) =>
  new DataView(await file.slice(Math.max(0, from), to).arrayBuffer())

/** Reads the zip's table of contents, which stands at its end. */
async function contents(file: Blob): Promise<Entry[]> {
  const from = Math.max(0, file.size - 66_000)
  const tail = await bytes(file, from, file.size)
  let end = tail.byteLength - 22
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new FileError('format', 'broken')
  let size = tail.getUint32(end + 12, true)
  let at = tail.getUint32(end + 16, true)
  if (at === 0xffffffff && end >= 20) {
    // Large zips keep the real numbers in a second record.
    const second = Number(tail.getBigUint64(end - 12, true))
    const big = await bytes(file, second, second + 56)
    size = Number(big.getBigUint64(40, true))
    at = Number(big.getBigUint64(48, true))
  }
  const list = await bytes(file, at, at + size)
  const out: Entry[] = []
  for (let i = 0; i + 46 <= list.byteLength && list.getUint32(i, true) === 0x02014b50; ) {
    const [nameLength, extraLength, noteLength] = [28, 30, 32].map((k) => list.getUint16(i + k, true))
    if (list.getUint16(i + 8, true) & 1) throw new FileError('format', 'locked')
    const method = list.getUint16(i + 10, true)
    if (method !== 0 && method !== 8) throw new FileError('format', 'zip')
    const entry: Entry = {
      name: decoder.decode(new Uint8Array(list.buffer, i + 46, nameLength)),
      packed: method === 8,
      size: list.getUint32(i + 20, true),
      at: list.getUint32(i + 42, true),
    }
    const extra = i + 46 + nameLength
    for (let k = extra; k + 4 <= extra + extraLength; k += 4 + list.getUint16(k + 2, true)) {
      if (list.getUint16(k, true) !== 1) continue
      let field = k + 4
      if (list.getUint32(i + 24, true) === 0xffffffff) field += 8
      if (entry.size === 0xffffffff) [entry.size, field] = [Number(list.getBigUint64(field, true)), field + 8]
      if (entry.at === 0xffffffff) entry.at = Number(list.getBigUint64(field, true))
    }
    out.push(entry)
    i = extra + extraLength + noteLength
  }
  return out
}

async function* unpack(file: Blob, entry: Entry, seen: Seen): Chunks {
  const head = await bytes(file, entry.at, entry.at + 30)
  if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new FileError('format', 'broken')
  const from = entry.at + 30 + head.getUint16(26, true) + head.getUint16(28, true)
  const part = file.slice(from, from + entry.size)
  yield* entry.packed ? inflate(part, 'deflate-raw', seen) : slices(part, seen)
}

async function textOf(file: Blob, entry: Entry | undefined, seen: Seen): Promise<string> {
  let text = ''
  const utf8 = new TextDecoder()
  if (entry) for await (const b of unpack(file, entry, seen)) text += utf8.decode(b, { stream: true })
  return text
}

/** Reads the attributes of all tags with this name. It is meant for the small files of a workbook. */
function tags(xml: string, name: string): Record<string, string>[] {
  return [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}\\b([^>]*)>`, 'g'))].map(([, inside]) =>
    Object.fromEntries([...inside.matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1], decode(m[2] ?? m[3])])),
  )
}

type Style = 'date' | 'clock' | undefined

/** Tells whether a number format such as dd\.mm\.yyyy;@ shows a day, a time of day or, like [h]:mm, just an amount. */
export function styleOf(id: number, code: string | undefined): Style {
  if (code === undefined) {
    if ((id >= 18 && id <= 21) || id === 45 || id === 47) return 'clock'
    return (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) ? 'date' : undefined
  }
  if (/\[[hms]+\]/i.test(code)) return undefined
  const bare = code.replace(/"[^"]*"|\\.|\[[^\]]*\]|[_*]./g, '').split(';')[0].toLowerCase()
  if (/general|standard|[0#?]/.test(bare.replace(/s[.,]0+/g, 's'))) return undefined
  return /[dyj]|mmm/.test(bare) ? 'date' : /[hs]/.test(bare) ? 'clock' : /m/.test(bare) ? 'date' : undefined
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Writes an Excel day number as text; the time is left out when there is none. */
export function dayText(serial: number, style: Style, from1904: boolean): string {
  const seconds = Math.round((serial - 25_569 + (from1904 && serial >= 1 ? 1462 : 0)) * 86_400)
  const d = new Date(seconds * 1000)
  if (Number.isNaN(d.getTime())) return ''
  const clock = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
  if (serial < 1) return style === 'clock' ? clock : ''
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  return seconds % 86_400 ? `${day} ${clock}` : day
}

/** Keeps all texts of the workbook in one block; a cell only holds a number into this list. */
class Texts {
  bytes = new Uint8Array(1 << 16)
  end = new Uint32Array(1024)
  size = 0
  n = 0

  add(b: Uint8Array): void {
    if (this.size + b.length > this.bytes.length) {
      const more = new Uint8Array((this.size + b.length) * 2)
      more.set(this.bytes.subarray(0, this.size))
      this.bytes = more
    }
    this.bytes.set(b, this.size)
    this.size += b.length
  }

  next(): void {
    if (++this.n === this.end.length) {
      const more = new Uint32Array(this.n * 2)
      more.set(this.end)
      this.end = more
    }
    this.end[this.n] = this.size
  }
}

/** Returns the text between two tags, with &amp; and Excel's _x000D_ written out. */
function plainText(b: Uint8Array, from: number, to: number): Uint8Array {
  const part = b.subarray(from, to)
  if (part.indexOf(38) < 0 && part.indexOf(95) < 0) return part
  return encoder.encode(decode(decoder.decode(part)).replace(/_x([\da-f]{4})_/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))))
}

const is = (b: Uint8Array, from: number, to: number, name: string) => {
  for (let k = 0; k < name.length; k++) if (b[from + k] !== name.charCodeAt(k)) return false
  const next = b[from + name.length]
  return from + name.length === to || next <= 32
}

async function readTexts(chunks: Chunks): Promise<Texts> {
  const texts = new Texts()
  let inText = false
  let phonetic = false
  await readXml(chunks, {
    open(b, from, to, empty) {
      const i = nameStart(b, from, to)
      if (is(b, i, to, 't')) inText = !empty && !phonetic
      else if (is(b, i, to, 'rPh')) phonetic = !empty
      else if (empty && is(b, i, to, 'si')) texts.next()
    },
    close(b, from, to) {
      const i = nameStart(b, from, to)
      if (is(b, i, to, 't')) inText = false
      else if (is(b, i, to, 'rPh')) phonetic = false
      else if (is(b, i, to, 'si')) texts.next()
    },
    text(b, from, to) {
      if (inText) texts.add(plainText(b, from, to))
    },
  })
  return texts
}

const [R, S, T] = [114, 115, 116]

async function readSheet(chunks: Chunks, rows: Rows, texts: Texts, styles: Style[], from1904: boolean): Promise<void> {
  /** Dates repeat a lot, so each is written out once. */
  const days = new Map<string, string>()
  let column = -1
  let style = 0
  let type = 0
  let taking = false
  let done = false
  /** Text written into the cell itself can come in several differently formatted pieces. */
  let text: Uint8Array | null = null
  const cell = (b: Uint8Array, from: number, to: number) => {
    if (type === S) {
      let k = 0
      for (let i = from; i < to; i++) if (b[i] > 47 && b[i] < 58) k = k * 10 + b[i] - 48
      if (k < texts.n) rows.cell(column, texts.bytes, texts.end[k], texts.end[k + 1])
    } else if (type === 1) {
      const piece = plainText(b, from, to)
      text = text ? join(text, piece) : piece.slice()
    } else if (type === 0) {
      const look = styles[style]
      const raw = decoder.decode(b.subarray(from, to))
      if (look && +raw >= 0) {
        let day = days.get(raw + look)
        if (day === undefined) {
          day = dayText(+raw, look, from1904)
          if (days.size < 200_000) days.set(raw + look, day)
        }
        rows.text(column, day)
      } else if (/[.eE]/.test(raw)) rows.text(column, String(+raw))
      else rows.cell(column, b, from, to)
    }
  }
  await readXml(
    chunks,
    {
      open(b, from, to, empty) {
        const i = nameStart(b, from, to)
        if (is(b, i, to, 'c')) {
          column++
          style = type = 0
          attributes(b, from, to, (name, nameEnd, v, vEnd) => {
            if (nameEnd - name !== 1) return
            if (b[name] === R) {
              let c = 0
              for (let k = v; k < vEnd && b[k] > 64; k++) c = c * 26 + (b[k] & 31)
              column = c - 1
            } else if (b[name] === S) for (let k = v; k < vEnd; k++) style = style * 10 + b[k] - 48
            // The letter s means the number of a shared text, n a number and e an error; all others are text.
            else if (b[name] === T) type = b[v] === S && vEnd - v === 1 ? S : b[v] === 110 ? 0 : b[v] === 101 ? 2 : 1
          })
        } else if (is(b, i, to, 'v') || is(b, i, to, 't')) taking = !empty
        else if (is(b, i, to, 'row')) column = -1
      },
      close(b, from, to) {
        const i = nameStart(b, from, to)
        if (is(b, i, to, 'v') || is(b, i, to, 't')) taking = false
        else if (is(b, i, to, 'c')) {
          if (text) rows.cell(column, text, 0, text.length)
          text = null
        } else if (is(b, i, to, 'row')) rows.endRow()
        else if (is(b, i, to, 'sheetData')) done = true
      },
      text(b, from, to) {
        if (taking) cell(b, from, to)
      },
    },
    () => done || rows.full,
  )
}

/** Reads a workbook, or a zip that holds CSV or XES files. */
export async function readZip(file: Blob & { name: string }, tables: Table[], seen: Seen): Promise<void> {
  const list = await contents(file)
  const find = (end: string) => list.find((e) => e.name.toLowerCase().endsWith(end))
  const book = find('xl/workbook.xml')
  if (!book) {
    if (find('xl/workbook.bin')) throw new FileError('format', 'xlsb')
    if (find('content.xml')) throw new FileError('format', 'ods')
    return readPacked(file, list, tables, seen)
  }
  const text = await textOf(file, book, seen)
  const folder = book.name.slice(0, -'workbook.xml'.length)
  const targets = new Map(tags(await textOf(file, find('xl/_rels/workbook.xml.rels'), seen), 'Relationship').map((r) => [r.Id, r.Target]))
  const from1904 = tags(text, 'workbookPr').some((p) => /^(1|true)$/.test(p.date1904))
  const looks = await textOf(file, find('xl/styles.xml'), seen)
  const codes = new Map(tags(looks, 'numFmt').map((f) => [f.numFmtId, f.formatCode]))
  const formats = /<(?:\w+:)?cellXfs\b[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(looks)?.[0] ?? ''
  const styles = tags(formats, 'xf').map((x) => styleOf(+(x.numFmtId ?? 0), codes.get(x.numFmtId)))
  const shared = find('xl/sharedstrings.xml')
  const texts = shared ? await readTexts(unpack(file, shared, seen)) : new Texts()

  const sheets = tags(text, 'sheet')
  const visible = sheets.filter((s) => !/hidden/i.test(s.state ?? ''))
  for (const sheet of visible.length ? visible : sheets) {
    const target = targets.get(Object.entries(sheet).find(([k]) => /(^|:)id$/.test(k))?.[1] ?? '') ?? ''
    const path = target.startsWith('/') ? target.slice(1) : folder + target
    const entry = list.find((e) => e.name === path)
    if (!entry || !/sheet/i.test(path)) continue
    const rows = new Rows(sheets.length > 1 ? `${file.name}: ${sheet.name}` : file.name, tables)
    await readSheet(unpack(file, entry, seen), rows, texts, styles, from1904)
    rows.finish()
  }
}

async function readPacked(file: Blob, list: Entry[], tables: Table[], seen: Seen): Promise<void> {
  const useful = list.filter((e) => /\.(csv|tsv|txt|xes|xml|gz|xlsx|xlsm)$/i.test(e.name) && !/^__MACOSX|\/\./.test(e.name))
  if (!useful.length) throw new FileError('format', 'zip')
  for (const entry of useful) {
    const name = entry.name.replace(/^.*\//, '')
    if (/\.(gz|xls.)$/i.test(name)) {
      const parts: BlobPart[] = []
      for await (const b of unpack(file, entry, seen)) parts.push(b as Uint8Array<ArrayBuffer>)
      await read(new File(parts, name), tables, () => {})
    } else await readPlain(name, () => unpack(file, entry, seen), tables)
  }
}
