// Text whose numbers can be tapped. Every number that was counted opens the sheet that shows how.

import { createContext, Fragment, useContext, type ReactNode } from 'react'
import { toggled } from '../answer/lens.ts'
import type { Condition } from '../engine/select.ts'
import type { Lang } from '../text/format.ts'
import { named } from '../text/names.ts'
import type { Rich } from '../text/rich.ts'
import { ui } from '../text/ui.ts'
import { DATA } from '../author.ts'
import { useApp, useStore } from './store.ts'

/** An answer speaks the language of its question, whatever the page speaks. */
export const Speech = createContext<Lang | null>(null)
export const useSpeech = () => {
  const { lang } = useApp()
  return useContext(Speech) ?? lang
}

/** One of the app's own questions as a link: it can be tapped, opened in a new tab or copied. */
export function Ask({ question: raw, className, children }: { question: string; className?: string; children?: ReactNode }) {
  const store = useStore()
  const question = named(raw, useSpeech())
  return (
    <a
      className={className}
      href={`#ask?q=${encodeURIComponent(question)}`}
      title={children === undefined ? undefined : question}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        store.ask(question, { offered: true })
      }}
    >
      {children ?? question}
    </a>
  )
}

/** Where the data comes from. It stands on every page, unless a visitor looks at a file of their own. */
export function Source() {
  const { lang, data } = useApp()
  if (data?.items.source === 'file') return null
  return (
    <a className="source plain" href={DATA}>
      {ui('source', lang)}
    </a>
  )
}

/** Names as people read them. Pieces of plain text are joined first, because a list of names may run over several. */
function readable(text: Rich, lang: Lang): Rich {
  const out: Rich = []
  for (const x of text) {
    const last = out[out.length - 1]
    if (typeof x === 'string' && typeof last === 'string') out[out.length - 1] = last + x
    else out.push(x)
  }
  return out.map((x, k) => (typeof x === 'string' ? named(x, lang, k === 0) : x))
}

/** Brackets and full stops stay on the same line as the number they belong to. */
function glue(text: Rich): { x: Rich[number]; before?: string; after?: string }[] {
  const out = text.map((x): { x: Rich[number]; before?: string; after?: string } => ({ x }))
  out.forEach((o, k) => {
    if (typeof o.x === 'string' || !(o.x.query || o.x.fixes)) return
    const [last, next] = [out[k - 1], out[k + 1]]
    if (last && typeof last.x === 'string') {
      const m = last.x.match(/[^\s]{1,3}$/)
      if (m) [last.x, o.before] = [last.x.slice(0, m.index), m[0]]
    }
    if (next && typeof next.x === 'string') {
      const m = next.x.match(/^[).,;:!?%“”"]+/)
      if (m) [next.x, o.after] = [next.x.slice(m[0].length), m[0]]
    }
  })
  return out
}

/** With `ask`, the words around the numbers lead to that question; with `look`, to that part of the company. */
export function RichText({ text, ask, look }: { text: Rich; ask?: string; look?: Condition }) {
  const store = useStore()
  return glue(readable(text, useSpeech())).map(({ x, before, after }, k) => {
    const words = typeof x === 'string' ? x : x.text
    if (typeof x !== 'string' && (x.query || x.fixes)) {
      const { query, fixes } = x
      const button = (
        <button key={k} type="button" className="num" aria-haspopup="dialog" onClick={() => store.open(query ? { kind: 'number', text: words, query } : { kind: 'recount', text: words, fixes: fixes! })}>
          {words}
        </button>
      )
      return before || after ? (
        <span key={k} className="whole">
          {before}
          {button}
          {after}
        </span>
      ) : (
        button
      )
    }
    if (typeof x !== 'string' && x.href)
      return (
        <a key={k} href={x.href}>
          {words}
        </a>
      )
    if (look && words.trim())
      return (
        <button key={k} type="button" className="look" onClick={() => store.look(toggled(store.state.lens, look))}>
          {words}
        </button>
      )
    return ask && words.trim() ? (
      <Ask key={k} question={ask}>
        {words}
      </Ask>
    ) : (
      <Fragment key={k}>{words}</Fragment>
    )
  })
}
