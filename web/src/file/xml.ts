// Reads XML as it comes in pieces, without building a document: XES logs have hundreds of megabytes,
// and a worksheet with 100,000 rows has millions of tags. It works on UTF-8 bytes.

import { FileError } from './contract.ts'
import { Column, type Table } from './table.ts'

export type Chunks = AsyncIterable<Uint8Array>

const LT = 60
const GT = 62
const SLASH = 47
const QUOTE = 34
const APOSTROPHE = 39
const COLON = 58
const EQUALS = 61

/** A handler is told where the bytes of one tag or text are. The buffer is reused, so read them at once. */
interface Handler {
  /** `from..to` is the tag without its brackets; `empty` means it closes itself. */
  open(b: Uint8Array, from: number, to: number, empty: boolean): void
  close(b: Uint8Array, from: number, to: number): void
  text?(b: Uint8Array, from: number, to: number): void
}

export function join(a: Uint8Array, b: Uint8Array): Uint8Array {
  if (!a.length) return b
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

/** Reads until the end, or until `done` says that the rest is not needed. */
export async function readXml(chunks: Chunks, on: Handler, done = () => false): Promise<void> {
  let rest: Uint8Array = new Uint8Array(0)
  for await (const chunk of chunks) {
    const b = join(rest, chunk)
    rest = b.subarray(scan(b, on))
    // A single tag or text of this size does not occur; the file is something else.
    if (rest.length > 32 << 20) throw new FileError('format', 'xml')
    if (done()) return
  }
}

/** Handles all complete tags and texts and returns where the first incomplete one starts. */
function scan(b: Uint8Array, on: Handler): number {
  const n = b.length
  let at = 0
  while (at < n) {
    if (b[at] !== LT) {
      const end = b.indexOf(LT, at)
      if (end < 0) return at
      if (on.text) on.text(b, at, end)
      at = end
    }
    const next = b[at + 1]
    if (next === undefined) return at
    if (next === 33 || next === 63) {
      // These are <!-- comment -->, <![CDATA[ text ]]>, <?xml ... ?> and <!DOCTYPE ...>.
      if (at + 9 > n) return at
      const kind = b[at + 2]
      const [a, z] = next === 63 ? [63, GT] : kind === 45 ? [45, 45] : kind === 91 ? [93, 93] : [0, GT]
      let i = at + 2 + (kind === 45 ? 2 : 0)
      while (i < n && !(b[i + 1] === z && (a === 0 || b[i] === a) && (a !== z || b[i + 2] === GT))) i++
      if (i >= n) return at
      if (kind === 91 && on.text) on.text(b, at + 9, i)
      at = i + (a === z ? 3 : 2)
      continue
    }
    // A ">" inside quotes belongs to a value.
    let i = at + 1
    let quote = 0
    for (; i < n; i++) {
      const c = b[i]
      if (quote) {
        if (c === quote) quote = 0
      } else if (c === GT) break
      else if (c === QUOTE || c === APOSTROPHE) quote = c
    }
    if (i === n) return at
    if (next === SLASH) on.close(b, at + 2, i)
    else {
      const empty = b[i - 1] === SLASH
      on.open(b, at + 1, empty ? i - 1 : i, empty)
    }
    at = i + 1
  }
  return at
}

/** Finds the start of the tag's name after a prefix such as "x:". */
export function nameStart(b: Uint8Array, from: number, to: number): number {
  for (let i = from; i < to && b[i] > 32; i++) if (b[i] === COLON) return i + 1
  return from
}

/** Calls `found` for each attribute with the places of its name and value. */
export function attributes(
  b: Uint8Array,
  from: number,
  to: number,
  found: (name: number, nameEnd: number, value: number, valueEnd: number) => void,
): void {
  let i = from
  while (i < to && b[i] > 32) i++
  while (i < to) {
    while (i < to && b[i] <= 32) i++
    const name = i
    while (i < to && b[i] !== EQUALS && b[i] > 32) i++
    const nameEnd = i
    while (i < to && b[i] !== QUOTE && b[i] !== APOSTROPHE) i++
    if (i >= to) return
    const end = b.indexOf(b[i], i + 1)
    if (end < 0 || end > to) return
    found(name, nameEnd, i + 1, end)
    i = end + 1
  }
}

const decoder = new TextDecoder()
const encoder = new TextEncoder()
const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }

export const decode = (s: string) =>
  s.includes('&')
    ? s.replace(/&(#x?)?(\w+);/gi, (all, code: string | undefined, v: string) => {
        if (!code) return ENTITIES[v] ?? all
        const n = parseInt(v, code.length > 1 ? 16 : 10)
        return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''
      })
    : s

/** Stores a value, with &amp; and the like written out. */
export function put(column: Column, b: Uint8Array, from: number, to: number): number {
  let i = from
  while (i < to && b[i] !== 38) i++
  if (i === to) return column.add(b, from, to)
  const text = encoder.encode(decode(decoder.decode(b.subarray(from, to))))
  return column.add(text, 0, text.length)
}

const E = 101
const V = 118
const T = 116
const R = 114
const G = 103
const K = 107
const ATTRIBUTE = new Uint8Array(128)
// These letters start string, date, int, id, float and boolean; list and container only hold others.
for (const c of 'sdifb') ATTRIBUTE[c.charCodeAt(0)] = 1

/** Hides the difference between an attribute of the whole case and one of a single event. */
class Names {
  private codes = new Column('')
  columns: (Column | undefined)[] = []
  constructor(
    private prefix: string,
    private all: Column[],
  ) {}

  of(b: Uint8Array, from: number, to: number): number {
    const k = put(this.codes, b, from, to)
    if (!this.columns[k]) this.all.push((this.columns[k] = new Column(this.prefix + this.codes.text(k))))
    return k
  }
}

/**
 * Reads XES, the exchange format for event logs: <trace> is one item, <event> one step of it. It gives one
 * row per event; attributes of the trace get a "case:" name and are repeated on each row.
 */
export async function readXes(name: string, chunks: Chunks, most: number): Promise<Table> {
  const columns: Column[] = []
  const ofCase = new Names('case:', columns)
  const ofEvent = new Names('', columns)
  const table: Table = { name, rows: 0, columns }
  /** Holds what the current trace says about itself: attribute and value numbers in turn. */
  let trace: number[] = []
  let first = 0
  let inTrace = false
  let inEvent = false
  /** Counts open tags inside an attribute; what they say describes the attribute, not the event. */
  let nested = 0
  let skip = false // <global> only lists defaults, so it is skipped.
  let traces = 0
  let key = 0
  let keyEnd = 0
  let value = 0
  let valueEnd = 0
  const attribute = (a: number, aEnd: number, v: number, vEnd: number, b: Uint8Array) => {
    if (b[a] === K && aEnd - a === 3) [key, keyEnd] = [v, vEnd]
    else if (b[a] === V && aEnd - a === 5) [value, valueEnd] = [v, vEnd]
  }

  await readXml(
    chunks,
    {
      open(b, from, to, empty) {
        const i = nameStart(b, from, to)
        const c = b[i]
        if (c === G) skip = !empty
        if (skip) return
        if (c === T && b[i + 1] === R) {
          inTrace = !empty
          trace = []
          first = table.rows
          traces++
        } else if (c === E && b[i + 1] === V) {
          inEvent = !empty
          if (empty) table.rows++
        } else if (inTrace) {
          if (!nested && ATTRIBUTE[c]) {
            keyEnd = key = valueEnd = value = 0
            attributes(b, from, to, (a, aEnd, v, vEnd) => attribute(a, aEnd, v, vEnd, b))
            if (keyEnd) {
              const names = inEvent ? ofEvent : ofCase
              const k = names.of(b, key, keyEnd)
              const code = put(names.columns[k]!, b, value, valueEnd)
              if (inEvent) names.columns[k]!.put(table.rows, code)
              else trace.push(k, code)
            }
          }
          if (!empty) nested++
        }
      },
      close(b, from, to) {
        const i = nameStart(b, from, to)
        const c = b[i]
        if (c === G) skip = false
        else if (skip) return
        else if (c === E && b[i + 1] === V) {
          inEvent = false
          nested = 0
          table.rows++
        } else if (c === T && b[i + 1] === R) {
          inTrace = false
          nested = 0
          for (let a = 0; a < trace.length; a += 2) {
            const column = ofCase.columns[trace[a]]!
            for (let row = first; row < table.rows; row++) column.put(row, trace[a + 1])
          }
        } else if (nested) nested--
      },
    },
    () => table.rows >= most,
  )
  if (!traces) throw new FileError('format', 'xml')
  if (!table.rows) throw new FileError('empty')
  if (table.rows >= most) {
    table.cut = true
    // The last item may not be complete.
    if (inTrace) table.rows = first
  }
  return table
}
