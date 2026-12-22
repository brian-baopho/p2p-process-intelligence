export type Lang = 'en' | 'de'

export interface Fmt {
  lang: Lang
  n: (x: number | null | undefined) => string
  /** A share as a percentage. Small shares get a second digit so 0.36% is not shown as 0.4%. */
  pct: (x: number | null | undefined, digits?: number) => string
  /** One decimal. */
  dec: (x: number | null | undefined, digits?: number) => string
  days: (x: number | null | undefined) => string
  month: (m: string, style?: 'short' | 'long') => string
  range: (m: [string, string]) => string
  list: (items: string[]) => string
}

export const NONE = '–'

export function makeFmt(lang: Lang): Fmt {
  const locale = lang === 'de' ? 'de-DE' : 'en-GB'
  const int = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  const fixed = new Map<string, Intl.NumberFormat>()
  const digitsOf = (style: 'percent' | 'decimal', digits: number) => {
    const key = style + digits
    let f = fixed.get(key)
    if (!f) {
      f = new Intl.NumberFormat(locale, { style, minimumFractionDigits: digits, maximumFractionDigits: digits })
      fixed.set(key, f)
    }
    return f
  }
  const list = new Intl.ListFormat(locale, { type: 'conjunction' })
  const month = (m: string, style: 'short' | 'long' = 'short') => {
    const [y, mo] = m.split('-').map(Number)
    return new Intl.DateTimeFormat(locale, { month: style, year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, mo - 1, 1))
  }
  return {
    lang,
    n: (x) => (x == null ? NONE : int.format(x)),
    pct: (x, digits) => {
      if (x == null) return NONE
      const d = digits ?? (x !== 0 && Math.abs(x) < 0.01 ? 2 : 1)
      return digitsOf('percent', d).format(x)
    },
    dec: (x, digits = 1) => (x == null ? NONE : digitsOf('decimal', digits).format(x)),
    days: (x) => {
      if (x == null) return NONE
      const v = x < 10 ? digitsOf('decimal', 1).format(x) : int.format(x)
      return lang === 'de' ? `${v} ${v === '1' ? 'Tag' : 'Tage'}` : `${v} ${v === '1' ? 'day' : 'days'}`
    },
    month,
    range: ([a, b]) => (a === b ? month(a, 'long') : `${month(a)} – ${month(b)}`),
    list: (items) => list.format(items),
  }
}
