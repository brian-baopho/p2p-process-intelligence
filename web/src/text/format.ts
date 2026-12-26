// Numbers and dates the way each language writes them.

export type Lang = 'en' | 'de'

const cache = new Map<string, Intl.NumberFormat>()
const nf = (lang: Lang, o: Intl.NumberFormatOptions) => {
  const key = lang + JSON.stringify(o)
  let f = cache.get(key)
  if (!f) cache.set(key, (f = new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-GB', o)))
  return f
}

export interface Format {
  lang: Lang
  /** 251,646 or 251.646 */
  int(n: number): string
  /** 17.2% or 17,2 %; more digits when the value is below one percent. */
  pct(share: number, digits?: number): string
  /** A number with one decimal. */
  dec(n: number, digits?: number): string
  /** 77 days or 77 Tage */
  days(n: number): string
  /** March 2018 or März 2018 */
  month(ym: string): string
  monthShort(ym: string): string
  /** 3 March 2018 or 3. März 2018 */
  date(t: number): string
  /** 3 Mar 2018 or 3. März 2018 */
  dateShort(t: number): string
  /** a, b and c */
  list(parts: string[]): string
  /** Small numbers as words: three, drei. */
  word(n: number): string
}

const WORDS: Record<Lang, string[]> = {
  en: ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'],
  de: ['kein', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'],
}

function make(lang: Lang): Format {
  const locale = lang === 'de' ? 'de-DE' : 'en-GB'
  const at = (ym: string) => Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 15)
  const long = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const short = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
  const full = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  const brief = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const list = new Intl.ListFormat(locale, { type: 'conjunction' })
  const int = (n: number) => nf(lang, { maximumFractionDigits: 0 }).format(Math.round(n))
  return {
    lang,
    int,
    pct: (x, digits) =>
      nf(lang, { style: 'percent', minimumFractionDigits: digits ?? (x < 0.01 && x > 0 ? 2 : 1), maximumFractionDigits: digits ?? (x < 0.01 ? 2 : 1) }).format(x),
    dec: (n, digits = 1) => nf(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n),
    days: (n) => {
      const r = Math.round(n)
      return lang === 'de' ? `${int(r)} ${r === 1 ? 'Tag' : 'Tage'}` : `${int(r)} ${r === 1 ? 'day' : 'days'}`
    },
    month: (ym) => long.format(at(ym)),
    monthShort: (ym) => short.format(at(ym)).replace('.', ''),
    date: (t) => full.format(t),
    dateShort: (t) => brief.format(t),
    list: (parts) => list.format(parts),
    word: (n) => WORDS[lang][n] ?? int(n),
  }
}

export const format: Record<Lang, Format> = { en: make('en'), de: make('de') }

/** "1 in 5" when that is a fair description, so that people without percent in their head get it. */
export function oneIn(share: number): number | null {
  if (share <= 0) return null
  const k = Math.round(1 / share)
  return k >= 2 && k <= 20 && Math.abs(1 / k - share) / share < 0.08 ? k : null
}
