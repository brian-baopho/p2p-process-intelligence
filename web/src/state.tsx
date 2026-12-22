import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { MetricId } from './ask/parse.ts'
import type { Page } from './ask/answer.ts'
import { unpack } from './core/kpi.ts'
import { type Bundle, type Dataset, type Filters, type Issue, NO_FILTERS } from './core/types.ts'
import raw from './data/p2p.json'
import type { Analysis, Coverage, Quality } from './engine/analyse.ts'
import { de } from './i18n/de.ts'
import { type Dict, en } from './i18n/en.ts'
import { type Fmt, type Lang, makeFmt } from './i18n/format.ts'

export const PAGES: Page[] = ['briefing', 'process', 'controls', 'vendors', 'plan', 'log']
export type Theme = 'light' | 'dark'

const BPI = unpack(raw as unknown as Bundle)

/** The step names and types of the built-in log, the starting point for reading another one. */
export const KNOWN_STEPS = BPI.catalog

export interface OwnLog {
  id: number
  d: Dataset
  quality: Quality
  coverage: Coverage
}

interface Location {
  page: Page
  filters: Filters
  issue: Issue
  vendor: string | null
}

interface App extends Location {
  d: Dataset
  own: OwnLog | null
  lang: Lang
  theme: Theme
  t: Dict
  f: Fmt
  askOpen: boolean
  explain: MetricId | null
  story: number | null
  go: (to: Partial<Location>) => void
  setFilters: (f: Filters) => void
  setLang: (l: Lang) => void
  setTheme: (t: Theme) => void
  setAskOpen: (open: boolean) => void
  setExplain: (m: MetricId | null) => void
  setStory: (step: number | null) => void
  loadOwn: (a: Analysis | null) => void
}

const Ctx = createContext<App | null>(null)
export const useApp = () => useContext(Ctx)!

// Storage can be missing (private mode, embedded page); the app then simply starts fresh.
const recall = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const remember = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* nothing to do */
  }
}

const ISSUES: Issue[] = ['not_clean', 'rework', 'invoice_before_po', 'sod', 'paid_before_gr']
const START: Location = { page: 'briefing', filters: NO_FILTERS, issue: 'rework', vendor: null }

/** #controls?area=Packaging&from=2018-01&to=2018-08 */
export function readHash(hash: string, d: Dataset): Location {
  const [name, query = ''] = hash.replace(/^#/, '').split('?')
  const p = new URLSearchParams(query)
  const known = (key: string, all: string[]) => p.getAll(key).filter((v) => all.includes(v))
  const [from] = known('from', d.dims.month)
  const [to] = known('to', d.dims.month)
  const issue = p.get('issue') as Issue
  return {
    page: PAGES.includes(name as Page) ? (name as Page) : 'briefing',
    filters: {
      flows: known('flow', d.dims.flow),
      areas: known('area', d.dims.spend_area),
      months: from && to && from <= to ? [from, to] : null,
    },
    issue: ISSUES.includes(issue) ? issue : START.issue,
    vendor: known('vendor', d.risk.map((v) => v.vendor_id))[0] ?? null,
  }
}

export function writeHash(l: Location): string {
  const p = new URLSearchParams()
  for (const v of l.filters.flows) p.append('flow', v)
  for (const v of l.filters.areas) p.append('area', v)
  if (l.filters.months) {
    p.set('from', l.filters.months[0])
    p.set('to', l.filters.months[1])
  }
  if (l.page === 'controls' && l.issue !== START.issue) p.set('issue', l.issue)
  if (l.page === 'vendors' && l.vendor) p.set('vendor', l.vendor)
  const q = p.toString()
  return `#${l.page}${q ? `?${q}` : ''}`
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [own, setOwn] = useState<OwnLog | null>(null)
  const d = own?.d ?? BPI
  const [loc, setLoc] = useState<Location>(() => readHash(location.hash, BPI))
  const [lang, setLang] = useState<Lang>(() => {
    const asked = new URLSearchParams(location.search).get('lang') ?? recall('p2p-lang')
    if (asked === 'de' || asked === 'en') return asked
    return navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en'
  })
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = recall('p2p-theme')
    if (saved === 'light' || saved === 'dark') return saved
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  const [askOpen, setAskOpen] = useState(false)
  const [explain, setExplain] = useState<MetricId | null>(null)
  const [story, setStory] = useState<number | null>(null)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const move = useCallback((next: Location, scroll: boolean) => {
    setLoc(next)
    const hash = writeHash(next)
    if (hash !== location.hash) {
      try {
        // A new page is a step for the back button; a changed filter is not.
        history[scroll ? 'pushState' : 'replaceState'](null, '', hash)
      } catch {
        /* embedded pages may not change their address */
      }
    }
    if (scroll) scrollTo({ top: 0 })
  }, [])
  const go = useCallback(
    (to: Partial<Location>) => {
      setExplain(null)
      move({ ...loc, ...to }, to.page !== undefined && to.page !== loc.page)
    },
    [loc, move],
  )
  useEffect(() => {
    const back = () => setLoc(readHash(location.hash, d))
    addEventListener('popstate', back)
    addEventListener('hashchange', back)
    return () => {
      removeEventListener('popstate', back)
      removeEventListener('hashchange', back)
    }
  }, [d])

  const value = useMemo<App>(
    () => ({
      ...loc,
      d,
      own,
      lang,
      theme,
      t: lang === 'de' ? de : en,
      f: makeFmt(lang),
      askOpen,
      explain,
      story,
      go,
      setFilters: (filters) => move({ ...loc, filters }, false),
      setLang: (l) => {
        remember('p2p-lang', l)
        // A ?lang= link decides the first visit only; from here on the choice counts.
        const url = new URL(location.href)
        if (url.searchParams.has('lang')) {
          url.searchParams.delete('lang')
          try {
            history.replaceState(null, '', url)
          } catch {
            /* embedded pages may not change their address */
          }
        }
        setLang(l)
      },
      setTheme: (x) => {
        remember('p2p-theme', x)
        setTheme(x)
      },
      setAskOpen,
      setExplain,
      setStory,
      loadOwn: (a) => {
        setOwn(a && { id: Date.now(), d: unpack(a.bundle), quality: a.quality, coverage: a.coverage })
        move({ ...START, page: a ? (a.bundle.metrics.overview.n_completed ? 'briefing' : 'process') : 'briefing' }, true)
      },
    }),
    [loc, d, own, lang, theme, askOpen, explain, story, go, move],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
