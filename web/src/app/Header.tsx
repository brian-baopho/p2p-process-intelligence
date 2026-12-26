// The top line: what this is, who made it, and the way to reach them.

import { AUTHOR } from '../author.ts'
import { ui } from '../text/ui.ts'
import { Moon, Sun } from './icons.tsx'
import { useApp, useStore } from './store.ts'

export function Header() {
  const store = useStore()
  const { lang, theme, data } = useApp()
  const other = lang === 'de' ? 'en' : 'de'
  const own = data?.items.source === 'file' ? data.items.title : ''
  return (
    <header className="top">
      <p className="brand">
        {own ? (
          <>
            <b className="cut">{own}</b>
            <button type="button" className="plain" aria-label={ui('leave', lang)} onClick={() => store.use(null)}>
              <span className="long">{ui('leave', lang)}</span>
              <span className="short">{ui('leaveShort', lang)}</span>
            </button>
          </>
        ) : (
          <>
            <a href="#" onClick={(e) => (e.preventDefault(), store.set({ playing: false }), store.go('line'))}>
              P2P Process Intelligence
            </a>
            <button type="button" className="plain" onClick={() => store.open({ kind: 'author' })}>
              {ui('by', lang)} {AUTHOR.name}
            </button>
          </>
        )}
      </p>
      <nav>
        <button type="button" className="plain" lang={other} onClick={() => store.setLang(other)}>
          <span className="long">{ui('otherLanguage', lang)}</span>
          <span className="short" aria-hidden="true">
            {other.toUpperCase()}
          </span>
        </button>
        <button type="button" className="icon" aria-label={ui(theme === 'dark' ? 'toLight' : 'toDark', lang)} title={ui(theme === 'dark' ? 'toLight' : 'toDark', lang)} onClick={() => store.setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun /> : <Moon />}
        </button>
        <button type="button" className="solid" onClick={() => store.open({ kind: 'author' })}>
          {ui('contact', lang)}
        </button>
      </nav>
    </header>
  )
}
