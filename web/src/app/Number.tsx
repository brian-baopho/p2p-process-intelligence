// Where a number comes from: first in words, then a few of the real items behind it, and for those
// who want to know exactly the SQL, the DAX and the SAP fields. The SQL is run against the database
// in the tests and returns the same number.

import { useEffect, useMemo, useState } from 'react'
import { sample, trace } from '../answer/trace.ts'
import { dateOf } from '../answer/facts.ts'
import { itemParts, NEVER } from '../data/items.ts'
import { rowsOf, type Query } from '../engine/query.ts'
import { toDax, toSql } from '../engine/sql.ts'
import { named } from '../text/names.ts'
import { ui } from '../text/ui.ts'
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

export function NumberSheet({ text, query }: { text: string; query: Query }) {
  const store = useStore()
  const { lang, have, data } = useApp()
  const c = store.ctx()!
  const de = lang === 'de'
  const { items } = c
  const [seed, setSeed] = useState(1)
  useEffect(() => void store.need(['paths', 'times', 'steps']), [store])
  const t = useMemo(() => trace(c, query), [c.items, query, lang]) // eslint-disable-line
  const mask = useMemo(() => rowsOf(items, query), [items, query])
  const rows = useMemo(() => (have.has('steps') ? sample(mask, 6, seed) : []), [mask, seed, have])
  const day = (i: number, m: 'po' | 'goods' | 'booked' | 'paid') => {
    const v = items.times?.[m][i] ?? NEVER
    return v === NEVER ? '' : c.f.dateShort(dateOf(items, Math.floor(v / 1440)))
  }
  const own = data?.items.source === 'file'
  return (
    <Sheet title={<span className="big">{text}</span>}>
      <p className="lead">{named(t.says, lang)}</p>
      <p>{t.means}</p>
      <h3>{ui('rows', lang)}</h3>
      <div className="scroll" tabIndex={0} role="region" aria-label={ui('rows', lang)}>
        <table>
          <thead>
            <tr>
              {(de ? ['Bestellung und Position', 'Lieferant', 'Bestellt', 'Geliefert', 'Rechnung gebucht', 'Bezahlt'] : ['Order and item', 'Vendor', 'Ordered', 'Delivered', 'Invoice booked', 'Paid']).map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => {
              const { order, no } = itemParts(items, i)
              return (
                <tr key={i}>
                  <th scope="row">
                    {order}
                    {no && ` / ${no}`}
                  </th>
                  <td>{items.dims.vendor.names[items.dims.vendor.of[i]].replace('vendorID_', '')}</td>
                  <td>{day(i, 'po')}</td>
                  <td>{day(i, 'goods')}</td>
                  <td>{day(i, 'booked')}</td>
                  <td>{day(i, 'paid')}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 0 && (
        <button type="button" className="plain" onClick={() => setSeed(seed + 1)}>
          {ui('moreRows', lang)}
        </button>
      )}
      <h3>{ui('how', lang)}</h3>
      {t.count && (
        <p>
          {t.count}
          {query.stat === 'share' && <> = {text}</>}
        </p>
      )}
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
