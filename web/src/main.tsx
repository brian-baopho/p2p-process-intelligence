import { useEffect } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { App } from './app/App.tsx'
import { read } from './app/links.ts'
import { modelState, Store, StoreContext } from './app/store.ts'
import type { Theme } from './crowd/palette.ts'
import type { Lang } from './text/format.ts'
import './app/app.css'

const html = document.documentElement
// index.html has already worked out the language, because the finished page must not flash up in
// the wrong one.
const lang: Lang = html.dataset.lang === 'de' ? 'de' : 'en'
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const target = read(location.hash)
const first = 'scene' in target && target.scene === 'line' && !target.file && !target.lens?.length
const store = new Store({ lang, theme: html.dataset.theme as Theme, moving: !calm, playing: first && !calm, ai: modelState() })
// A link to somewhere else never shows the opening first, not even for a moment.
if ('question' in target) store.state.show = { kind: 'asked', question: target.question, plan: { steps: [] }, sure: true, known: true, lost: [], lang }
else store.state.show = { kind: 'scene', id: target.scene }
if (target.lens) store.state.lens = target.lens
if (target.view) store.state.view = { ...store.state.view, ...target.view }
addEventListener('popstate', () => store.visit())
addEventListener('hashchange', () => store.visit())
if (import.meta.env.DEV) Object.assign(window, { store })

/** Data may only arrive once React has taken over the page. */
function Start() {
  useEffect(() => {
    delete html.dataset.wait
    void store.start(first ? undefined : target)
  }, [])
  return null
}

const root = document.getElementById('root')!
const app = (
  <StoreContext value={store}>
    <App />
    <Start />
  </StoreContext>
)
// The build puts the first screen into the page. If that is the one to show, React keeps it.
if (root.firstElementChild && html.lang === lang && first && !calm) hydrateRoot(root, app)
else {
  // In one go: what somebody types while the page is being replaced would get lost.
  store.typed = (document.getElementById('ask') as HTMLTextAreaElement | null)?.value
  flushSync(() => createRoot(root).render(app))
}
