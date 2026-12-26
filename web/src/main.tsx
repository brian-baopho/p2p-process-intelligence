import { createRoot } from 'react-dom/client'
import { App } from './app/App.tsx'
import { read } from './app/links.ts'
import { modelState, Store, StoreContext } from './app/store.ts'
import type { Theme } from './crowd/palette.ts'
import type { Lang } from './text/format.ts'
import './app/app.css'

const saved = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function language(): Lang {
  const asked = new URLSearchParams(location.search).get('lang') ?? saved('p2p-lang') ?? navigator.language
  return asked.toLowerCase().startsWith('de') ? 'de' : 'en'
}

const lang = language()
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const target = read(location.hash, lang)
const first = 'scene' in target && target.scene === 'line' && !target.file
const store = new Store({ lang, theme: (document.documentElement.dataset.theme as Theme) ?? 'light', moving: !calm, playing: first && !calm, ai: modelState() })
if (!first && 'scene' in target) store.state.show = { kind: 'scene', id: target.scene }
void store.start(first ? undefined : target)
addEventListener('popstate', () => store.visit())
addEventListener('hashchange', () => store.visit())
if (import.meta.env.DEV) Object.assign(window, { store })

createRoot(document.getElementById('root')!).render(
  <StoreContext value={store}>
    <App />
  </StoreContext>,
)
