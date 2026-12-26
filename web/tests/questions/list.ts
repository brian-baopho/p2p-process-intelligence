// The tested questions, one after the other, with what a follow-up refers to.

import { readFileSync } from 'node:fs'
import { tell } from '../../src/answer/answer.ts'
import type { Ctx } from '../../src/answer/types.ts'
import type { Items } from '../../src/data/items.ts'
import { TESTED } from '../../src/question/tested.ts'
import { leanOn, understand, type Before, type Understood } from '../../src/question/understand.ts'

export interface Line {
  question: string
  follows: boolean
  /** Is the next question about the answer to this one? */
  leads: boolean
}
// The short questions everybody asks first are matched as a whole (everyday.ts), so the app itself needs no list of them.
const everyday = readFileSync(new URL('./everyday.txt', import.meta.url), 'utf8')
const all = `${TESTED.trim()}\n${everyday.trim()}`.split('\n')
export const LINES: Line[] = all.map((line, k) => ({ question: line.replace(/^>\s*/, ''), follows: line.startsWith('>'), leads: !!all[k + 1]?.startsWith('>') }))

/** Reads every question the way the app would, in the order of the list. */
export function* readAll(items: Items, c: Ctx, aliases = true): Generator<Line & { u: Understood; before?: Before }> {
  let before: Before | undefined
  for (const line of LINES) {
    const u = understand(line.question, items, line.follows ? before : undefined, aliases)
    yield { ...line, u, before: line.follows ? before : undefined }
    // Only a question that is followed up needs its answer here.
    before = leanOn(u.plan, line.leads ? tell(c, line.question, u.plan).winner : undefined, line.follows ? before : undefined)
  }
}
