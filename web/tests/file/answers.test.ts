// Whatever a file holds or lacks, every question gets an honest answer: nothing crashes, nothing
// is counted out of missing columns, and nothing is said that is only true for the public data.

import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { context, tell } from '../../src/answer/answer.ts'
import type { Answer } from '../../src/answer/types.ts'
import { NEVER, type Items } from '../../src/data/items.ts'
import { sketchOf } from '../../src/stage/pictures.ts'
import { languageOf } from '../../src/question/language.ts'
import { normal } from '../../src/question/normal.ts'
import { understand, type Before } from '../../src/question/understand.ts'
import { SCENES } from '../../src/story/opening.ts'
import { scene } from '../../src/story/scenes.ts'
import { plain } from '../../src/text/rich.ts'
import { file as load } from '../data.ts'
import { csv, openAll, rowsOf, type Cell } from './make.ts'

const questions = readFileSync(new URL('../questions.txt', import.meta.url), 'utf8').split('\n').filter(Boolean)
const sample = (name: string) => new File([load(`../public/samples/${name}`)], name)
const textOf = (a: Answer) =>
  [a.headline, ...a.body, a.guess ?? [], a.note ?? [], ...(a.letter ?? []), ...(a.table?.rows.flat() ?? []), ...Object.values(a.picture?.labels ?? {}).flatMap((l) => [l.text, l.small ?? []])].map(plain).filter(Boolean)

/** What must never be read: broken numbers, empty names, and facts about the public log. */
const WRONG = /NaN|undefined|null|Infinity|\[object|\bof 0\b|\bvon 0\b|(?:\(\)|, ,| ,|\( )|BPI|Farben|paint company|251[.,]646/

function problems(items: Items): string[] {
  const sketch = sketchOf(items)
  const ctx = { en: context(items, sketch, undefined, 'en'), de: context(items, sketch, undefined, 'de') }
  const out: string[] = []
  const check = (what: string, make: () => Answer[]) => {
    try {
      for (const a of make()) for (const t of textOf(a)) if (WRONG.test(t)) out.push(`${what} | ${t}`)
    } catch (e) {
      out.push(`${what} | ${(e as Error).stack?.split('\n').slice(0, 3).join(' ')}`)
    }
  }
  for (const c of Object.values(ctx)) for (const id of SCENES) check(id, () => { const s = scene(id, c); return s ? [s] : [] })
  let before: Before | undefined
  for (const line of questions) {
    const question = line.replace('>', '')
    // The public vendors and dates in the questions are not in these files, and that is fine.
    check(question, () => {
      const u = understand(question, items, line.startsWith('>') ? before : undefined)
      const t = tell(ctx[languageOf(normal(question)) ?? 'en'], question, u.plan)
      before = { plan: u.plan, winner: t.winner }
      return t.parts
    })
  }
  return out
}

/** The list sample with other years and without some of its columns. */
async function without(...columns: RegExp[]) {
  const [head, ...rows] = await rowsOf(sample('bestellungen.xlsx'))
  const keep = head.map((x, k) => [x, k] as const).filter(([x]) => !columns.some((c) => c.test(x)))
  const later = (x: string) => x.replace(/\b201([89])\b/g, (_, y: string) => `202${Number(y) - 5}`)
  return csv('liste.csv', [keep.map(([x]) => x), ...rows.map((r) => keep.map(([, k]) => later(r[k])))] as Cell[][], ';')
}

describe('every question, whatever the file holds', () => {
  test.each(['event-log.csv', 'bestellungen.xlsx', 'sap-ekbe.xlsx'])('%s', async (name) => {
    expect(problems((await openAll([sample(name)])).items)).toEqual([])
  })

  test('no vendor, no spend area, no payment, other years', async () => {
    const { items } = await openAll([await without(/Lieferant/, /Warengruppe/, /bezahlt|Zahlung|Ausgleich/i)])
    expect(items.times!.paid.every((x) => x === NEVER)).toBe(true)
    expect(problems(items).filter((x) => !/2018/.test(x.split('|')[0]))).toEqual([])
  })

  test('orders of a single month, without order numbers that repeat', async () => {
    const rows = Array.from({ length: 60 }, (_, i): Cell[] => [4500000100 + i, `V${i % 3}`, `2024-03-${String(1 + (i % 28)).padStart(2, '0')}`, `2024-04-${String(1 + (i % 28)).padStart(2, '0')}`])
    const { items } = await openAll([csv('a.csv', [['PO Number', 'Vendor', 'Order date', 'Goods receipt date'], ...rows])])
    expect(problems(items)).toEqual([])
  })
})
