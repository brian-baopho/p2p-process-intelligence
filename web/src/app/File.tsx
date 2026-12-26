// The visitor's own file: drop it anywhere, paste a table, or pick a sample. The app works out
// what it is and asks only what it cannot know. Nothing here sends anything anywhere.

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { FileError, type Answers, type ColumnMap, type Field, type FileKind, type Inspection, type Opened } from '../file/contract.ts'
import { askColumn, COLUMNS, errorText, fieldName, kindName, KINDS, noteText, SAMPLES, type Trouble } from '../text/file.ts'
import type { Lang } from '../text/format.ts'
import { format } from '../text/format.ts'
import { Sheet } from './Sheet.tsx'
import { useApp, useStore } from './store.ts'

type Work =
  | { at: 'start' }
  | { at: 'reading'; name: string; share: number }
  | { at: 'asking'; opened: Opened }
  /** With `opened` the file itself is fine, only no items came out of its columns. */
  | { at: 'failed'; name: string; error: Trouble; opened?: Opened }

const TEXT = {
  en: {
    title: 'Your own file',
    lead: 'Drop a CSV or Excel file here or anywhere on the page.',
    leadTouch: 'Open a CSV or Excel file.',
    safe: 'It stays on this device: the page reads it itself and sends nothing.',
    choose: 'Choose a file',
    other: 'Choose another file',
    paste: 'Or copy a table in Excel and paste it here.',
    kinds: 'What works',
    sample: 'Try this sample',
    source: 'The samples are small parts of the public data in this app (BPI Challenge 2019, CC BY 4.0), written in these formats.',
    titles: 'Column titles may be English, German or SAP field names. The app finds out which column is which and asks only if it is not sure. Several files are put together.',
    reading: 'Reading',
    go: 'Show my process',
    found: (items: string, rows: string, kind: string) => `${items} order items from ${rows} rows. Read as: ${kind}.`,
    columns: 'Which column is used for what',
    wrong: 'Change a column',
    kind: 'One row is',
    none: 'not in this file',
    again: 'Read again',
    back: 'Back to the public data',
    drop: 'Drop it here',
    stays: 'The file stays on this device.',
  },
  de: {
    title: 'Ihre eigene Datei',
    lead: 'Ziehen Sie eine CSV- oder Excel-Datei hierher oder irgendwo auf die Seite.',
    leadTouch: 'Öffnen Sie eine CSV- oder Excel-Datei.',
    safe: 'Sie bleibt auf diesem Gerät: Die Seite liest sie selbst und verschickt nichts.',
    choose: 'Datei auswählen',
    other: 'Andere Datei auswählen',
    paste: 'Oder kopieren Sie eine Tabelle in Excel und fügen Sie sie hier ein.',
    kinds: 'Das funktioniert',
    sample: 'Beispiel öffnen',
    source: 'Die Beispiele sind kleine Teile der öffentlichen Daten dieser App (BPI Challenge 2019, CC BY 4.0) in diesen Formaten.',
    titles: 'Die Spaltentitel dürfen deutsch, englisch oder SAP-Feldnamen sein. Die App findet selbst heraus, was welche Spalte bedeutet, und fragt nur nach, wenn sie unsicher ist. Mehrere Dateien werden zusammengeführt.',
    reading: 'Wird gelesen',
    go: 'Meinen Prozess zeigen',
    found: (items: string, rows: string, kind: string) => `${items} Bestellpositionen aus ${rows} Zeilen. Gelesen als: ${kind}.`,
    columns: 'Welche Spalte wofür steht',
    wrong: 'Spalte ändern',
    kind: 'Eine Zeile ist',
    none: 'steht nicht in der Datei',
    again: 'Neu einlesen',
    back: 'Zurück zu den öffentlichen Daten',
    drop: 'Hier loslassen',
    stays: 'Die Datei bleibt auf diesem Gerät.',
  },
}

const failure = (e: unknown): Trouble =>
  e instanceof FileError ? { code: e.code, detail: e.detail } : { code: 'unknown', detail: String(e) }

export function FileSheet({ files }: { files?: File[] }) {
  const store = useStore()
  const { lang, data } = useApp()
  const t = TEXT[lang]
  const f = format[lang]
  const [work, setWork] = useState<Work>({ at: 'start' })
  /** Counts the files opened here; an older one that finishes late is ignored. */
  const turn = useRef(0)
  const open = useRef<Opened | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const finish = useCallback(
    async (opened: Opened, answers: Answers) => {
      const id = turn.current
      const { name } = opened.inspection
      setWork({ at: 'reading', name, share: 1 })
      try {
        const [built, { sketchOf }] = await Promise.all([opened.build(answers), import('../stage/pictures.ts')])
        if (turn.current !== id) return
        // Nothing to check usually means that a column was not recognised, so ask before giving up.
        if (!built.items.checks.length && !answers.map) return setWork({ at: 'failed', name, error: { code: 'noChecks', detail: '' }, opened })
        built.items.title = name
        open.current = null
        store.useFile({ opened, answers, built }, sketchOf(built.items))
      } catch (e) {
        if (turn.current === id) setWork({ at: 'failed', name, error: failure(e), opened })
      }
    },
    [store],
  )

  const read = useCallback(
    async (list: File[]) => {
      if (!list.length) return
      const id = ++turn.current
      const name = list.length > 1 ? `${list[0].name} + ${list.length - 1}` : list[0].name
      open.current?.close()
      open.current = null
      setWork({ at: 'reading', name, share: 0 })
      try {
        const { openFiles } = await import('../file/index.ts')
        const opened = await openFiles(list, (share) => turn.current === id && setWork({ at: 'reading', name, share }))
        if (turn.current !== id) return opened.close()
        open.current = opened
        if (opened.inspection.questions.length) setWork({ at: 'asking', opened })
        else await finish(opened, {})
      } catch (e) {
        if (turn.current === id) setWork({ at: 'failed', name, error: failure(e) })
      }
    },
    [finish],
  )

  useEffect(() => {
    if (files) void read(files)
  }, [files, read])
  // Closing the sheet stops the reading, unless the app already shows the file.
  useEffect(
    () => () => {
      turn.current++
      open.current?.close()
    },
    [],
  )

  const sample = async (file: string) => {
    const name = file
    setWork({ at: 'reading', name, share: 0 })
    try {
      const answer = await fetch(`${import.meta.env.BASE_URL}samples/${file}`)
      if (!answer.ok) throw new Error(String(answer.status))
      await read([new File([await answer.blob()], name)])
    } catch (e) {
      setWork({ at: 'failed', name, error: failure(e) })
    }
  }

  const own = data?.items.source === 'file' ? store.file : null
  const pick = (label: string) => (
    <p className="pick">
      <button type="button" className="solid" onClick={() => input.current!.click()}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept=".csv,.tsv,.txt,.xlsx,.xlsm,.zip,.gz,.xes"
        onChange={(e) => {
          void read([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    </p>
  )

  return (
    <Sheet title={own && work.at === 'start' ? own.opened.inspection.name : t.title}>
      {work.at === 'reading' ? (
        <div className="reading-file" role="status">
          <p className="lead">
            {t.reading}: {work.name}
          </p>
          <progress value={work.share} max={1} aria-label={t.reading} />
          <p className="note">{t.stays}</p>
        </div>
      ) : work.at === 'asking' ? (
        <Questions key={work.opened.inspection.name} opened={work.opened} lang={lang} onDone={(a) => void finish(work.opened, a)} />
      ) : work.at === 'failed' ? (
        <>
          <p className="lead" role="alert">
            {errorText(work.error, lang)}
          </p>
          <p className="note">{work.name}</p>
          {work.opened && <Columns opened={work.opened} answers={{}} lang={lang} open onDone={(a) => void finish(work.opened!, a)} />}
          {pick(t.other)}
        </>
      ) : own ? (
        <>
          <p className="lead">{t.found(f.int(own.built.items.n), f.int(own.built.rows), kindName(own.answers.kind ?? own.opened.inspection.kind, lang))}</p>
          {own.built.notes.length > 0 && (
            <ul className="notes">
              {own.built.notes.map((n, k) => (
                <li key={k}>{noteText(n, own.built.items.checks, lang)}</li>
              ))}
            </ul>
          )}
          <h3>{t.columns}</h3>
          <dl className="columns">
            {own.built.understood.map((u) => (
              <div key={u.field}>
                <dt>{fieldName(u.field, lang)}</dt>
                <dd>{u.from}</dd>
              </div>
            ))}
          </dl>
          <Columns opened={own.opened} answers={own.answers} lang={lang} onDone={(a) => void finish(own.opened, a)} />
          <p className="pick">
            <button type="button" className="solid" onClick={() => store.use(null)}>
              {t.back}
            </button>
            <button type="button" className="plain" onClick={() => input.current!.click()}>
              {t.other}
            </button>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                void read([...(e.target.files ?? [])])
                e.target.value = ''
              }}
            />
          </p>
        </>
      ) : (
        <>
          <p className="lead">
            <span className="mouse">{t.lead}</span>
            <span className="touch">{t.leadTouch}</span> {t.safe}
          </p>
          {pick(t.choose)}
          <p className="note mouse">{t.paste}</p>
          <h3>{t.kinds}</h3>
          <ul className="samples">
            {SAMPLES.map((s) => (
              <li key={s.file}>
                <p>
                  <b>{kindName(s.kind, lang)}</b>
                  <br />
                  {s.text[lang === 'de' ? 1 : 0]}
                </p>
                <button type="button" onClick={() => void sample(s.file)}>
                  {t.sample}
                </button>
              </li>
            ))}
          </ul>
          <p className="note">{t.titles}</p>
          <p className="note">{t.source}</p>
        </>
      )}
    </Sheet>
  )
}

/** What the app could not find out alone, best guess first. */
function Questions({ opened, lang, onDone }: { opened: Opened; lang: Lang; onDone(a: Answers): void }) {
  const { questions, name } = opened.inspection
  const [chosen, setChosen] = useState<Record<string, string>>(() => Object.fromEntries(questions.map((q) => [q.about, q.options[0]?.value ?? ''])))
  const send = (e: FormEvent) => {
    e.preventDefault()
    const { kind, dateOrder, ...rest } = chosen
    onDone({ chosen: rest, ...(kind ? { kind: kind as FileKind } : {}), ...(dateOrder ? { dateOrder: dateOrder as 'dmy' | 'mdy' } : {}) })
  }
  return (
    <form className="questions" onSubmit={send}>
      <p className="note">{name}</p>
      {questions.map((q) => {
        const { ask, options } = askColumn(q, lang)
        return (
          <fieldset key={q.about}>
            <legend>{ask}</legend>
            {options.map((o) => (
              <label key={o.value}>
                <input type="radio" name={q.about} value={o.value} checked={chosen[q.about] === o.value} onChange={() => setChosen({ ...chosen, [q.about]: o.value })} />
                <span>
                  {o.label}
                  {o.small && <small>{o.small}</small>}
                </span>
              </label>
            ))}
          </fieldset>
        )
      })}
      <p className="pick">
        <button type="submit" className="solid">
          {TEXT[lang].go}
        </button>
      </p>
    </form>
  )
}

/** All columns by hand, for the rare file that was read wrongly. */
function Columns({ opened, answers, lang, open, onDone }: { opened: Opened; answers: Answers; lang: Lang; open?: boolean; onDone(a: Answers): void }) {
  const t = TEXT[lang]
  const { columns, map: guess }: Inspection = opened.inspection
  const [kind, setKind] = useState<FileKind>(answers.kind ?? opened.inspection.kind)
  const [map, setMap] = useState<ColumnMap>(() => {
    const m = { ...(answers.map ?? guess) }
    for (const [field, value] of Object.entries(answers.chosen ?? {})) {
      if (value === '') delete m[field as Field]
      else m[field as Field] = +value
    }
    return m
  })
  const change = (field: Field, value: string) => {
    const m = { ...map }
    if (value === '') delete m[field]
    else m[field] = +value
    setMap(m)
  }
  return (
    <details open={open}>
      <summary>{t.wrong}</summary>
      <form
        className="mapping"
        onSubmit={(e) => {
          e.preventDefault()
          onDone({ kind, map, ...(answers.dateOrder ? { dateOrder: answers.dateOrder } : {}) })
        }}
      >
        <label>
          <span>{t.kind}</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as FileKind)}>
            {(Object.keys(KINDS) as FileKind[]).map((k) => (
              <option key={k} value={k}>
                {KINDS[k].row[lang === 'de' ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        {COLUMNS[kind].map((field) => (
          <label key={field}>
            <span>{fieldName(field, lang)}</span>
            <select value={map[field] ?? ''} onChange={(e) => change(field, e.target.value)}>
              <option value="">{t.none}</option>
              {columns.map((c, k) => (
                <option key={k} value={k}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button type="submit" className="solid">
          {t.again}
        </button>
      </form>
    </details>
  )
}

/** Files may be dropped anywhere, and a table copied in Excel can simply be pasted. */
export function Drop() {
  const store = useStore()
  const { lang } = useApp()
  const [over, setOver] = useState(false)
  useEffect(() => {
    let depth = 0
    const has = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files')
    const enter = (e: DragEvent) => {
      if (!has(e)) return
      e.preventDefault()
      depth++
      setOver(true)
    }
    const move = (e: DragEvent) => has(e) && e.preventDefault()
    const leave = (e: DragEvent) => {
      if (has(e) && --depth <= 0) setOver(false)
    }
    const drop = (e: DragEvent) => {
      if (!has(e)) return
      e.preventDefault()
      depth = 0
      setOver(false)
      const files = [...(e.dataTransfer?.files ?? [])]
      if (files.length) store.open({ kind: 'file', files })
    }
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((x) => !x.type.startsWith('image/'))
      const text = e.clipboardData?.getData('text/plain') ?? ''
      // A table: at least three rows, all with the same number of tabs.
      const rows = text.trimEnd().split(/\r?\n/)
      const wide = rows[0].split('\t').length
      const table = rows.length >= 3 && wide >= 3 && rows.slice(0, 20).every((x) => x.split('\t').length === wide)
      if (!files.length && !table) return
      e.preventDefault()
      store.open({ kind: 'file', files: files.length ? files : [new File([text], lang === 'de' ? 'Eingefügte Tabelle' : 'Pasted table', { type: 'text/tab-separated-values' })] })
    }
    addEventListener('dragenter', enter)
    addEventListener('dragover', move)
    addEventListener('dragleave', leave)
    addEventListener('drop', drop)
    addEventListener('paste', paste)
    return () => {
      removeEventListener('dragenter', enter)
      removeEventListener('dragover', move)
      removeEventListener('dragleave', leave)
      removeEventListener('drop', drop)
      removeEventListener('paste', paste)
    }
  }, [store, lang])
  return over ? (
    <div className="drop" aria-hidden="true">
      <p>
        <b>{TEXT[lang].drop}</b>
        {TEXT[lang].stays}
      </p>
    </div>
  ) : null
}
