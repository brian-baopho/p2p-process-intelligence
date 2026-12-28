// Where a number comes from: first in words, then a few of the real items behind it with what
// shows it, and for those who want to know exactly the SQL, the DAX and the SAP fields. The tests
// run such SQL in a database and compare the results with the app.

import { useEffect, useMemo, useState } from 'react'
import { fixName } from '../answer/causes.ts'
import { dateOf } from '../answer/facts.ts'
import { evidence, sample, trace } from '../answer/trace.ts'
import { itemParts, NEVER } from '../data/items.ts'
import { rowsOf, type Measure, type Query } from '../engine/query.ts'
import { recountSql, toDax, toSql } from '../engine/sql.ts'
import { whatIf, type Fix } from '../engine/whatif.ts'
import { named } from '../text/names.ts'
import { ui } from '../text/ui.ts'
import { Steps } from './Item.tsx'
import { Sheet } from './Sheet.tsx'
import { useApp, useStore } from './store.ts'

export function Code({ text, label }: { text: string; label: string }) {
  const { lang } = useApp()
  const [copied, setCopied] = useState(false)
  return (
    <figure className="code">
      <figcaption>
        {label}
        <button
          type="button"
          className="plain"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => setCopied(true))
            setTimeout(() => setCopied(false), 2000)
          }}
        >
          {ui(copied ? 'copied' : 'copy', lang)}
        </button>
      </figcaption>
      <pre tabIndex={0}>{text}</pre>
    </figure>
  )
}

/** Whoever has opened the query once sees it at the next number, too. */
let curious = false

/** A few real items, each with what shows it. Opened, a row tells the whole story of that item. */
function Rows({ mask, measure }: { mask: Uint8Array; measure: Measure }) {
  const store = useStore()
  const { have } = useApp()
  const c = store.whole()!
  const { items, lang, f } = c
  const de = lang === 'de'
  const [seed, setSeed] = useState(1)
  useEffect(() => void store.need(['paths', 'times', 'steps']), [store])
  const rows = useMemo(() => (have.has('steps') && have.has('paths') ? sample(mask, 5, seed) : []), [mask, seed, have])
  if (!rows.length) return null
  return (
    <>
      <h3>{ui('rows', lang)}</h3>
      <ul className="rows">
        {rows.map((i) => {
          const { order, no } = itemParts(items, i)
          const po = items.times?.po[i] ?? NEVER
          const vendor = items.dims.vendor.names[items.dims.vendor.of[i]]
          const when = po === NEVER ? '' : de ? `bestellt am ${f.dateShort(dateOf(items, Math.floor(po / 1440)))}` : `ordered on ${f.dateShort(dateOf(items, Math.floor(po / 1440)))}`
          return (
            <li key={i}>
              <details>
                <summary>
                  <b>
                    {order}
                    {no && ` / ${no}`}
                    <small>{[vendor && named(vendor, lang), when].filter(Boolean).join(', ')}</small>
                  </b>
                  <span>
                    {evidence(c, measure, i).map((x) => (
                      <span key={x}>{x}</span>
                    ))}
                  </span>
                </summary>
                <Steps i={i} />
              </details>
            </li>
          )
        })}
      </ul>
      <button type="button" className="plain" onClick={() => setSeed(seed + 1)}>
        {ui('moreRows', lang)}
      </button>
    </>
  )
}

export function NumberSheet({ text, query }: { text: string; query: Query }) {
  const store = useStore()
  const { lang, data } = useApp()
  const c = store.whole()!
  const de = lang === 'de'
  const { items } = c
  const t = useMemo(() => trace(c, query), [c.items, query, lang]) // eslint-disable-line
  const mask = useMemo(() => rowsOf(items, query), [items, query])
  const own = data?.items.source === 'file'
  return (
    <Sheet title={<span className="big">{text}</span>}>
      <p className="lead">{named(t.says, lang)}</p>
      <p>{t.means}</p>
      {t.count && (
        <p className="sum">
          {t.count}
          {query.stat === 'share' && <> = {text}</>}
        </p>
      )}
      <Rows mask={mask} measure={query.stat === 'base' ? 'items' : query.measure} />
      <h3>{ui('how', lang)}</h3>
      <details open={curious} onToggle={(e) => (curious = e.currentTarget.open)}>
        <summary>{ui('sql', lang)}</summary>
        <Code label="SQL" text={toSql(query)} />
        <p className="note">
          {own
            ? de
              ? 'So hieße die Abfrage in einer Datenbank. Bei Ihrer Datei zählt der Browser nach derselben Regel.'
              : 'This is the query for a database. For your file, the browser counts by the same rule.'
            : de
              ? 'Automatische Tests führen solche Abfragen in DuckDB aus und vergleichen sie mit den Zahlen der App.'
              : 'Automated tests run queries like this one in DuckDB and compare them with the numbers in the app.'}{' '}
          <a href={t.source.url}>{de ? 'Definition im Repository' : 'Definition in the repository'}</a>
        </p>
      </details>
      <details>
        <summary>{ui('dax', lang)}</summary>
        <Code label="DAX" text={toDax(query)} />
      </details>
      <details>
        <summary>{ui('sapTables', lang)}</summary>
        <dl className="fields">
          {t.sap.map(([table, what]) => (
            <div key={table}>
              <dt>{table}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
        {!own && <p className="note">{de ? 'Die Quelle der Daten nennt kein System. In SAP stünden dieselben Angaben hier.' : 'The source of the data names no system. In SAP, the same facts would be found here.'}</p>}
      </details>
    </Sheet>
  )
}

/** The same for a number that only exists after a change: what was assumed, and what was left out. */
export function RecountSheet({ text, fixes }: { text: string; fixes: Fix[] }) {
  const store = useStore()
  const { lang, data, lens } = useApp()
  const c = store.ctx()!
  const { items, f } = c
  const de = lang === 'de'
  const o = useMemo(() => whatIf(items, fixes), [items, fixes])
  /** The same items by their numbers in the whole data. */
  const moved = useMemo(() => {
    if (!c.index) return o.moved
    const all = new Uint8Array(data!.items.n)
    c.index.forEach((i, k) => (all[i] = o.moved[k]))
    return all
  }, [o]) // eslint-disable-line
  const own = data?.items.source === 'file'
  const lines: [string, string][] = [
    [de ? 'Positionen mit einem Problem heute' : 'Items with a problem today', f.int(o.before)],
    ...(fixes.length > 1 ? fixes.map((x, k): [string, string] => [fixName(c, x).title, `−${f.int(o.alone[k])}`]) : []),
    ...(fixes.length > 1 && o.together ? ([[de ? 'Positionen mit mehreren Problemen, die nur alle Änderungen zusammen lösen' : 'Items with several problems that only all changes together can solve', `−${f.int(o.together)}`]] as [string, string][]) : []),
    ...(fixes.length > 1 ? [] : ([[named(fixName(c, fixes[0]).title, lang), `−${f.int(o.back)}`]] as [string, string][])),
    [de ? 'Positionen, die dann noch ein Problem hätten' : 'Items that would still have a problem', f.int(o.after)],
  ]
  return (
    <Sheet title={<span className="big">{text}</span>}>
      <p className="lead">
        {de
          ? `${f.int(o.back)} von ${f.int(o.before)} Positionen hätten kein Problem mehr, wenn ${fixes.length === 1 ? 'diese Änderung' : `alle ${f.word(fixes.length)} Änderungen`} in jedem Fall ${fixes.length === 1 ? 'wirkt' : 'wirken'}.`
          : `${f.int(o.back)} of ${f.int(o.before)} items would have no problem left if ${fixes.length === 1 ? 'this change works' : `all ${f.word(fixes.length)} changes work`} in every case.`}
      </p>
      <p>
        {de
          ? 'Das ist eine Annahme, keine Vorhersage: Die App nimmt jeder betroffenen Position ihr Problem weg und zählt danach alle neu.'
          : 'That is an assumption, not a forecast: the app takes the problem away from every item concerned and then counts all of them again.'}
      </p>
      <table className="sums">
        <tbody>
          {lines.map(([what, n], k) => (
            <tr key={k}>
              <th scope="row">{what}</th>
              <td>{n}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Rows mask={moved} measure="problem" />
      <h3>{ui('how', lang)}</h3>
      <details open={curious} onToggle={(e) => (curious = e.currentTarget.open)}>
        <summary>{ui('sql', lang)}</summary>
        <Code label="SQL" text={recountSql(fixes, lens)} />
        <p className="note">
          {own
            ? de
              ? 'So hieße die Abfrage in einer Datenbank. Bei Ihrer Datei zählt der Browser nach derselben Regel.'
              : 'This is the query for a database. For your file, the browser counts by the same rule.'
            : de
              ? 'Automatische Tests führen solche Abfragen in DuckDB aus und vergleichen sie mit den Zahlen der App.'
              : 'Automated tests run queries like this one in DuckDB and compare them with the numbers in the app.'}
        </p>
      </details>
    </Sheet>
  )
}
