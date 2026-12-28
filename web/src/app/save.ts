// Saves what is on the page as a file. It is written on the device and goes nowhere else.

import type { Table } from '../answer/types.ts'
import type { Lang } from '../text/format.ts'
import { named } from '../text/names.ts'
import { plain } from '../text/rich.ts'

/** Excel in German expects semicolons, and the mark at the beginning tells it that the text is UTF-8. */
export function csvOf(t: Table, lang: Lang): string {
  const by = lang === 'de' ? ';' : ','
  const cell = (x: string) => (new RegExp(`["\\n${by}]`).test(x) ? `"${x.replaceAll('"', '""')}"` : x)
  // Numbers without the marks between thousands, or Excel would read them as text or as decimals.
  // Text that begins like a formula gets an apostrophe, because names can come from a visitor's file.
  const value = (x: string) => (/^[+-]?\d{1,3}([.,]\d{3})+$/.test(x) ? x.replace(/[.,]/g, '') : /^[=@]|^[+-](?!\d)/.test(x) ? `'${x}` : x)
  const rows = [t.head.map((x) => named(x, lang)), ...t.rows.map((row) => row.map((x) => value(named(plain(x), lang))))]
  return `\uFEFF${rows.map((row) => row.map(cell).join(by)).join('\r\n')}\r\n`
}

export function save(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const saveTable = (t: Table, lang: Lang) => save(`${t.file ?? 'p2p-table'}.csv`, csvOf(t, lang), 'text/csv;charset=utf-8')
