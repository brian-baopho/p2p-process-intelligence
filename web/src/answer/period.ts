// When the orders were placed and when the data ends. Always read from the data itself, so that
// the sentences are right for the public log of 2018 and for a visitor's file alike.

import { NEVER, type Items } from '../data/items.ts'
import { groups } from '../engine/measure.ts'
import { monthIndex, monthName } from '../engine/select.ts'
import { remember, times } from '../engine/spans.ts'
import { whenPhrase } from './phrases.ts'
import type { Ctx } from './types.ts'

export interface Period {
  /** "2018", "March to June 2024"; empty when the data has no order dates. */
  name: string
  /** "in 2018", "from March to June 2024", "in this data". */
  when: string
  /** What follows "our orders": " from 2018". */
  of: string
  /** The month of the last date, "January 2019". */
  end: string
}

const covered = (items: Items) =>
  remember(items, 'covered', () => {
    const { names, of } = groups(items, 'month')
    const count = new Uint32Array(names.length)
    let all = 0
    for (let i = 0; i < items.n; i++) {
      if (!(of[i] in names)) continue
      count[of[i]]++
      all++
    }
    // A few stray orders at either end do not change what the data is about.
    const at = (part: number) => {
      let sum = 0
      let k = 0
      while (k < count.length - 1 && (sum += count[k]) <= part * all) k++
      return names[k]
    }
    let last = NEVER
    for (const day of Object.values(times(items)) as Int32Array[]) for (let i = 0; i < day.length; i++) if (day[i] > last) last = day[i]
    return { months: all ? ([at(0.01), at(0.99)] as [string, string]) : null, end: monthName(monthIndex(items, last)) }
  })

export function period(c: Ctx): Period {
  const { months, end } = covered(c.items)
  const de = c.lang === 'de'
  const last = c.f.month(end)
  if (!months) return { name: '', when: de ? 'in diesen Daten' : 'in this data', of: '', end: last }
  const when = whenPhrase(months, c.lang)
  const name = when.replace(/^(?:im Jahr|in|im|from|von) /, '')
  const of = de ? (when.startsWith('von') ? when : when.startsWith('im Jahr') ? `aus ${name}` : `aus dem ${name}`) : `from ${name}`
  return { name, when, of: ` ${of}`, end: last }
}
