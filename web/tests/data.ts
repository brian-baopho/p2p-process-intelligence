// The committed item pack, read once for all tests.

import { readFileSync } from 'node:fs'
import { addPaths, addSteps, addTimes, addValues, readCore } from '../src/data/items.ts'

export const file = (path: string): ArrayBuffer => {
  const b = readFileSync(new URL(path, import.meta.url))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
const pack = (name: string) => file(`../public/data/${name}.bin`)

export const company = readCore(pack('core'))
addPaths(company.items, pack('paths'))
addTimes(company.items, pack('times'))
addValues(company.items, pack('values'))
addSteps(company.items, pack('steps'))
