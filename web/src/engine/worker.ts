// Reads and analyses a dropped log away from the page, so the page never freezes.
// The file stays inside this browser tab: nothing here makes a network request.

import { analyse, type Analysis, countActivities, type Options } from './analyse.ts'
import { type Columns, guessColumns, guessRoles, REQUIRED, type Roles } from './map.ts'
import { LogError, readFile, type Table } from './read.ts'

export type Ask = { type: 'read'; file: File } | { type: 'columns'; columns: Columns } | { type: 'analyse'; options: Options }

export interface Preview {
  columns: string[]
  sample: string[][]
  nRows: number
  guess: Columns
}
export type Reply =
  | { type: 'progress'; share: number }
  | { type: 'preview'; preview: Preview }
  | { type: 'activities'; counts: [string, number][]; roles: Roles }
  | { type: 'done'; analysis: Analysis }
  | { type: 'error'; code: LogError['code'] | 'other'; detail: string }

let table: Table | null = null
const send = (m: Reply) => postMessage(m)

function activities(t: Table, columns: Columns) {
  if (REQUIRED.some((f) => columns[f] < 0)) return
  const counts = countActivities(t, columns)
  send({ type: 'activities', counts: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 300), roles: guessRoles(counts) })
}

onmessage = async ({ data }: MessageEvent<Ask>) => {
  try {
    if (data.type === 'read') {
      table = null
      table = await readFile(data.file, (share) => send({ type: 'progress', share }))
      const guess = guessColumns(table)
      send({ type: 'preview', preview: { columns: table.columns, sample: table.rows.slice(0, 50), nRows: table.rows.length, guess } })
      activities(table, guess)
    } else if (table && data.type === 'columns') activities(table, data.columns)
    else if (table && data.type === 'analyse') send({ type: 'done', analysis: analyse(table, data.options) })
  } catch (e) {
    send(e instanceof LogError ? { type: 'error', code: e.code, detail: e.detail } : { type: 'error', code: 'other', detail: (e as Error).message })
  }
}
