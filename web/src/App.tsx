import { useEffect, useRef } from 'react'
import { Briefing } from './pages/Briefing.tsx'
import { Controls } from './pages/Controls.tsx'
import { Log } from './pages/Log.tsx'
import { Plan } from './pages/Plan.tsx'
import { Process } from './pages/Process.tsx'
import { Vendors } from './pages/Vendors.tsx'
import { PAGES, useApp } from './state.tsx'
import { Ask } from './ui/Ask.tsx'
import { Explain } from './ui/Explain.tsx'
import { Story } from './ui/Story.tsx'

const VIEW = { briefing: Briefing, process: Process, controls: Controls, vendors: Vendors, plan: Plan, log: Log }
const REPO = 'https://github.com/brian-baopho/p2p-process-intelligence'

export function App() {
  const { page, t, lang, setLang, theme, setTheme, setAskOpen, go, own, loadOwn, d, story } = useApp()
  const View = VIEW[page]
  const u = t.ui
  const main = useRef<HTMLElement>(null)
  const seen = useRef(page)
  useEffect(() => {
    document.title = page === 'briefing' ? u.brand : `${u.nav[page]} | ${u.brand}`
    // After a page change the focus starts at the new content, not in the old menu.
    if (seen.current !== page && story === null) main.current?.focus({ preventScroll: true })
    seen.current = page
  }, [page, u, story])
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => (e.preventDefault(), main.current?.focus())}>
        {u.skip}
      </a>
      <header className="top no-print">
        <div className="wrap">
          <button type="button" className="brand" onClick={() => go({ page: 'briefing' })}>
            <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
              <path d="M2 12h28" stroke="var(--brand)" strokeWidth="6" strokeLinecap="round" />
              <path d="M9 12c0 15 14 15 14 0" fill="none" stroke="var(--c-rework)" strokeWidth="4.5" />
            </svg>
            <span>{u.brand}</span>
          </button>
          <nav aria-label={u.navLabel}>
            {PAGES.map((p) => (
              <a
                key={p}
                href={`#${p}`}
                aria-current={p === page ? 'page' : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey) return
                  e.preventDefault()
                  go({ page: p })
                }}
              >
                {u.nav[p]}
              </a>
            ))}
          </nav>
          <div className="tools">
            <button type="button" className="ask-open" onClick={() => setAskOpen(true)}>
              <span className="wide">{u.askShort}</span>
              <span className="narrow">{u.askTiny}</span>
            </button>
            <button type="button" className="quiet" lang={lang === 'en' ? 'de' : 'en'} onClick={() => setLang(lang === 'en' ? 'de' : 'en')} aria-label={lang === 'en' ? 'DE, auf Deutsch anzeigen' : 'EN, show in English'}>
              {lang === 'en' ? 'DE' : 'EN'}
            </button>
            <button type="button" className="quiet" aria-label={theme === 'dark' ? u.toLight : u.toDark} title={theme === 'dark' ? u.toLight : u.toDark} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M10 2.5a7.5 7.5 0 0 1 0 15z" fill="currentColor" />
              </svg>
            </button>
          </div>
        </div>
      </header>
      {own && (
        <div className="own-banner no-print" role="status">
          <div className="wrap">
            <span>{u.ownBanner(d.name)}</span>
            <button type="button" className="quiet" onClick={() => loadOwn(null)}>
              {u.log.back}
            </button>
          </div>
        </div>
      )}
      <main id="main" ref={main} tabIndex={-1}>
        <View key={`${page}${own?.id ?? ''}`} />
      </main>
      <footer className="foot">
        <div className="wrap">
          <p>{own ? u.footOwn : u.foot}</p>
          <p>
            <a href={REPO} target="_blank" rel="noreferrer">
              {u.code}
            </a>
            <a href="https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1" target="_blank" rel="noreferrer">
              {u.dataSource}
            </a>
          </p>
        </div>
      </footer>
      <Explain />
      <Ask />
      <Story />
    </>
  )
}
