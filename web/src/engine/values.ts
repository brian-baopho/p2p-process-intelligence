// Dates and amounts as people really export them: ISO, German, US, Excel serials, epoch.

export type DateOrder = 'dmy' | 'mdy'

const ISO = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):?(\d\d)(?::?(\d\d)(?:[.,](\d+))?)?\s*(Z|[+-]\d\d(?::?\d\d)?)?)?$/i
const PARTS = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[,T ]+(\d{1,2}):(\d\d)(?::(\d\d)(?:[.,]\d+)?)?\s*(am|pm)?)?$/i
/** SAP: 20180131, with the time attached or after a blank. */
const COMPACT = /^((?:19|20)\d\d)(\d\d)(\d\d)(?:[T ]?(\d\d)(\d\d)(\d\d))?$/
const SLASH_ISO = /^(\d{4})\/(\d{1,2})\/(\d{1,2})(.*)$/

const valid = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate()

/** Milliseconds since 1970 in UTC, or NaN. A time without an offset is read as UTC. */
export function parseDate(raw: string, order: DateOrder = 'dmy'): number {
  const s = raw.trim()
  if (!s) return NaN
  let m = ISO.exec(s) ?? COMPACT.exec(s)
  if (!m) {
    const slash = SLASH_ISO.exec(s)
    if (slash) m = ISO.exec(`${slash[1]}-${slash[2].padStart(2, '0')}-${slash[3].padStart(2, '0')}${slash[4]}`)
  }
  if (m) {
    const [, y, mo, d, h = '0', mi = '0', se = '0', frac = '', zone] = m
    if (!valid(+y, +mo, +d) || +h > 24 || +mi > 59 || +se > 60) return NaN
    let t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se, frac ? Math.floor(+`0.${frac}` * 1000) : 0)
    if (zone && zone.toUpperCase() !== 'Z') {
      const sign = zone[0] === '-' ? -1 : 1
      t -= sign * (+zone.slice(1, 3) * 60 + (zone.length > 3 ? +zone.slice(-2) : 0)) * 60_000
    }
    return t
  }
  const p = PARTS.exec(s)
  if (p) {
    // A dot always means day first; only the slash is ambiguous.
    const dayFirst = s[p[1].length] === '.' || order === 'dmy'
    const d = +(dayFirst ? p[1] : p[2])
    const mo = +(dayFirst ? p[2] : p[1])
    const y = +p[3] < 100 ? 2000 + +p[3] : +p[3]
    let h = +(p[4] ?? 0)
    if (p[7]) h = (h % 12) + (p[7].toLowerCase() === 'pm' ? 12 : 0)
    if (!valid(y, mo, d) || h > 24) return NaN
    return Date.UTC(y, mo - 1, d, h, +(p[5] ?? 0), +(p[6] ?? 0))
  }
  if (/^\d+([.,]\d+)?$/.test(s)) {
    const n = +s.replace(',', '.')
    if (n > 20_000 && n < 80_000) return Math.round((n - 25_569) * 86_400) * 1000 // Excel serial day
    if (n > 5e8 && n < 5e9) return n * 1000
    if (n > 5e11 && n < 5e12) return n
  }
  return NaN
}

/** Day first or month first, decided by a value that only fits one of them. */
export function guessDateOrder(values: Iterable<string>): { order: DateOrder; ambiguous: boolean } {
  let slashes = 0
  for (const v of values) {
    const p = /^(\d{1,2})[/-](\d{1,2})[/-]\d{2,4}/.exec(v.trim())
    if (!p) continue
    slashes++
    if (+p[1] > 12) return { order: 'dmy', ambiguous: false }
    if (+p[2] > 12) return { order: 'mdy', ambiguous: false }
  }
  return { order: 'dmy', ambiguous: slashes > 0 }
}

/** 1.234,56 and 1,234.56 both give 1234.56. */
export function parseAmount(raw: string): number {
  const s = raw.replace(/[^\d.,-]/g, '')
  if (!/\d/.test(s)) return NaN
  const last = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'))
  if (last < 0) return Number(s)
  const mark = s[last]
  const other = mark === ',' ? '.' : ','
  const repeated = s.indexOf(mark) !== last
  // One comma followed by exactly three digits groups thousands ("1,234"); a dot is a decimal.
  const groups = repeated || (mark === ',' && !s.includes(other) && s.length - last === 4)
  const plain = s.replaceAll(other, '')
  return Number(groups ? plain.replaceAll(mark, '') : plain.replace(mark, '.'))
}
