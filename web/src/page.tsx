// The first screen as finished HTML. The build writes it into the page once per language
// (scripts/pages.ts), so it can be read before any code has arrived; main.tsx then takes it over.

import { renderToString } from 'react-dom/server'
import { App } from './app/App.tsx'
import { Store, StoreContext } from './app/store.ts'
import { FIRST, opening } from './story/opening.ts'
import type { Lang } from './text/format.ts'

export const body = (lang: Lang): string =>
  renderToString(
    <StoreContext value={new Store({ lang, playing: true })}>
      <App />
    </StoreContext>,
  )

/** The sentences of the opening, for search engines and link previews. */
export const words = (lang: Lang) => opening(lang, FIRST.items, FIRST.problems)
