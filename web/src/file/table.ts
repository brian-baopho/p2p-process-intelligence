// A table is kept column by column. Every different text of a column is stored once, as bytes,
// and a row only holds its number. So a million rows fit into one browser tab, and a date or an
// amount is read once per different value instead of once per row.

type Codes = Uint8Array | Uint16Array | Uint32Array

const decoder = new TextDecoder()
const encoder = new TextEncoder()

export function grown<T extends Codes | Float64Array>(a: T, room: number): T {
  const out = new (a.constructor as new (n: number) => T)(room)
  out.set(a as Codes)
  return out
}

/** Numbers different texts in the order they appear. Number 0 is the empty text. */
export class Dict {
  size = 1
  private bytes = new Uint8Array(256)
  private end = new Uint32Array(16)
  private hash = new Uint32Array(16)
  /** The number of a text sits at the place its hash names, or in the next free one. */
  private slots = new Uint32Array(32)

  add(src: Uint8Array, from: number, to: number): number {
    if (from >= to) return 0
    const h = hashOf(src, from, to)
    const mask = this.slots.length - 1
    let at = h & mask
    for (let k = this.slots[at]; k; k = this.slots[at]) {
      if (this.hash[k] === h && this.same(k, src, from, to)) return k
      at = (at + 1) & mask
    }
    const k = this.size++
    const start = this.end[k - 1]
    const end = start + to - from
    if (end > this.bytes.length) this.bytes = grown(this.bytes, end * 2)
    if (k >= this.end.length) {
      this.end = grown(this.end, k * 2)
      this.hash = grown(this.hash, k * 2)
    }
    for (let i = from, j = start; i < to; i++, j++) this.bytes[j] = src[i]
    this.end[k] = end
    this.hash[k] = h
    this.slots[at] = k
    if (this.size * 2 > this.slots.length) this.spread()
    return k
  }

  /** Returns the number of a text, or 0 when it does not occur. */
  find(text: string): number {
    const src = encoder.encode(text)
    const h = hashOf(src, 0, src.length)
    const mask = this.slots.length - 1
    let at = h & mask
    for (let k = this.slots[at]; k; k = this.slots[at]) {
      if (this.hash[k] === h && this.same(k, src, 0, src.length)) return k
      at = (at + 1) & mask
    }
    return 0
  }

  text(k: number): string {
    return k ? decoder.decode(this.raw(k)) : ''
  }

  /** Returns the bytes of a text; the paths of a process are stored the same way. */
  raw(k: number): Uint8Array {
    return this.bytes.subarray(this.end[k - 1], this.end[k])
  }

  private same(k: number, src: Uint8Array, from: number, to: number): boolean {
    const start = this.end[k - 1]
    if (this.end[k] - start !== to - from) return false
    for (let i = from, j = start; i < to; i++, j++) if (this.bytes[j] !== src[i]) return false
    return true
  }

  private spread() {
    const slots = new Uint32Array(this.slots.length * 4)
    const mask = slots.length - 1
    for (let k = 1; k < this.size; k++) {
      let at = this.hash[k] & mask
      while (slots[at]) at = (at + 1) & mask
      slots[at] = k
    }
    this.slots = slots
  }
}

function hashOf(src: Uint8Array, from: number, to: number): number {
  let h = 0x811c9dc5
  for (let i = from; i < to; i++) h = Math.imul(h ^ src[i], 0x01000193)
  return (h ^ (h >>> 15)) >>> 0
}

export class Column extends Dict {
  name: string
  /** Each row holds the number of its text; rows that were never set are empty. */
  codes: Codes = new Uint8Array(1024)

  constructor(name: string) {
    super()
    this.name = name
  }

  set(row: number, src: Uint8Array, from: number, to: number): void {
    this.put(row, this.add(src, from, to))
  }

  setText(row: number, text: string): void {
    const src = encoder.encode(text)
    this.set(row, src, 0, src.length)
  }

  put(row: number, code: number): void {
    // One byte per row is enough for most columns; take more only when it is needed.
    if (code > 255 && this.codes.BYTES_PER_ELEMENT < 2) this.codes = Uint16Array.from(this.codes)
    if (code > 65_535 && this.codes.BYTES_PER_ELEMENT < 4) this.codes = Uint32Array.from(this.codes)
    if (row >= this.codes.length) {
      if (!code) return
      this.codes = grown(this.codes, Math.max(row + 1, this.codes.length * 2))
    }
    this.codes[row] = code
  }

  private occurs: { rows: number; codes: number[] } | null = null

  /** Returns the numbers of the texts that stand in a row. Lines that were taken out again leave others behind. */
  used(): number[] {
    if (this.occurs?.rows !== this.codes.length) {
      const seen = new Uint8Array(this.size)
      for (const code of this.codes) seen[code] = 1
      const codes: number[] = []
      for (let k = 1; k < this.size; k++) if (seen[k]) codes.push(k)
      this.occurs = { rows: this.codes.length, codes }
    }
    return this.occurs.codes
  }

  /** Works out one number per different text, e.g. its date. The empty text gives NaN. */
  numbers(read: (text: string) => number): Float64Array {
    const out = new Float64Array(this.size)
    out[0] = NaN
    for (let k = 1; k < this.size; k++) out[k] = read(this.text(k))
    return out
  }
}

export interface Table {
  /** This is the file name, with the sheet name when the file has several tables. */
  name: string
  rows: number
  columns: Column[]
  /** The file had more rows than were read. */
  cut?: boolean
}

/** Gives every column exactly one number per row, also after its last filled one. */
export function close(table: Table): Table {
  for (const c of table.columns) {
    if (c.codes.length < table.rows) c.codes = grown(c.codes, table.rows)
    c.codes = c.codes.subarray(0, table.rows)
  }
  return table
}
