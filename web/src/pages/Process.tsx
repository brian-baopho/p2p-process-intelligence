import { useMemo, useState } from 'react'
import { Figure } from '../charts/base.tsx'
import { type MapMode, ProcessMap } from '../charts/ProcessMap.tsx'
import { Bars, type Bin, Histogram } from '../charts/simple.tsx'
import { stageOf } from '../core/graph.ts'
import { slowestHandovers, steps } from '../core/kpi.ts'
import type { StageOrRework } from '../core/types.ts'
import { activityName, flowName } from '../i18n/names.ts'
import { useApp } from '../state.tsx'
import { Segmented, Slider } from '../ui/parts.tsx'

const BIN = 10
const LAST = 240

export function Process() {
  const { d, t, f, lang } = useApp()
  const u = t.ui.process
  const total = useMemo(() => new Set(d.dfg.flatMap((e) => [e.from_activity, e.to_activity]).filter((a) => !a.startsWith('('))).size, [d])
  const [n, setN] = useState(Math.min(9, total))
  const [mode, setMode] = useState<MapMode>('often')
  const [rank, setRank] = useState<number | null>(null)
  const [more, setMore] = useState(false)
  const path = d.variants.find((v) => v.variant_rank === rank) ?? null
  const name = (a: string) => activityName(a, lang)
  const o = d.metrics.overview
  const v = d.metrics.variants
  const min = Math.min(3, total)
  const shown = Math.max(min, Math.min(n, total))

  const bins = useMemo<Bin[]>(() => {
    const out: Bin[] = Array.from({ length: LAST / BIN }, (_, i) => ({ from: i * BIN, to: (i + 1) * BIN, n: 0 }))
    for (const r of d.days) out[Math.min(out.length - 1, Math.floor(r.day / BIN))].n += r.n
    return out
  }, [d])
  const binName = (b: Bin) => (b.to === LAST ? u.orMore(f.n(b.from)) : u.days(f.n(b.from), f.n(b.to - 1)))
  const slow = slowestHandovers(d.dfg, 6)
  const blocks = d.metrics.payment_blocks.filter((b) => b.blocked_share)
  const stages: StageOrRework[] = ['requisition', 'order', 'receipt', 'invoice', 'payment', 'rework']
  const used = stages.filter((s) => Object.keys(d.catalog).some((a) => stageOf(d, a) === s))

  return (
    <div className="wrap">
      <header className="page-head">
        <h1>{u.title(f.n(v.n_variants))}</h1>
        <p className="lead">{u.lead(f.n(v.variants_for_80pct), f.pct(v.top_variant_share))}</p>
      </header>

      <section className="map-layout" id="map">
        <div className="map-main">
          <div className="map-tools">
            <Segmented
              label={u.mode}
              hideLabel
              value={mode}
              onChange={setMode}
              options={[
                { value: 'often', label: u.often },
                { value: 'long', label: u.long },
              ]}
            />
            {total > 3 && <Slider label={u.detail} value={shown} min={min} max={total} text={u.stepsOf(f.n(shown), f.n(total))} onChange={setN} />}
          </div>
          <ProcessMap d={d} nSteps={shown} mode={mode} path={path} />
          <ul className="legend">
            {used.map((s) => (
              <li key={s}>
                <i className="swatch" style={{ background: `var(--c-${s})` }} />
                {t.stage[s]}
              </li>
            ))}
          </ul>
        </div>
        <aside className="paths" aria-labelledby="paths-title">
          <h2 id="paths-title">{u.paths}</h2>
          <p className="note">{u.pathsHint}</p>
          <ol>
            {d.variants.slice(0, more ? 20 : 6).map((x) => {
              const s = steps(x.variant)
              return (
                <li key={x.variant_rank}>
                  <button type="button" aria-pressed={rank === x.variant_rank} onClick={() => setRank(rank === x.variant_rank ? null : x.variant_rank)}>
                    <span className="path-share">{f.pct(x.share_of_items)}</span>
                    <span className="chips" aria-hidden="true">
                      {s.map((a, i) => (
                        <i key={i} style={{ background: `var(--c-${stageOf(d, a)})` }} />
                      ))}
                    </span>
                    <span className="path-steps">{s.map(name).join(', ')}</span>
                    {x.avg_days_po_to_payment !== null && <small>{u.pathDays(f.days(Math.round(x.avg_days_po_to_payment)))}</small>}
                  </button>
                </li>
              )
            })}
          </ol>
          {d.variants.length > 6 && (
            <button type="button" className="quiet" onClick={() => setMore(!more)}>
              {more ? u.fewerPaths : u.morePaths}
            </button>
          )}
        </aside>
      </section>

      <div className="two">
        {slow.length > 0 && (
          <Figure level={2} title={u.slowTitle} note={u.slowNote} table={{ head: [u.handover, u.medianDays, t.metric.items], rows: slow.map((e) => [`${name(e.from_activity)} / ${name(e.to_activity)}`, f.dec(e.median_days), f.n(e.n_items)]) }}>
            <Bars rows={slow.map((e) => ({ key: `${e.from_activity}${e.to_activity}`, label: name(e.to_activity), sub: u.after(name(e.from_activity)), value: e.median_days, text: f.days(e.median_days) }))} />
          </Figure>
        )}
        {o.n_completed > 0 && o.median_days_po_to_payment !== null && (
          <Figure level={2} title={u.histTitle(f.n(o.median_days_po_to_payment))} note={u.histNote} table={{ head: [u.duration, t.metric.items], rows: bins.map((b) => [binName(b), f.n(b.n)]) }}>
            <Histogram
              bins={bins}
              xLabel={u.histAxis}
              label={u.histTitle(f.n(o.median_days_po_to_payment))}
              marks={[
                { at: o.median_days_po_to_payment, label: u.half(f.n(o.median_days_po_to_payment)) },
                { at: Math.min(LAST, o.p90_days_po_to_payment ?? 0), label: u.ninety(f.n(o.p90_days_po_to_payment)) },
              ]}
              tip={(b) => (
                <>
                  <b>{f.n(b.n)}</b> {t.ui.items}, {binName(b)}
                </>
              )}
            />
          </Figure>
        )}
        {d.rework.length > 0 && (
          <Figure level={2} title={u.reworkTitle(f.pct(o.rework_rate))} note={o.rework_rate !== null && d.metrics.derived.rework_extra_median_days !== null ? u.reworkNote(f.n(o.median_days_po_to_payment_rework), f.n(o.median_days_po_to_payment_no_rework)) : undefined}>
            <Bars rows={d.rework.slice(0, 6).map((r) => ({ key: r.activity, label: name(r.activity), value: r.n_items, text: f.n(r.n_items), color: 'var(--c-rework)' }))} />
          </Figure>
        )}
        {blocks.length > 0 && (
          <Figure level={2} title={u.blockTitle} note={u.blockNote}>
            <ul className="blocks">
              {blocks.map((b) => (
                <li key={b.flow}>
                  <b>{flowName(b.flow, lang)}</b>
                  <p>{u.block(f.pct(b.blocked_share, 0), f.days(Math.round(b.median_days_invoice_to_payment_blocked ?? 0)), f.days(Math.round(b.median_days_invoice_to_payment_unblocked ?? 0)))}</p>
                  <div className="meter" aria-hidden="true">
                    <span style={{ width: `${(b.blocked_share ?? 0) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Figure>
        )}
      </div>
    </div>
  )
}
