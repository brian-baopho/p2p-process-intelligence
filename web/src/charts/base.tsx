import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react'
import { useApp } from '../state.tsx'

/** Width of an element, kept up to date. */
export function useWidth<T extends HTMLElement>(fallback = 640): [(el: T | null) => void, number] {
  const [width, setWidth] = useState(fallback)
  const watch = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: T | null) => {
    watch.current?.disconnect()
    if (!el) return
    setWidth(Math.round(el.clientWidth))
    watch.current = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    watch.current.observe(el)
  }, [])
  return [ref, width]
}

export function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query)
    const change = () => setReduced(m.matches)
    m.addEventListener('change', change)
    return () => m.removeEventListener('change', change)
  }, [])
  return reduced
}

export interface TableData {
  head: string[]
  rows: (string | number)[][]
}

/** Heading, optional note, the chart, and the same data as a table on request. */
export function Figure({
  title,
  note,
  table,
  level = 3,
  children,
  id,
}: {
  title: string
  note?: ReactNode
  table?: TableData
  level?: 2 | 3
  children: ReactNode
  id?: string
}) {
  const { t } = useApp()
  const [asTable, setAsTable] = useState(false)
  const H = `h${level}` as 'h2' | 'h3'
  const own = useId()
  const head = id ?? own
  return (
    <section className="figure">
      <div className="figure-head">
        <H id={head}>{title}</H>
        {table && (
          <button type="button" className="quiet" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
            {asTable ? t.ui.showChart : t.ui.showTable}
          </button>
        )}
      </div>
      {note && <p className="note">{note}</p>}
      {asTable && table ? <DataTable data={table} label={title} /> : children}
    </section>
  )
}

export function DataTable({ data, label }: { data: TableData; label: string }) {
  return (
    <div className="scroll-x" tabIndex={0} role="region" aria-label={label}>
      <table className="data">
        <thead>
          <tr>
            {data.head.map((h, i) => (
              <th key={i} scope="col" className={i ? 'num' : ''}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (j ? <td key={j} className="num">{c}</td> : <th key={j} scope="row">{c}</th>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export interface Tip {
  x: number
  y: number
  text: ReactNode
}
export function Tooltip({ tip, width }: { tip: Tip | null; width: number }) {
  if (!tip) return null
  const side = tip.x > width * 0.62 ? 'left' : 'right'
  return (
    <div className={`tip ${side}`} style={{ left: tip.x, top: tip.y }} role="presentation">
      {tip.text}
    </div>
  )
}
