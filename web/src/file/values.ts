// Reads dates, amounts, yes/no and user names as people really export them: ISO, German, US, SAP and
// Excel numbers. A column is read as a whole, because one value alone is often ambiguous.

import type { Column } from './table.ts'

export type DateOrder = 'dmy' | 'mdy'

export const DAY_MS = 86_400_000

const ISO = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ]+(\d\d):?(\d\d)(?::?(\d\d)(?:[.,](\d+))?)?\s*(Z|[+-]\d\d(?::?\d\d)?)?)?$/i
/** SAP writes 20180131, with the time attached or after a blank. */
const COMPACT = /^((?:19|20)\d\d)(\d\d)(\d\d)(?:[T ]?(\d\d)(\d\d)(\d\d)(?:[.,](\d+))?)?$/
const PARTS = /^(\d{1,2})([./-])\s?(\d{1,2})\2\s?(\d{2,4})(?:[,T ]+(.+))?$/
const NAMED = /^(?:(\d{1,2})(?:st|nd|rd|th)?[. -]*([a-zä]{3,9})|([a-zä]{3,9})[. -]*(\d{1,2})(?:st|nd|rd|th)?)[., -]*(\d{4}|\d\d)(?:[,T ]+(.+))?$/i
const WEEKDAY = /^(mo|di|mi|do|fr|sa|so|mon|tue|wed|thu|fri|sat|sun)[a-z]{0,8}[.,]*\s+/i
const CLOCK = /^(\d{1,2})[:.](\d\d)(?:[:.](\d\d)(?:[.,]\d+)?)?\s*([ap]m)?$/i
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const GERMAN: Record<string, string> = { mär: 'mar', mrz: 'mar', mae: 'mar', mai: 'may', okt: 'oct', dez: 'dec' }

/** Returns NaN also for what programs write when there is no date: 1900-01-01, 31.12.9999, 1970-01-01. */
function utc(y: number, m: number, d: number, h = 0, mi = 0, s = 0, ms = 0): number {
  if (y < 1901 || y > 2900 || m < 1 || m > 12 || d < 1 || h > 24 || mi > 59 || s > 60) return NaN
  if (d > 28 && d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return NaN
  return Date.UTC(y, m - 1, d, h, mi, s, ms) || NaN
}

const century = (y: string) => (y.length > 2 ? +y : +y < 70 ? 2000 + +y : 1900 + +y)

function withClock(day: number, clock: string | undefined): number {
  if (!clock) return day
  const c = CLOCK.exec(clock.replace(/\s*(utc|gmt|cet|cest|mez|mesz|uhr)$/i, ''))
  if (!c) return NaN
  const h = c[4] ? (+c[1] % 12) + (/p/i.test(c[4]) ? 12 : 0) : +c[1]
  return h > 24 || +c[2] > 59 ? NaN : day + ((h * 60 + +c[2]) * 60 + +(c[3] ?? 0)) * 1000
}

/** Returns milliseconds since 1970 in UTC, or NaN. A time without an offset is read as it stands. */
export function parseDate(raw: string, order: DateOrder = 'dmy'): number {
  const s = raw.trim().replace(WEEKDAY, '')
  const m = ISO.exec(s) ?? COMPACT.exec(s)
  if (m) {
    const [, y, mo, d, h = '0', mi = '0', se = '0', frac = '', zone] = m
    const t = utc(+y, +mo, +d, +h, +mi, +se, frac ? Math.floor(+`0.${frac}` * 1000) : 0)
    // Midnight means "this day", so the offset must not move it to the evening before.
    if (!zone || zone.length < 3 || !(+h || +mi || +se)) return t
    return t - (zone[0] === '-' ? -1 : 1) * (+zone.slice(1, 3) * 60 + (zone.length > 3 ? +zone.slice(-2) : 0)) * 60_000
  }
  const p = PARTS.exec(s)
  if (p) {
    // A dot always means day first; slash and hyphen are used both ways.
    const [d, mo] = p[2] === '.' || order === 'dmy' ? [p[1], p[3]] : [p[3], p[1]]
    return withClock(utc(century(p[4]), +mo, +d), p[5])
  }
  if (!/[a-zä]{3}/i.test(s) || !/\d/.test(s)) return NaN
  const n = NAMED.exec(s)
  if (!n) return NaN
  const name = (n[2] ?? n[3]).toLowerCase().slice(0, 3)
  return withClock(utc(century(n[5]), MONTHS.indexOf(GERMAN[name] ?? name) + 1, +(n[1] ?? n[4])), n[6])
}

/** Only 1990 to 2060 is likely: SAP's order numbers start at 4500000000, which would be the year 2112. */
const LIKELY: [number, number] = [Date.UTC(1990, 0), Date.UTC(2060, 0)]

/** Reads Excel day numbers and Unix times. It is only used when the column is known to hold dates. */
export function parseSerial(raw: string): number {
  if (!/^\d{5,13}([.,]\d+)?$/.test(raw)) return NaN
  const n = +raw.replace(',', '.')
  const t = n < 1e5 ? Math.round((n - 25_569) * 86_400) * 1000 : n < 1e10 ? n * 1000 : n
  return t > LIKELY[0] && t < LIKELY[1] ? t : NaN
}

/** Reads one date per different text of the column. */
export function datesOf(column: Column, order: DateOrder): Float64Array {
  const t = column.numbers((s) => parseDate(s, order))
  return t.some((x) => x === x) ? t : column.numbers(parseSerial)
}

/**
 * Is 03/04 the third of April? Values that fit only one way decide it, e.g. 25/04.
 * The answer is 'either' if every value fits both ways, and null if the column has no such dates.
 */
export function dayOrder(texts: Iterable<string>): DateOrder | 'either' | null {
  let dmy = 0
  let mdy = 0
  let either = 0
  for (const s of texts) {
    const p = /^(\d{1,2})[/-](\d{1,2})[/-]\d{2,4}(?!\d)/.exec(s)
    if (!p || p[1] === p[2]) continue
    if (+p[1] > 12) dmy++
    else if (+p[2] > 12) mdy++
    else either++
  }
  return dmy + mdy ? (dmy >= mdy ? 'dmy' : 'mdy') : either ? 'either' : null
}

/** Reads one amount per different text. 1.234,56 and 1,234.56 both give 1234.56. */
export function amountsOf(column: Column): Float64Array {
  // Which mark comes before the cents? A value with both marks, with a repeated one, or with
  // other than three digits after its only mark tells for the whole column.
  let comma = 0
  let dot = 0
  let groups = ''
  for (let k = 1; k < column.size && comma + dot < 1000; k++) {
    const s = column.text(k)
    const at = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'))
    if (at < 0) continue
    const mark = s[at]
    const other = mark === ',' ? '.' : ','
    const repeated = s.indexOf(mark) !== at
    if (!repeated && !s.includes(other) && /^\d{3}\D*$/.test(s.slice(at + 1))) groups = mark
    else if ((repeated ? other : mark) === ',') comma++
    else dot++
  }
  // If there are only groups of three, "1.234" and "1,234" are both one thousand and something.
  const cents = comma + dot ? (comma > dot ? ',' : '.') : groups === '.' ? ',' : '.'
  return column.numbers((raw) => {
    const s = raw.replace(/[^\d.,()-]/g, '')
    if (!/\d/.test(s)) return NaN
    const n = +s.replaceAll(cents === ',' ? '.' : ',', '').replace(cents, '.').replace(/[()-]/g, '')
    return /^[(-]|-$/.test(s) ? -n : n
  })
}

const NO = /^(0+([.,]0+)?|n|no|nein|f|false|falsch|none|kein[er]?|null|nan|n\/?a|-+)$/i

/** Empty, "no", "nein", 0 ... mean no; any other text means yes. */
export const saysYes = (s: string) => s !== '' && !NO.test(s)
/** A column of ticks has X and blank, yes and no, or true and false. */
export const isTick = (s: string) => /^(x|y|yes|j|ja|t|true|w|wahr|1)$/i.test(s) || NO.test(s)

/** Jobs and interfaces are not people, so they can never hold two duties (ADR 0005). */
const MACHINE =
  /^sap(sys|_\w+)?$|(^|[^a-z])(batch(user|job|\d*)|wf|workflow|system|ddic|rfc(user)?|edi|idoc|job|robot|bot|rpa|auto(matic|matisch)?|interface|schnittstelle|cron|service ?(user|account))([^a-z]|$)/i
export const userKind = (s: string): 'person' | 'batch' | 'none' =>
  !s || /^(none|null|nan|n\/?a|-+|unknown|unbekannt|\?+)$/i.test(s) ? 'none' : MACHINE.test(s) ? 'batch' : 'person'
