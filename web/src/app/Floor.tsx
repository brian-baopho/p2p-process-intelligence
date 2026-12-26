// The black floor the crowd walks on. It is always there: the steps of the story, and the field
// for any question, with the answer already showing while a question is being typed.

import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { asks } from '../answer/questions.ts'
import { TABS } from '../story/scenes.ts'
import { ui } from '../text/ui.ts'
import { Clip, Pause, Play, Send } from './icons.tsx'
import { RichText } from './Rich.tsx'
import { useApp, useStore, type Told } from './store.ts'

function Tabs({ ms }: { ms: number }) {
  const store = useStore()
  const { lang, show, playing, moving } = useApp()
  const de = lang === 'de' ? 1 : 0
  const order = store.scenes()
  const now = show.kind === 'scene' ? order.indexOf(show.id) : -1
  const stop = () => {
    if (moving) return store.set({ playing: false, moving: false })
    store.set({ moving: true, playing: true })
    if (now < 0 || now === order.length - 1) store.go(order[0])
  }
  return (
    <nav className="story" aria-label={ui('story', lang)}>
      <button type="button" className="icon" data-player aria-label={ui(moving ? 'pause' : 'play', lang)} title={ui(moving ? 'pause' : 'play', lang)} onClick={stop}>
        {moving ? <Pause /> : <Play />}
      </button>
      <ol>
        {order.map((id, k) => (
          <li key={id}>
            <a
              href={id === 'line' ? '#' : `#${id}`}
              aria-current={k === now ? 'step' : undefined}
              data-state={k < now ? 'done' : k === now ? (playing ? 'playing' : 'done') : undefined}
              onClick={(e) => {
                e.preventDefault()
                store.set({ playing: false })
                store.go(id)
              }}
            >
              <span>{TABS[id][de]}</span>
              <i style={k === now && playing ? { animationDuration: `${ms}ms` } : undefined} key={playing ? `${id}${now}` : id} />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

function useSmall(): boolean {
  const [small, setSmall] = useState(false)
  useEffect(() => {
    const q = matchMedia('(max-width: 759px)')
    const read = () => setSmall(q.matches)
    read()
    q.addEventListener('change', read)
    return () => q.removeEventListener('change', read)
  }, [])
  return small
}

export function Floor({ told, typed, ms }: { told: Told | null; typed: string; ms: number }) {
  const store = useStore()
  const { lang, data, have } = useApp()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const box = useRef<HTMLElement>(null)
  const own = data?.items.source === 'file'
  const small = useSmall()
  const slow = useDeferredValue(text)
  const peek = useMemo(() => (open ? store.peek(slow) : null), [slow, open, have, data, lang, store])

  // The picture on phones and in split view ends where the floor begins.
  useEffect(() => {
    const watch = new ResizeObserver(() => document.documentElement.style.setProperty('--floor-h', `${box.current!.offsetHeight}px`))
    watch.observe(box.current!)
    return () => watch.disconnect()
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
  }, [text, typed, small])

  const suggestions = useMemo(() => {
    const last = told?.parts[told.parts.length - 1]?.next ?? []
    const usual = own ? asks(lang, 'biggest', 'who', 'first', 'summary') : asks(lang, 'biggest', 'waiting', 'first', 'summary', 'slowest')
    return [...new Set([...last, ...usual])].slice(0, 4)
  }, [told, lang, own])

  const send = (e?: FormEvent) => {
    e?.preventDefault()
    if (!text.trim() || !data) return
    store.ask(text)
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

  return (
    <footer className="floor" ref={box} data-open={open || undefined}>
      {open && (
        <div className="panel" onPointerDown={(e) => e.preventDefault()}>
          {peek ? (
            <p className="peek" aria-live="polite">
              <b>
                <RichText text={peek.headline} />
              </b>
              <small>{ui('instant', lang)}</small>
            </p>
          ) : (
            !text.trim() && (
              <ul aria-label={ui('tryThese', lang)}>
                {suggestions.map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      onClick={() => {
                        store.ask(q)
                        setOpen(false)
                        field.current?.blur()
                      }}
                    >
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}
        </div>
      )}
      <Tabs ms={ms} />
      <form className="ask" onSubmit={send} data-typing={typed ? true : undefined}>
        <button type="button" className="clip" onClick={() => store.open({ kind: 'file' })} title={ui('own', lang)}>
          <Clip />
          <span>{ui('ownShort', lang)}</span>
        </button>
        <textarea
          id="ask"
          ref={field}
          rows={1}
          maxLength={600}
          value={typed || text}
          placeholder={ui(small ? 'askShort' : own ? 'askFile' : 'ask', lang)}
          aria-label={ui(own ? 'askFile' : 'ask', lang)}
          enterKeyHint="send"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={keys}
          onFocus={() => {
            store.set({ playing: false })
            setOpen(true)
          }}
          onBlur={() => setOpen(false)}
        />
        <button type="submit" className="send" aria-label={ui('send', lang)} disabled={!text.trim() && !typed}>
          <Send />
        </button>
      </form>
    </footer>
  )
}
