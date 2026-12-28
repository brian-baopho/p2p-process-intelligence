// The black floor the crowd walks on. It is always there: the steps of the story, and the field
// for any question, with the answer already showing while a question is being typed.

import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { asks, openQuestion } from '../answer/questions.ts'
import { ONWARD, TABS } from '../story/opening.ts'
import { chapterOf, type PageId, type SceneId } from '../story/pages.ts'
import { named } from '../text/names.ts'
import { ui } from '../text/ui.ts'
import { Clip, Pause, Play, Send } from './icons.tsx'
import { RichText } from './Rich.tsx'
import { useApp, useStore, type Told } from './store.ts'

function Tabs({ ms }: { ms: number }) {
  const store = useStore()
  const { lang, show, playing } = useApp()
  const de = lang === 'de' ? 1 : 0
  const order = store.scenes()
  /** A view belongs to its scene: the step stays lit while a visitor looks closer. */
  const now = show.kind === 'scene' ? order.indexOf(chapterOf(show.id).scene as SceneId) : -1
  const next = now >= 0 ? order[now + 1] : undefined
  const play = () => {
    if (playing) return store.set({ playing: false, moving: false })
    store.set({ moving: true, playing: true })
    if (now < 0) store.go(store.left)
    else if (!next) store.go(order[0])
  }
  const go = (id: PageId) => {
    store.set({ playing: false })
    store.go(id)
  }
  return (
    <nav className="story" aria-label={ui('story', lang)} data-away={now < 0 || undefined}>
      <button type="button" className="icon" data-player aria-label={ui(playing ? 'pause' : 'play', lang)} title={ui(playing ? 'pause' : 'play', lang)} onClick={play}>
        {playing ? <Pause /> : <Play />}
      </button>
      <ol>
        {order.map((id, k) => (
          <li key={id}>
            <a
              href={id === 'line' ? '#' : `#${id}`}
              aria-current={k === now ? 'step' : undefined}
              data-state={k < now ? 'done' : k === now ? (!playing ? 'done' : ms ? 'playing' : undefined) : undefined}
              onClick={(e) => {
                e.preventDefault()
                go(id)
              }}
            >
              <span>{TABS[id][de]}</span>
              <i style={k === now && playing ? { animationDuration: `${ms}ms` } : undefined} key={playing ? `${id}${now}` : id} />
            </a>
          </li>
        ))}
      </ol>
      {/* On a phone only the current step has a name, so the next one gets a button. */}
      {next ? (
        <button type="button" className="onward" onClick={() => go(next)}>
          {ui('onward', lang)}: {ONWARD[next][de]}
        </button>
      ) : (
        now < 0 && (
          <button type="button" className="onward" onClick={() => go(store.left)}>
            {ui('back', lang)}
          </button>
        )
      )}
    </nav>
  )
}

/** The text once typing has paused, so that a hint does not flicker with every word. */
function useSettled(text: string, ms: number): string {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const t = setTimeout(() => setSettled(text), ms)
    return () => clearTimeout(t)
  }, [text, ms])
  return settled
}

export function Floor({ told, ms }: { told: Told | null; ms: number }) {
  const store = useStore()
  const { lang, data, have, later, ai, pending } = useApp()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const box = useRef<HTMLElement>(null)
  const own = data?.items.source === 'file'
  const slow = useDeferredValue(text)
  const settled = useSettled(text, 500)
  const peek = useMemo(() => (open ? store.peek(slow) : null), [slow, open, have, data, later, lang, store])

  // The page can be read, and typed into, before this code is there. Nothing typed gets lost: a line
  // break was somebody pressing Enter.
  useEffect(() => {
    const words = store.typed ?? field.current!.value
    store.typed = undefined
    if (document.activeElement === field.current) {
      store.set({ playing: false })
      setOpen(true)
    }
    if (/\S\s*\n\s*$/.test(words)) ask(words)
    else if (words.trim()) setText(words)
  }, [])

  // The picture on phones and in split view ends where the floor begins.
  useEffect(() => {
    // In the next frame: the change moves other things that are being watched.
    let frame = 0
    const watch = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => document.documentElement.style.setProperty('--floor-h', `${box.current?.offsetHeight ?? 0}px`))
    })
    watch.observe(box.current!)
    return () => {
      watch.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  // "/" jumps to the field from anywhere, as in many good tools.
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog'))) return
      e.preventDefault()
      field.current?.focus()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  // The field grows with a long question, up to four lines.
  useEffect(() => {
    const f = field.current!
    f.style.height = 'auto'
    f.style.height = `${Math.min(f.scrollHeight, 116)}px`
  }, [text])

  const suggestions = useMemo(() => {
    const last = told?.parts[told.parts.length - 1]?.next ?? []
    const usual = own ? asks(lang, 'biggest', 'who', 'first', 'summary') : asks(lang, 'biggest', 'waiting', 'first', 'summary', 'slowest')
    const list = [...new Set([...last, ...usual])].slice(0, 4).map((q) => named(q, lang))
    // One of them shows what the language model can do.
    return store.canThink() ? [...list.slice(0, 3), openQuestion(lang, told?.id ?? '')] : list
  }, [told, lang, own, ai, store])

  const send = (e?: FormEvent) => {
    e?.preventDefault()
    if (text.trim()) ask(text)
  }
  /** A question that may not leave the device yet stays in the field until the visitor has decided. */
  const ask = (question: string, offered = false) => {
    store.ask(question, { offered })
    if (store.get().pending) return
    leave()
  }
  const leave = () => {
    setText('')
    setOpen(false)
    field.current?.blur()
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
    if (e.key === 'Escape') {
      setOpen(false)
      field.current?.blur()
    }
  }

  const value = pending?.question || text
  return (
    <footer className="floor" ref={box} data-open={open || undefined}>
      {pending && later ? (
        <div className="panel">
          <later.MayI done={leave} />
        </div>
      ) : open && (
        <div className="panel" onPointerDown={(e) => e.preventDefault()}>
          {peek?.answer ? (
            <p className="peek" aria-live="polite">
              <b>
                <RichText text={peek.answer.headline} />
              </b>
              <small>{ui('instant', lang)}</small>
            </p>
          ) : peek && !peek.alone && settled === text && text.trim().split(/\s+/).length > 2 ? (
            <p className="peek" aria-live="polite">
              <small>{ui(!store.canThink() ? 'hardOff' : ai === 'on' ? 'hardOn' : 'hardAsk', lang)}</small>{' '}
              {ai !== 'none' && !own && (
                <button type="button" className="plain" onClick={() => store.open({ kind: 'privacy' })}>
                  {ui('mayMore', lang)}
                </button>
              )}
            </p>
          ) : (
            !text.trim() && (
              <ul aria-label={ui('tryThese', lang)}>
                {suggestions.map((q, k) => {
                  const withAi = store.canThink() && k === suggestions.length - 1
                  return (
                    <li key={q}>
                      <button type="button" onClick={() => ask(q, !withAi)}>
                        {q}
                        {withAi && <small>{ui('withAi', lang)}</small>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )
          )}
        </div>
      )}
      <Tabs ms={ms} />
      <form className="ask" onSubmit={send}>
        <button type="button" className="clip" onClick={() => store.open({ kind: 'file' })} title={ui('own', lang)}>
          <Clip />
          <span>{ui('ownShort', lang)}</span>
        </button>
        <div className="field">
          <textarea
            id="ask"
            ref={field}
            rows={1}
            maxLength={600}
            value={value}
            placeholder=" "
            aria-label={ui(own ? 'askFile' : 'ask', lang)}
            enterKeyHint="send"
            autoComplete="off"
            onChange={(e) => {
              if (pending) store.set({ pending: null })
              setText(e.target.value)
            }}
            onKeyDown={keys}
            onFocus={() => {
              store.set({ playing: false })
              setOpen(true)
            }}
            onBlur={() => setOpen(false)}
          />
          {/* Not a real placeholder: the style sheet picks the length that fits and hides it at the
              first letter, before any code runs. */}
          <span className="prompt" aria-hidden="true">
            <span className="full">{ui(own ? 'askFile' : 'ask', lang)}</span>
            <span className="brief">{ui('askShort', lang)}</span>
          </span>
        </div>
        <button type="submit" className="send" aria-label={ui('send', lang)} disabled={!text.trim()}>
          <Send />
        </button>
      </form>
    </footer>
  )
}
