// The thin row below the header. Left: closer views of what the scene shows. Right: the part of
// the company everything on the page is about.

import { useEffect, useRef, useState } from 'react'
import { chip } from '../answer/lens.ts'
import { say } from '../answer/words.ts'
import { chapterOf, PAGE_NAME, type PageId } from '../story/pages.ts'
import { ui } from '../text/ui.ts'
import { Cross, Funnel } from './icons.tsx'
import { useApp, useStore } from './store.ts'

function Lens() {
  const store = useStore()
  const { lang, lens, later, have } = useApp()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const c = store.whole()
  const n = lens.length && c ? store.ctx()!.items.n : 0
  void have
  return (
    <div className="lens" role="search" aria-label={ui('lensName', lang)} data-on={lens.length > 0 || undefined}>
      {lens.length > 0 && c && (
        <small className="howmany">
          {ui('lensOf', lang).replace('##', c.f.int(c.items.n)).replace('#', c.f.int(n))}
        </small>
      )}
      {lens.map((x, k) => (
        <button key={k} type="button" className="chip" aria-label={`${ui('lensOff', lang)}: ${chip(x, lang)}`} onClick={() => store.look(lens.filter((_, j) => j !== k))}>
          {chip(x, lang)}
          <Cross />
        </button>
      ))}
      <button ref={button} type="button" className="which" aria-expanded={open} aria-haspopup="dialog" disabled={!c} onClick={() => (void store.wake(), store.set({ playing: false }), setOpen(!open))}>
        <Funnel />
        <span>{ui(lens.length ? 'lensChange' : 'lensAllOf', lang)}</span>
      </button>
      {open && later && c && <later.LensPanel close={() => (setOpen(false), button.current?.focus({ preventScroll: true }))} />}
    </div>
  )
}

const BOARD: PageId[] = chapterOf('board').pages

export function Strip() {
  const store = useStore()
  const { lang, show } = useApp()
  const row = useRef<HTMLElement>(null)
  const now = show.kind === 'scene' ? show.id : null
  const onBoard = now !== null && BOARD.includes(now)
  const pages = now ? store.views(chapterOf(now).pages) : []
  // On a phone the open view must not stand outside the window.
  useEffect(() => {
    const a = row.current?.querySelector<HTMLElement>('[aria-current]')
    if (a) row.current!.scrollTo({ left: a.offsetLeft - 60, behavior: 'smooth' })
  }, [now])
  const link = (id: PageId) => (
    <a
      key={id}
      href={id === 'line' ? '#' : `#${id}`}
      aria-current={id === now ? 'page' : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        store.set({ playing: false })
        store.go(id)
      }}
    >
      {say(PAGE_NAME[id], lang)}
    </a>
  )
  return (
    <div className="strip">
      <nav ref={row} aria-label={ui('views', lang)}>
        {pages.length > 1 && pages.map(link)}
        {/* The whole picture at once, for whoever prefers a dashboard. */}
        {!onBoard && now !== null && <span className="apart">{store.views(BOARD).map(link)}</span>}
      </nav>
      <Lens />
    </div>
  )
}
