// Text whose numbers know where they come from. Every number can be tapped and shows its
// definition, its SQL and the items behind it.

import type { Query } from '../engine/query.ts'
import type { Fix } from '../engine/whatif.ts'

export interface Num {
  text: string
  /** What was counted; without it the number is plain text. */
  query?: Query
  /** Counted again with these changes, so there is no single query for it. */
  fixes?: Fix[]
  /** A page elsewhere, for example the one of the data set. */
  href?: string
}
export type Rich = (string | Num)[]

export const num = (text: string, query?: Query): Num => ({ text, query })
export const recount = (text: string, fixes: Fix[]): Num => ({ text, fixes })
export const link = (text: string, href: string): Num => ({ text, href })

type Part = string | number | Num | Rich
/** Tagged template: r`${num('17.2%', q)} of all items`. */
export function r(strings: TemplateStringsArray, ...values: Part[]): Rich {
  const out: Rich = []
  const add = (x: string | Num) => {
    if (typeof x === 'string' && typeof out[out.length - 1] === 'string') out[out.length - 1] += x
    else if (x !== '') out.push(x)
  }
  strings.forEach((s, i) => {
    add(s)
    if (i >= values.length) return
    const v = values[i]
    if (Array.isArray(v)) v.forEach(add)
    else add(typeof v === 'number' ? String(v) : v)
  })
  return out
}

export const plain = (text: Rich): string => text.map((x) => (typeof x === 'string' ? x : x.text)).join('')

/**
 * The first sentence and the rest; the first one has at least `least` characters, so that a plain
 * "No." does not stand alone. After a single letter or a digit a full stop may belong to an
 * abbreviation or a date, so no sentence ends there.
 */
export function halve(whole: Rich, least = 30): [Rich, Rich] {
  // Neighbouring strings become one, so that no full stop is cut off from its sentence.
  const text = r`${whole}`
  let before = 0
  for (let k = 0; k < text.length; k++) {
    const x = text[k]
    if (typeof x === 'string')
      for (const found of x.matchAll(/(^|[a-zäöüß]{2}|[)%“”"])[.?!] (?=[^a-zäöüß])/g)) {
        const at = found.index + found[0].length - 1
        if (before + at < least || (!found[1] && !k)) continue
        return [
          [...text.slice(0, k), x.slice(0, at)],
          [x.slice(at + 1), ...text.slice(k + 1)],
        ]
      }
    before += (typeof x === 'string' ? x : x.text).length
  }
  return [text, []]
}
