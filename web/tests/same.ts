import { expect } from 'vitest'

/** Deep equality that allows for the last bits of floating point. */
export function same(a: unknown, b: unknown, path = '$'): void {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))) expect(`${path}: ${a}`).toBe(`${path}: ${b}`)
  } else if (Array.isArray(a) && Array.isArray(b)) {
    expect(a.length, `${path}.length`).toBe(b.length)
    a.forEach((x, i) => same(x, b[i], `${path}[${i}]`))
  } else if (a && b && typeof a === 'object' && typeof b === 'object') {
    expect(Object.keys(a).sort(), path).toEqual(Object.keys(b).sort())
    for (const k of Object.keys(a)) same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`)
  } else {
    expect(a, path).toEqual(b)
  }
}
