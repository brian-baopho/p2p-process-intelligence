import { useMemo, useState } from 'react'
import type { MetricId } from '../ask/parse.ts'
import { metricText, metricValue } from '../ask/answer.ts'
import { LivingFlow } from '../charts/LivingFlow.tsx'
import { Spark } from '../charts/simple.tsx'
import { isFiltered, sliceKpis } from '../core/kpi.ts'
import { findingsFor } from '../core/signals.ts'
import { NO_FILTERS } from '../core/types.ts'
import { useApp } from '../state.tsx'
import { describeFilters, FilterBar, useSettled } from '../ui/Filters.tsx'
import { FindingItem } from '../ui/FindingItem.tsx'
import { monthly } from '../ui/series.ts'

const KPIS: MetricId[] = ['days', 'rework', 'invoice_before_po', 'sod']
const FIRST = 5

export function Briefing() {
  const app = useApp()
  const { d, t, f, filters, setFilters, setExplain, setStory, setAskOpen, own } = app
  const u = t.ui.briefing
  const k = useMemo(() => sliceKpis(d, filters), [d, filters])
  const findings = useMemo(() => findingsFor(d, filters), [d, filters])
  const settled = useSettled()
  const [all, setAll] = useState(false)
  const scope = describeFilters(filters, app)
  const clean = k.clean_rate === null ? null : Math.round(k.clean_rate * 100)

  return (
    <>
      <section className="hero">
        <div className="wrap">
          {clean === null ? (
            <h1>{u.headlineNone}</h1>
          ) : (
            <h1>{u.headline(clean, 100 - clean)}</h1>
          )}
          <p>{clean === null ? u.subNone : scope ? u.subScope(f.n(k.n_completed), scope) : own ? u.subOwn(f.n(k.n_completed), d.name) : u.sub(f.n(d.metrics.overview.n_items), f.n(d.metrics.overview.n_events))}</p>
          <div className="row">
            {!own && (
              <button type="button" className="button on-hero solid" onClick={() => setStory(0)}>
                {u.startStory}
              </button>
            )}
            <button type="button" className="button on-hero" onClick={() => setAskOpen(true)}>
              {u.askSomething}
            </button>
            {clean !== null && (
              <button type="button" className="button on-hero" onClick={() => setExplain('clean')}>
                {u.howCounted}
              </button>
            )}
          </div>
        </div>
        {k.clean_rate !== null && <LivingFlow clean={k.clean_rate} />}
      </section>

      <div className="wrap">
        <FilterBar />
        <section aria-label={u.kpis} className="kpis">
          {KPIS.map((m) => {
            const v = metricValue(k, m)
            const whole = isFiltered(filters) ? metricValue(sliceKpis(d, NO_FILTERS), m) : null
            return (
              <button type="button" key={m} className="kpi" onClick={() => setExplain(m)}>
                <span className="kpi-name">{t.metric[m]}</span>
                <span className="kpi-value">{metricText(v, m, f)}</span>
                <Spark points={monthly(d, filters, m, f)} />
                <small>{whole !== null ? u.whole(metricText(whole, m, f)) : u.kpiSub[m as keyof typeof u.kpiSub](k, d.metrics, f)}</small>
                <span className="sr">{u.explain}</span>
              </button>
            )
          })}
        </section>

        <section className="findings" aria-labelledby="attention" id="findings">
          <h2 id="attention">{u.attention}</h2>
          <p className="lead">{findings.length ? `${u.attentionLead(f.n(findings.length))}${settled ? ` ${u.settledOnly(f.range(settled))}` : ''}` : t.ask.findingsNone}</p>
          {findings.length > 0 && (
            <ol className="finding-list">
              {(all ? findings : findings.slice(0, FIRST)).map((x, i) => (
                <FindingItem key={`${x.id}${filters.areas}${filters.flows}`} x={x} open={i === 0} />
              ))}
            </ol>
          )}
          <div className="row">
            {findings.length > FIRST && (
              <button type="button" className="button" onClick={() => setAll(!all)}>
                {all ? u.showFewer : u.showAll(f.n(findings.length))}
              </button>
            )}
            {isFiltered(filters) && (
              <button type="button" className="button" onClick={() => setFilters(NO_FILTERS)}>
                {u.wholeLog}
              </button>
            )}
          </div>
          <details className="method">
            <summary>{u.howFound}</summary>
            <p>{u.howFoundText}</p>
          </details>
        </section>
      </div>
    </>
  )
}
