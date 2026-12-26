// Reads the binary files written by src/p2p/itempack.py: a JSON header, then columns of whole
// numbers. Each column is split into byte planes and may hold differences and folded signs.

interface Column {
  name: string
  n: number
  width: number
  delta?: 1
  zigzag?: 1
  low?: number
}

export interface Pack<H> {
  head: H & { columns: Column[] }
  /** Decoded values; `into` lets the caller choose a compact array type. */
  read<T extends Numbers>(name: string, into: new (n: number) => T): T
  low(name: string): number
}

type Numbers = Uint8Array | Uint16Array | Uint32Array | Int32Array | Float64Array

const MAGIC = 0x4b503250 // "P2PK", little endian

export function openPack<H>(buffer: ArrayBuffer): Pack<H> {
  const view = new DataView(buffer)
  if (view.getUint32(0, true) !== MAGIC) throw new Error('Not an item pack')
  const size = view.getUint32(4, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, size))) as Pack<H>['head']
  const at = new Map<string, number>()
  let offset = 8 + size
  for (const c of head.columns) {
    at.set(c.name, offset)
    offset += c.n * c.width
  }
  const find = (name: string) => {
    const c = head.columns.find((x) => x.name === name)
    if (!c) throw new Error(`No column ${name}`)
    return c
  }
  return {
    head,
    low: (name) => find(name).low ?? 0,
    read(name, into) {
      const { n, width, delta, zigzag } = find(name)
      const start = at.get(name)!
      const out = new into(n)
      const planes = Array.from({ length: width }, (_, b) => new Uint8Array(buffer, start + b * n, n))
      let sum = 0
      for (let i = 0; i < n; i++) {
        let v = planes[0][i]
        // Four bytes may use the highest bit, so add instead of shifting into the sign.
        for (let b = 1, unit = 256; b < width; b++, unit *= 256) v += planes[b][i] * unit
        if (zigzag) v = v % 2 ? -(v + 1) / 2 : v / 2
        if (delta) v = sum += v
        out[i] = v
      }
      return out
    },
  }
}
