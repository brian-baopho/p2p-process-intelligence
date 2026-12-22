import { useEffect, useRef, useState } from 'react'
import type { Options } from '../engine/analyse.ts'
import { type Columns, FIELDS, REQUIRED, ROLES, type Roles } from '../engine/map.ts'
import { MAX_EVENTS } from '../engine/read.ts'
import type { Ask, Preview, Reply } from '../engine/worker.ts'
import { activityName } from '../i18n/names.ts'
import { KNOWN_STEPS, useApp } from '../state.tsx'

const WEIGHTS = { after_the_fact: 50, rework: 30, payment_block: 20 }

type Step = { at: 'start' } | { at: 'reading'; share: number } | { at: 'check' } | { at: 'working' }

export function Log() {
  const { d, t, f, lang, own, loadOwn } = useApp()
  const u = t.ui.log
  const worker = useRef<Worker | null>(null)
  const name = useRef('')
  const [step, setStep] = useState<Step>({ at: 'start' })
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [columns, setColumns] = useState<Columns | null>(null)
  const [found, setFound] = useState<{ counts: [string, number][]; roles: Roles } | null>(null)
  const [over, setOver] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  // The answer arrives later than the question, so the handler reads the newest version.
  const handle = useRef<(m: Reply) => void>(() => {})
  handle.current = (m) => {
    if (m.type === 'progress') setStep({ at: 'reading', share: m.share })
    else if (m.type === 'preview') {
      setPreview(m.preview)
      setColumns(m.preview.guess)
      setFound(null)
      setStep({ at: 'check' })
    } else if (m.type === 'activities') setFound({ counts: m.counts, roles: m.roles })
    else if (m.type === 'done') {
      setStep({ at: 'start' })
      loadOwn(m.analysis)
    } else {
      setError(m.code === 'other' ? u.errors.other : m.code === 'format' && m.detail === 'zip' ? u.errors.zip : u.errors[m.code])
      setStep(preview && m.code !== 'format' && step.at === 'working' ? { at: 'check' } : { at: 'start' })
    }
  }

  const post = (m: Ask) => {
    if (!worker.current) {
      worker.current = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' })
      worker.current.onmessage = (e: MessageEvent<Reply>) => handle.current(e.data)
      worker.current.onerror = () => handle.current({ type: 'error', code: 'other', detail: '' })
    }
    worker.current.postMessage(m)
  }
  useEffect(
    () => () => {
      worker.current?.terminate()
      worker.current = null
    },
    [],
  )

  const read = (file: File) => {
    setError(null)
    name.current = file.name.replace(/\.(csv|xes|xml|txt)?(\.gz)?$/i, '')
    setStep({ at: 'reading', share: 0 })
    post({ type: 'read', file })
  }
  const sample = async () => {
    setError(null)
    setStep({ at: 'reading', share: 0 })
    try {
      const r = await fetch('./sample-log.csv')
      if (!r.ok) throw new Error(String(r.status))
      read(new File([await r.blob()], `${u.sampleName}.csv`))
    } catch {
      setError(u.errors.sample)
      setStep({ at: 'start' })
    }
  }
  const change = (c: Columns) => {
    setColumns(c)
    setFound(null)
    setError(null)
    post({ type: 'columns', columns: c })
  }
  const start = () => {
    if (!columns || !found) return
    setError(null)
    setStep({ at: 'working' })
    const options: Options = { name: name.current, columns, roles: found.roles, weights: WEIGHTS, catalog: KNOWN_STEPS, vendorMinItems: preview && preview.nRows < 100_000 ? 10 : 30, now: Date.now() }
    post({ type: 'analyse', options })
  }
  const ready = columns && REQUIRED.every((x) => columns[x] >= 0) && found
  const example = (c: number) => preview?.sample.find((r) => r[c])?.[c] ?? ''

  return (
    <div className="wrap">
      <header className="page-head">
        <h1>{own ? u.titleOwn(d.name) : u.title}</h1>
        <p className="lead">{own ? u.leadOwn : u.lead}</p>
      </header>

      {error && (
        <p className="callout bad" role="alert">
          {error}
        </p>
      )}

      {step.at === 'start' && (
        <>
          {own && <Summary />}
          <div
            id="drop"
            className={`dropzone ${over ? 'over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(false)
              const file = e.dataTransfer.files[0]
              if (file) read(file)
            }}
          >
            <h2>{u.drop}</h2>
            <p>{u.formats(f.n(MAX_EVENTS))}</p>
            <div className="row">
              <button type="button" className="button primary" onClick={() => picker.current?.click()}>
                {u.choose}
              </button>
              <button type="button" className="button" onClick={sample}>
                {u.sample}
              </button>
            </div>
            <input ref={picker} type="file" className="sr" tabIndex={-1} aria-label={u.choose} accept=".csv,.txt,.xes,.xml,.gz" onChange={(e) => (e.target.files?.[0] && read(e.target.files[0]), (e.target.value = ''))} />
          </div>
          <div className="two">
            <section>
              <h2>{u.privacyTitle}</h2>
              <p>{u.privacy}</p>
            </section>
            <section>
              <h2>{u.needTitle}</h2>
              <p>{u.need}</p>
            </section>
          </div>
        </>
      )}

      {(step.at === 'reading' || step.at === 'working') && (
        <div className="busy" role="status">
          <p>{step.at === 'reading' ? u.reading : u.working}</p>
          <progress max={1} value={step.at === 'reading' ? step.share : undefined} aria-label={u.reading} />
        </div>
      )}

      {step.at === 'check' && preview && columns && (
        <form
          className="mapping"
          onSubmit={(e) => {
            e.preventDefault()
            start()
          }}
        >
          <section>
            <h2>{u.columnsTitle}</h2>
            <p className="note">{u.columnsNote(f.n(preview.nRows))}</p>
            <div className="fields">
              {FIELDS.map((x) => (
                <label key={x} className={REQUIRED.includes(x) && columns[x] < 0 ? 'missing' : ''}>
                  <span>
                    {u.fields[x][0]}
                    {REQUIRED.includes(x) && <em> {u.required}</em>}
                  </span>
                  <select value={columns[x]} onChange={(e) => change({ ...columns, [x]: Number(e.target.value) })}>
                    <option value={-1}>{u.notInFile}</option>
                    {preview.columns.map((c, i) => (
                      <option key={i} value={i}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <small>{columns[x] >= 0 ? u.example(example(columns[x]).slice(0, 40)) : u.fields[x][1]}</small>
                </label>
              ))}
            </div>
          </section>
          {found && (
            <section>
              <h2>{u.stepsTitle}</h2>
              <p className="note">{u.stepsNote}</p>
              <div className="fields">
                {ROLES.map((x) => (
                  <label key={x}>
                    <span>{u.roles[x][0]}</span>
                    <select value={found.roles[x]} onChange={(e) => setFound({ ...found, roles: { ...found.roles, [x]: e.target.value } })}>
                      <option value="">{u.notInFile}</option>
                      {found.counts.map(([a, n]) => (
                        <option key={a} value={a}>
                          {activityName(a, lang)} ({f.n(n)})
                        </option>
                      ))}
                    </select>
                    <small>{u.roles[x][1]}</small>
                  </label>
                ))}
              </div>
            </section>
          )}
          <div className="row">
            <button type="submit" className="button primary" disabled={!ready}>
              {u.analyse}
            </button>
            <button type="button" className="button" onClick={() => setStep({ at: 'start' })}>
              {u.otherFile}
            </button>
          </div>
          {!ready && REQUIRED.some((x) => columns[x] < 0) && <p className="note">{u.pickRequired}</p>}
        </form>
      )}
    </div>
  )
}

function Summary() {
  const { own, t, f, loadOwn } = useApp()
  const u = t.ui.log
  if (!own) return null
  const o = own.d.metrics.overview
  const q = own.quality
  const no = (Object.keys(own.coverage.has) as (keyof typeof own.coverage.has)[]).filter((k) => !own.coverage.has[k])
  return (
    <section className="figure">
      <h2>{u.summary}</h2>
      <ul className="plain">
        <li>{u.read(f.n(q.n_rows), f.n(o.n_items))}</li>
        {q.n_bad_dates + q.n_missing + o.n_items_excluded_bad_dates > 0 && <li>{u.skipped(f.n(q.n_bad_dates + q.n_missing), f.n(o.n_items_excluded_bad_dates))}</li>}
        {q.date_order_guessed && <li>{u.dateGuess}</li>}
        {no.map((k) => (
          <li key={k}>{u.without[k]}</li>
        ))}
      </ul>
      <button type="button" className="button" onClick={() => loadOwn(null)}>
        {u.back}
      </button>
    </section>
  )
}
