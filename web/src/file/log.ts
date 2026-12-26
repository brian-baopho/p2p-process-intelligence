// Reads event logs: one row per event, with the step in any wording.

import { FileError } from './contract.ts'
import type { Part } from './detect.ts'
import type { Draft } from './draft.ts'
import { amountOf, columnOf, describe, itemOf, timeOf, whoOf } from './rows.ts'
import { NAMES, understand } from './steps.ts'
import type { DateOrder } from './values.ts'

/** Returns how many rows were left out because item, step or time cannot be read. */
export function readLog(d: Draft, part: Part, order: DateOrder): number {
  const { rows, name } = part.table
  const activity = columnOf(part, 'activity')
  const time = timeOf(part, 'time', order, true)
  if (!activity || !time) throw new FileError('noDates', name)

  // Common steps come first: if there are more than 255, the rare ones share a number.
  const count = new Uint32Array(activity.size)
  for (const code of activity.codes) count[code]++
  const step = new Uint8Array(activity.size)
  const orders = new Uint8Array(activity.size)
  for (const k of Array.from(count.keys()).sort((a, b) => count[b] - count[a])) {
    if (!k || !count[k]) continue
    const s = understand(activity.text(k))
    // The app finds lifted payment blocks by this name.
    step[k] = d.stepId(s.role === 'unblock' ? { ...s, name: NAMES.unblock } : s)
    if (s.role === 'order') orders[k] = 1
    if (s.changes) d.showsChanges = true
  }

  const item = itemOf(d, part)
  const who = whoOf(d, part, 'user')
  const note = describe(d, part)
  const amount = amountOf(d, part)
  /** The value of these items was read on the event that created them. */
  const sure: boolean[] = []
  let bad = 0
  for (let row = 0; row < rows; row++) {
    const a = activity.codes[row]
    const t = time(row)
    const i = a && t === t ? item(row) : -1
    if (i < 0) {
      bad++
      continue
    }
    d.add(i, step[a], t, who(row))
    note(row, i)
    if (!amount) continue
    const v = amount(row)
    if (v !== v) continue
    if (orders[a] ? !sure[i] || v > d.value[i] : d.value[i] === undefined) d.value[i] = v
    if (orders[a]) sure[i] = true
  }
  return bad
}
