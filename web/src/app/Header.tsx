// The top line: what this is, who made it, and the way to reach them. Name and contact are links,
// so they work even before the code has arrived.

import type { MouseEvent } from 'react'
import { AUTHOR } from '../author.ts'
import { ui } from '../text/ui.ts'
import { Moon, Sun } from './icons.tsx'
import { Source } from './Rich.tsx'
import { useApp, useStore } from './store.ts'

export function Header() {
  const store = useStore()
  const { lang, theme, data } = useApp()
  const other = lang === 'de' ? 'en' : 'de'
  const own = data?.items.source === 'file' ? data.items.title : ''
  const author = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    store.open({ kind: 'author' })
  }
  return (
    <header className="top">
      <p className="brand">
        {own ? (
          <>
            <b className="cut">{own}</b>
            <button type="button" className="plain" aria-label={ui('leave', lang)} onClick={() => store.use(null)}>
              <span className="full">{ui('leave', lang)}</span>
              <span className="brief">{ui('leaveShort', lang)}</span>
            </button>
          </>
        ) : (
          <>
            <a href="#" onClick={(e) => (e.preventDefault(), store.set({ playing: false }), store.go('line'))}>
              P2P Process Intelligence
            </a>
            <a href="#author" className="plain" onClick={author}>
              {ui('by', lang)} {AUTHOR.name}
            </a>
          </>
        )}
      </p>
      <nav>
        <Source />
        <button type="button" className="plain" lang={other} aria-label={`${other.toUpperCase()}, ${ui('otherLanguage', lang)}`} onClick={() => store.setLang(other)}>
          <span className="full">{ui('otherLanguage', lang)}</span>
          <span className="brief">{other.toUpperCase()}</span>
        </button>
        {/* The style sheet shows the sign that fits, because the finished page does not know the theme yet. */}
        <button type="button" className="icon theme" aria-label={ui('colours', lang)} title={ui('colours', lang)} onClick={() => store.setTheme(theme === 'dark' ? 'light' : 'dark')}>
          <Sun />
          <Moon />
        </button>
        <a href="#author" className="solid" onClick={author}>
          {ui('contact', lang)}
        </a>
      </nav>
    </header>
  )
}
