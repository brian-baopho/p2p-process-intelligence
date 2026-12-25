// Text whose numbers know where they come from. Every number can be tapped and shows its
// definition, its SQL and the items behind it.

import type { Query } from '../engine/query.ts'

export interface Num {
  text: string
  /** What was counted; without it the number is plain text. */
  query?: Query
}
export type Rich = (string | Num)[]

export const num = (text: string, query?: Query): Num => ({ text, query })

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
