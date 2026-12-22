import { type FormEvent, useEffect, useRef, useState } from 'react'
import { answer, type Answer, suggestions } from '../ask/answer.ts'
import { ClaudeError, type Problem, type Route, serverHasClaude, type ToolCall, withKey, withServer, withViewer } from '../ask/claude.ts'
import { checkNumbers, type Piece } from '../ask/guard.ts'
import type { Question } from '../ask/parse.ts'
import { Bars } from '../charts/simple.tsx'
import { NO_FILTERS } from '../core/types.ts'
import { useApp } from '../state.tsx'
import { Sheet } from './parts.tsx'

type Turn =
  | { id: number; q: string; kind: 'built-in'; a: Answer }
  | { id: number; q: string; kind: 'claude'; calls: ToolCall[]; pieces?: Piece[]; unknown?: string[]; total?: number; cut?: boolean; problem?: Problem }

export function Ask() {
  const { askOpen, setAskOpen, d, t, f, go, own } = useApp()
  const u = t.ui.ask
  const [text, setText] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [route, setRoute] = useState<Route | null>(null)
  const [offered, setOffered] = useState<Route | null>(null)
  const [setup, setSetup] = useState(false)
  const [busy, setBusy] = useState<AbortController | null>(null)
  const last = useRef<Question | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const count = useRef(0)

  useEffect(() => {
    if (serverHasClaude()) setOffered(withServer())
    else withViewer().then((r) => r && setOffered(r))
  }, [])
  // Another log is another conversation, and somebody's own log needs its own consent.
  useEffect(() => {
    busy?.abort()
    setTurns([])
    last.current = null
    route?.reset()
    if (own) setRoute(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      setAskOpen(true)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [setAskOpen])
  useEffect(() => {
    if (askOpen) input.current?.focus()
  }, [askOpen])
  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: 'nearest' })
  }, [turns])

  async function ask(q: string) {
    if (!q.trim() || busy) return
    setText('')
    const id = ++count.current
    if (!route) {
      const a = answer(q, d, t, f, last.current)
      last.current = a.question
      setTurns((x) => [...x, { id, q, kind: 'built-in', a }])
      return
    }
    const edit = (change: Partial<Extract<Turn, { kind: 'claude' }>>) => setTurns((x) => x.map((y) => (y.id === id && y.kind === 'claude' ? { ...y, ...change } : y)))
    const control = new AbortController()
    const calls: ToolCall[] = []
    setTurns((x) => [...x, { id, q, kind: 'claude', calls }])
    setBusy(control)
    try {
      const a = await route.ask(q.slice(0, 600), d, { signal: control.signal, call: (c) => (calls.push(c), edit({ calls: [...calls] })) })
      const check = checkNumbers(a.text, a.facts)
      edit({ pieces: check.pieces, unknown: check.unknown, total: check.total, cut: a.cut })
    } catch (e) {
      edit({ problem: e instanceof ClaudeError ? e.problem : 'other' })
    } finally {
      setBusy(null)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    ask(text)
  }
  const open = (a: Answer) => {
    setAskOpen(false)
    go({ page: a.go.page, filters: a.go.filters ?? NO_FILTERS, ...(a.go.vendor && { vendor: a.go.vendor }), ...(a.go.issue && { issue: a.go.issue }) })
  }
  const latest = turns[turns.length - 1]
  const ideas = latest?.kind === 'built-in' ? latest.a.suggest : latest ? [] : suggestions(d, t)

  return (
    <Sheet open={askOpen} onClose={() => setAskOpen(false)} title={u.title} className="ask">
      <div className="ask-log" role="log" aria-label={u.title}>
        {!turns.length && <p className="note">{route ? u.introClaude : u.intro}</p>}
        {turns.map((x) => (
          <article key={x.id}>
            <p className="question">{x.q}</p>
            {x.kind === 'built-in' ? (
              <div className="answer">
                <p>{x.a.text}</p>
                {x.a.table && <Bars rows={x.a.table.rows.filter((r) => r.value !== null).map((r, i) => ({ key: `${i}${r.label}`, label: r.label, value: r.value!, text: r.text, strong: r.strong }))} />}
                {x.a.notes.map((n) => (
                  <p key={n} className="note">
                    {n}
                  </p>
                ))}
                {x.a.question.intent !== 'unknown' && (
                  <button type="button" className="button" onClick={() => open(x.a)}>
                    {u.open(t.ui.nav[x.a.go.page])}
                  </button>
                )}
              </div>
            ) : (
              <div className="answer">
                {x.calls.length > 0 && (
                  <ul className="looked" aria-label={u.lookedUp}>
                    {x.calls.map((c, i) => (
                      <li key={i}>{u.tools[c.name as keyof typeof u.tools] ?? c.name}</li>
                    ))}
                  </ul>
                )}
                {x.pieces ? (
                  <>
                    <p className="prose">
                      {x.pieces.map((p, i) =>
                        p.ok === false ? (
                          <mark key={i} title={u.unchecked}>
                            {p.text}
                          </mark>
                        ) : (
                          <span key={i}>{p.text}</span>
                        ),
                      )}
                    </p>
                    <p className={`note ${x.unknown?.length ? 'bad' : ''}`}>{x.unknown?.length ? u.guardBad(f.list(x.unknown)) : x.total ? u.guardGood : ''}</p>
                    {x.cut && <p className="note">{u.problems.cut}</p>}
                  </>
                ) : x.problem ? (
                  <p className="note bad">{u.problems[x.problem]}</p>
                ) : (
                  <p className="thinking" role="status">
                    {u.thinking}
                  </p>
                )}
              </div>
            )}
          </article>
        ))}
        {ideas.length > 0 && (
          <ul className="ideas">
            {ideas.map((s) => (
              <li key={s}>
                <button type="button" onClick={() => ask(s)}>
                  {s}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div ref={end} />
      </div>
      <form className="ask-form" onSubmit={submit}>
        <input ref={input} value={text} maxLength={600} onChange={(e) => setText(e.target.value)} placeholder={u.placeholder} aria-label={u.placeholder} enterKeyHint="send" autoComplete="off" />
        {busy ? (
          <button type="button" className="button" onClick={() => busy.abort()}>
            {u.stop}
          </button>
        ) : (
          <button type="submit" className="button primary" disabled={!text.trim()}>
            {u.send}
          </button>
        )}
      </form>
      <div className="ask-foot">
        {route ? (
          <p>
            {u.claudeOn}{' '}
            <button type="button" className="quiet" onClick={() => setRoute(null)}>
              {u.turnOff}
            </button>
          </p>
        ) : setup ? (
          <Connect offered={offered} own={own !== null} onReady={(r) => (r.reset(), setRoute(r), setSetup(false), input.current?.focus())} onCancel={() => setSetup(false)} />
        ) : (
          <p>
            {u.builtIn}{' '}
            <button type="button" className="quiet" onClick={() => setSetup(true)}>
              {u.useClaude}
            </button>
          </p>
        )}
      </div>
    </Sheet>
  )
}

function Connect({ offered, own, onReady, onCancel }: { offered: Route | null; own: boolean; onReady: (r: Route) => void; onCancel: () => void }) {
  const { t } = useApp()
  const u = t.ui.ask
  const [key, setKey] = useState('')
  const [state, setState] = useState<'idle' | 'checking' | Problem>('idle')
  const connect = async (e: FormEvent) => {
    e.preventDefault()
    if (offered) return onReady(offered)
    setState('checking')
    try {
      onReady(await withKey(key.trim()))
    } catch (x) {
      setState(x instanceof ClaudeError ? x.problem : 'other')
    }
  }
  return (
    <form className="connect" onSubmit={connect}>
      <p>{own ? u.consentOwn : u.consent}</p>
      {offered ? (
        <p>{offered.kind === 'viewer' ? u.viaViewer : u.viaServer}</p>
      ) : (
        <label>
          {u.key}
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} placeholder="sk-ant-…" />
          <small>{u.keyHelp}</small>
        </label>
      )}
      {state !== 'idle' && state !== 'checking' && <p className="note bad" role="alert">{u.problems[state]}</p>}
      <div className="row">
        <button type="submit" className="button primary" disabled={state === 'checking' || (!offered && !key.trim())}>
          {state === 'checking' ? u.checking : u.connect}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          {u.notNow}
        </button>
      </div>
    </form>
  )
}
