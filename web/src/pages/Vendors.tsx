import { useEffect, useMemo, useRef, useState } from 'react'
import { Figure } from '../charts/base.tsx'
import { Pareto, Scatter } from '../charts/simple.tsx'
import { riskPoints } from '../core/kpi.ts'
import type { VendorRisk } from '../core/types.ts'
import { useApp } from '../state.tsx'
import { CopyButton, framed } from '../ui/parts.tsx'

const FIRST = 10

export function Vendors() {
  const { d, t, f, vendor, go } = useApp()
  const u = t.ui.vendors
  const [query, setQuery] = useState('')
  const [more, setMore] = useState(false)
  const m = d.metrics
  const w = d.settings.weights
  // Start with the vendor the headline is about.
  const picked = d.risk.find((v) => v.vendor_id === (vendor ?? m.invoice_before_po_vendors.top_vendor)) ?? d.risk[0]
  const p = m.vendor_pareto
  const e = m.invoice_before_po_vendors
  const found = useMemo(() => d.risk.filter((v) => v.vendor_id.toLowerCase().includes(query.trim().toLowerCase())), [d, query])
  const list = found.slice(0, more || query ? 50 : FIRST)
  const pick = (id: string) => go({ page: 'vendors', vendor: id })

  if (!d.risk.length && !d.pareto.cumulative_share.length)
    return (
      <div className="wrap">
        <header className="page-head">
          <h1>{u.titleNone}</h1>
          <p className="lead">{u.none(f.n(d.settings.vendor_min_items))}</p>
        </header>
      </div>
    )

  const csv = () => {
    const head = ['vendor_id', 'risk_rank', 'risk_score', 'n_items', 'after_the_fact_rate', 'rework_rate', 'payment_block_rate'] as const
    const lines = [head.join(','), ...d.risk.map((v) => head.map((h) => (typeof v[h] === 'string' ? `"${String(v[h]).replaceAll('"', '""').replace(/^[=+\-@]/, "'$&")}"` : v[h])).join(','))]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
    a.download = 'vendor-watchlist.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="wrap">
      <header className="page-head">
        <h1>{e.top_vendor && e.top_vendor_share ? u.title(f.pct(e.top_vendor_share, 0)) : u.titlePlain}</h1>
        <p className="lead">{u.lead}</p>
      </header>

      {d.risk.length > 0 ? (
        <section className="watch" id="watchlist">
          <div className="figure">
            <div className="figure-head">
              <h2>{u.watchlist}</h2>
              {!framed && (
                <button type="button" className="quiet" onClick={csv}>
                  {u.csv}
                </button>
              )}
            </div>
            <p className="note">{u.score(f.n(w.after_the_fact), f.n(w.rework), f.n(w.payment_block), f.n(d.settings.vendor_min_items))}</p>
            <div className="watch-tools">
              <input type="search" placeholder={u.search} aria-label={u.search} value={query} onChange={(x) => setQuery(x.target.value)} />
              <ul className="legend">
                {(['invoice', 'rework', 'payment'] as const).map((s, i) => (
                  <li key={s}>
                    <i className="swatch" style={{ background: `var(--c-${s})` }} />
                    {[u.early, u.rework, u.block][i]}
                  </li>
                ))}
              </ul>
            </div>
            {list.length === 0 ? (
              <p className="empty">{u.notFound(f.n(d.settings.vendor_min_items))}</p>
            ) : (
              <ol className="vendors">
                {list.map((v) => {
                  const pt = riskPoints(v, w)
                  return (
                    <li key={v.vendor_id}>
                      <button type="button" aria-pressed={picked?.vendor_id === v.vendor_id} onClick={() => pick(v.vendor_id)}>
                        <span className="rank">{v.risk_rank}</span>
                        <span className="vid">{v.vendor_id}</span>
                        <span className="points" role="img" aria-label={u.points(f.dec(pt.after_the_fact, 0), f.dec(pt.rework, 0), f.dec(pt.payment_block, 0))}>
                          <i style={{ width: `${pt.after_the_fact}%`, background: 'var(--c-invoice)' }} />
                          <i style={{ width: `${pt.rework}%`, background: 'var(--c-rework)' }} />
                          <i style={{ width: `${pt.payment_block}%`, background: 'var(--c-payment)' }} />
                        </span>
                        <b>{f.dec(v.risk_score, 0)}</b>
                      </button>
                    </li>
                  )
                })}
              </ol>
            )}
            {!query && d.risk.length > FIRST && (
              <button type="button" className="quiet" onClick={() => setMore(!more)}>
                {more ? u.fewer : u.more}
              </button>
            )}
          </div>
          {picked && <Detail v={picked} />}
        </section>
      ) : (
        <p className="callout">{u.none(f.n(d.settings.vendor_min_items))}</p>
      )}

      <div className="two">
        {d.risk.length > 0 && (
          <Figure level={2} title={u.scatterTitle} note={u.scatterNote}>
            <Scatter
              dots={[...d.risk]
                .sort((a, b) => b.n_items - a.n_items)
                .map((v) => ({
                  key: v.vendor_id,
                  x: v.after_the_fact_rate,
                  y: v.rework_rate,
                  r: Math.max(4, Math.min(22, Math.sqrt(v.n_items) / 5)),
                  hot: v.risk_rank <= FIRST,
                  tip: (
                    <>
                      <b>{v.vendor_id}</b> {u.dot(f.pct(v.after_the_fact_rate, 0), f.pct(v.rework_rate, 0), f.n(v.n_items))}
                    </>
                  ),
                }))}
              picked={picked?.vendor_id ?? null}
              onPick={pick}
              xLabel={u.xAxis}
              yLabel={u.yAxis}
              format={(v) => f.pct(v, 0)}
              label={u.scatterLabel(f.n(d.risk.length))}
              name={(k) => k}
            />
          </Figure>
        )}
        {p.n_class_a > 0 && (
          <Figure level={2} title={u.paretoTitle(f.n(p.n_class_a), f.n(p.n_vendors), f.pct(p.class_a_value_share, 0))} note={u.paretoNote}>
            <Pareto
              values={d.pareto.cumulative_share}
              marks={[{ at: p.n_class_a, label: u.classA(f.n(p.n_class_a)) }]}
              label={u.paretoLabel}
              xLabel={u.paretoAxis}
              format={(v) => f.pct(v, 0)}
              tip={(i) => u.paretoTip(f.n(i + 1), f.pct(d.pareto.cumulative_share[i], 0))}
            />
          </Figure>
        )}
      </div>
    </div>
  )
}

function Detail({ v }: { v: VendorRisk }) {
  const { d, t, f } = useApp()
  const u = t.ui.vendors
  const card = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useEffect(() => {
    // On a phone the details sit below the list, so bring them into view after a choice.
    if (!first.current && matchMedia('(max-width: 900px)').matches) card.current?.scrollIntoView({ block: 'start' })
    first.current = false
  }, [v.vendor_id])
  const o = d.metrics.overview
  const signals = [
    { k: 'early', name: u.early, v: v.after_the_fact_rate, avg: o.invoice_before_po_rate, c: 'invoice', ask: u.askEarly },
    { k: 'rework', name: u.rework, v: v.rework_rate, avg: o.rework_rate, c: 'rework', ask: u.askRework },
    { k: 'block', name: u.block, v: v.payment_block_rate, avg: d.risk.reduce((a, r) => a + r.payment_block_rate * r.n_invoiced_items, 0) / d.risk.reduce((a, r) => a + r.n_invoiced_items, 0), c: 'payment', ask: u.askBlock },
  ]
  const asks = signals.filter((s) => s.v > (s.avg ?? 0)).sort((a, b) => b.v - (b.avg ?? 0) - (a.v - (a.avg ?? 0)))
  const brief = () =>
    [u.briefTitle(v.vendor_id), '', u.briefRank(f.n(v.risk_rank), f.n(d.risk.length), f.dec(v.risk_score, 0)), ...signals.map((s) => `- ${s.name}: ${f.pct(s.v)} (${u.average(f.pct(s.avg))})`), '', `${u.questions}:`, ...(asks.length ? asks : signals.slice(0, 1)).map((s) => `- ${s.ask}`), '', u.caveat, t.ui.briefing.memoSource(d.name)].join('\n')
  return (
    <div className="detail" ref={card} aria-live="polite">
      <h3>{v.vendor_id}</h3>
      <p>{u.briefRank(f.n(v.risk_rank), f.n(d.risk.length), f.dec(v.risk_score, 0))} {u.itemsOf(f.n(v.n_items))}</p>
      <ul className="signals">
        {signals.map((s) => (
          <li key={s.k}>
            <span>{s.name}</span>
            <b>{f.pct(s.v)}</b>
            <span className="track" aria-hidden="true">
              <i style={{ width: `${s.v * 100}%`, background: `var(--c-${s.c})` }} />
              {s.avg !== null && <em style={{ left: `${s.avg * 100}%` }} />}
            </span>
            <small>{u.average(f.pct(s.avg))}</small>
          </li>
        ))}
      </ul>
      <h4>{u.questions}</h4>
      <ul className="plain">
        {(asks.length ? asks : signals.slice(0, 1)).map((s) => (
          <li key={s.k}>{s.ask}</li>
        ))}
      </ul>
      <CopyButton className="button primary" label={u.copyBrief} text={brief} />
      <p className="note">{u.caveat}</p>
    </div>
  )
}
