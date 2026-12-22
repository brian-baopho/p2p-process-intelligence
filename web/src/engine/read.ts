// Readers for the two formats process logs come in: CSV and IEEE XES. Both produce one flat
// table with a row per event. XES attributes of the trace get the prefix "case:", which is also
// what pm4py writes, so an XES file and its CSV export are mapped the same way.

export interface Table {
  columns: string[]
  rows: string[][]
}

export class LogError extends Error {
  constructor(
    public code: 'empty' | 'tooManyEvents' | 'noTraces' | 'format' | 'columns' | 'dates',
    public detail = '',
  ) {
    super(code + (detail ? `: ${detail}` : ''))
  }
}

/** Above this the browser tab would run out of memory on an ordinary laptop. */
export const MAX_EVENTS = 1_000_000

/** Equal strings share one copy; logs repeat the same few activity and vendor names. */
function interner() {
  const seen = new Map<string, string>()
  return (s: string) => {
    if (s.length > 80) return s
    const hit = seen.get(s)
    if (hit !== undefined) return hit
    // The slice of a large chunk would keep the whole chunk alive, so copy it once.
    const copy = JSON.parse(JSON.stringify(s)) as string
    seen.set(copy, copy)
    return copy
  }
}

function guessDelimiter(head: string): string {
  // Count only outside quotes, on the header line.
  const line = head.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '')
  const best = [',', ';', '\t', '|'].map((d) => [d, line.split(d).length] as const)
  best.sort((a, b) => b[1] - a[1])
  return best[0][1] > 1 ? best[0][0] : ','
}

export class CsvReader {
  private keep = interner()
  private field = ''
  private row: string[] = []
  private quoted = false
  private pendingQuote = false
  private delimiter = ''
  private carry = ''
  private started = false
  private lastCR = false
  columns: string[] | null = null
  rows: string[][] = []

  push(chunk: string): void {
    let text = chunk
    if (!this.delimiter) {
      text = this.carry + chunk
      if (!/[\r\n]/.test(text) && text.length < 65536) {
        this.carry = text
        return
      }
      this.begin(text)
      text = text.replace(/^\uFEFF/, '')
      this.carry = ''
    }
    this.scan(text)
  }

  private begin(text: string) {
    this.delimiter = guessDelimiter(text)
    this.started = true
  }

  private scan(text: string) {
    const d = this.delimiter
    let from = 0
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (this.pendingQuote) {
        // The last character was a quote inside a quoted field: doubled means a literal quote.
        this.pendingQuote = false
        if (c === '"') {
          this.field += '"'
          from = i + 1
          continue
        }
        this.quoted = false
        from = i
      }
      if (this.quoted) {
        if (c === '"') {
          this.field += text.slice(from, i)
          this.pendingQuote = true
          from = i + 1
        }
        continue
      }
      if (c === '\n' && this.lastCR && i === from && !this.field && !this.row.length) {
        this.lastCR = false
        from = i + 1
        continue
      }
      this.lastCR = false
      if (c === '"' && i === from && !this.field) {
        this.quoted = true
        from = i + 1
      } else if (c === d || c === '\n' || c === '\r') {
        this.field += text.slice(from, i)
        from = i + 1
        this.endField()
        if (c !== d) {
          this.endRow()
          this.lastCR = c === '\r'
        }
      }
    }
    if (!this.pendingQuote) this.field += text.slice(from)
  }

  private endField() {
    this.row.push(this.keep(this.field.trim()))
    this.field = ''
  }

  private endRow() {
    const r = this.row
    this.row = []
    if (r.length === 1 && r[0] === '') return
    if (!this.columns) {
      this.columns = r.map((c, i) => c || `column ${i + 1}`)
      return
    }
    if (this.rows.length >= MAX_EVENTS) throw new LogError('tooManyEvents')
    this.rows.push(r)
  }

  end(): Table {
    if (!this.started) {
      this.begin(this.carry)
      this.scan(this.carry.replace(/^\uFEFF/, ''))
    }
    if (this.field || this.row.length) {
      this.endField()
      this.endRow()
    }
    if (!this.columns || !this.rows.length) throw new LogError('empty')
    return { columns: this.columns, rows: this.rows }
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescape = (s: string) =>
  s.includes('&')
    ? s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e: string) => {
        if (e[0] !== '#') return ENTITIES[e] ?? all
        const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
      })
    : s

/** Streams an XES document tag by tag; nothing but the attribute values is kept. */
export class XesReader {
  private keep = interner()
  private rest = ''
  private stack: string[] = []
  private trace: Map<string, string> | null = null
  private event: Map<string, string> | null = null
  private events: Map<string, string>[] = []
  private index = new Map<string, number>()
  private traces = 0
  rows: string[][] = []

  push(chunk: string): void {
    const text = this.rest + chunk
    let at = 0
    for (;;) {
      const open = text.indexOf('<', at)
      if (open < 0) {
        this.rest = ''
        return
      }
      const special = text.startsWith('<!--', open)
        ? '-->'
        : text.startsWith('<![CDATA[', open)
          ? ']]>'
          : null
      const close = special ? text.indexOf(special, open) : tagEnd(text, open)
      if (close < 0) {
        this.rest = text.slice(open)
        return
      }
      if (!special && text.length - open < 9 && text.startsWith('<!', open)) {
        this.rest = text.slice(open)
        return
      }
      at = close + (special ? special.length : 1)
      if (!special) this.tag(text.slice(open + 1, close))
    }
  }

  private tag(raw: string) {
    if (raw[0] === '?' || raw[0] === '!') return
    if (raw[0] === '/') {
      this.close(raw.slice(1).trim())
      return
    }
    const self = raw.endsWith('/')
    const name = /^[^\s/>]+/.exec(raw)?.[0] ?? ''
    const local = name.slice(name.indexOf(':') + 1)
    const depth = this.stack.length
    if (local === 'trace' && depth === 1) {
      this.trace = new Map()
      this.events = []
    } else if (local === 'event' && this.trace && depth === 2) {
      this.event = new Map()
    } else if (this.trace && depth === (this.event ? 3 : 2)) {
      const key = attribute(raw, 'key')
      const value = attribute(raw, 'value')
      if (key !== null && value !== null) {
        const target = this.event ?? this.trace
        target.set(this.keep((this.event ? '' : 'case:') + key), this.keep(value))
      }
    }
    if (self) {
      this.stack.push(local)
      this.close(name)
    } else this.stack.push(local)
  }

  private close(name: string) {
    const local = name.slice(name.indexOf(':') + 1)
    this.stack.pop()
    const depth = this.stack.length
    if (local === 'event' && this.event && depth === 2) {
      this.events.push(this.event)
      this.event = null
    } else if (local === 'trace' && this.trace && depth === 1) {
      this.traces++
      if (!this.trace.has('case:concept:name')) {
        this.trace.set('case:concept:name', `trace ${this.traces}`)
      }
      if (this.rows.length + this.events.length > MAX_EVENTS) throw new LogError('tooManyEvents')
      const shared: string[] = []
      for (const [k, v] of this.trace) shared[this.col(k)] = v
      for (const ev of this.events) {
        const row = shared.slice()
        for (const [k, v] of ev) row[this.col(k)] = v
        this.rows.push(row)
      }
      this.trace = null
    }
  }

  private col(name: string): number {
    let i = this.index.get(name)
    if (i === undefined) {
      i = this.index.size
      this.index.set(name, i)
    }
    return i
  }

  end(): Table {
    if (!this.traces) throw new LogError('noTraces')
    if (!this.rows.length) throw new LogError('empty')
    const columns = [...this.index.keys()]
    for (const r of this.rows) for (let i = 0; i < columns.length; i++) r[i] ??= ''
    return { columns, rows: this.rows }
  }
}

/** End of a tag, skipping ">" inside attribute values. */
function tagEnd(text: string, from: number): number {
  let quote = ''
  for (let i = from + 1; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '>') return i
  }
  return -1
}

function attribute(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag)
  return m ? unescape(m[2] ?? m[3]) : null
}

/** UTF-8, or Windows-1252 when the bytes are not valid UTF-8 (older Excel exports). */
async function detectEncoding(file: Blob): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer())
  if (head[0] === 0xff && head[1] === 0xfe) return 'utf-16le'
  if (head[0] === 0xfe && head[1] === 0xff) return 'utf-16be'
  try {
    // stream:true tolerates a character cut in half at the end of the sample.
    new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true })
    return 'utf-8'
  } catch {
    return 'windows-1252'
  }
}

export async function readFile(file: Blob & { name: string }, onProgress?: (share: number) => void): Promise<Table> {
  if (!file.size) throw new LogError('empty')
  const gz = /\.gz$/i.test(file.name)
  const source: Blob = gz
    ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).blob()
    : file
  const encoding = await detectEncoding(source)
  const head = await source.slice(0, 4096).text()
  if (head.startsWith('PK')) throw new LogError('format', 'zip')
  const isXml = /^\uFEFF?\s*</.test(head)
  if (isXml && !/<(\w+:)?log[\s>]/.test(await source.slice(0, 1 << 16).text())) throw new LogError('format', 'xml')
  const reader = isXml ? new XesReader() : new CsvReader()
  const decoder = new TextDecoder(encoding)
  const size = 1 << 22
  for (let at = 0; at < source.size; at += size) {
    const part = await source.slice(at, at + size).arrayBuffer()
    reader.push(decoder.decode(part, { stream: at + size < source.size }))
    onProgress?.(Math.min(1, (at + size) / source.size))
  }
  return reader.end()
}
