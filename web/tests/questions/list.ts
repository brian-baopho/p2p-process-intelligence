// The tested questions, one after the other, with what a follow-up refers to.

import { tell } from '../../src/answer/answer.ts'
import type { Ctx } from '../../src/answer/types.ts'
import type { Items } from '../../src/data/items.ts'
import { TESTED } from '../../src/question/tested.ts'
import { understand, type Before, type Understood } from '../../src/question/understand.ts'

export interface Line {
  question: string
  follows: boolean
  /** Is the next question about the answer to this one? */
  leads: boolean
}
const all = TESTED.trim().split('\n')
export const LINES: Line[] = all.map((line, k) => ({ question: line.replace(/^>\s*/, ''), follows: line.startsWith('>'), leads: !!all[k + 1]?.startsWith('>') }))

/** Reads every question the way the app would, in the order of the list. */
export function* readAll(items: Items, c: Ctx, aliases = true): Generator<Line & { u: Understood; before?: Before }> {
  let before: Before | undefined
  for (const line of LINES) {
    const u = understand(line.question, items, line.follows ? before : undefined, aliases)
    yield { ...line, u, before: line.follows ? before : undefined }
    // Only a question that is followed up needs its answer here.
    before = { plan: u.plan, winner: line.leads ? tell(c, line.question, u.plan).winner : undefined }
  }
}
