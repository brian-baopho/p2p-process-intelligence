import { useMemo } from 'react'
import type { MetricId } from '../ask/parse.ts'
import { metricText, metricValue } from '../ask/answer.ts'
import { Bars, MonthLine } from '../charts/simple.tsx'
import { Figure } from '../charts/base.tsx'
import { apply, excessBy, ISSUES, sliceKpis, sum } from '../core/kpi.ts'
import type { Issue } from '../core/types.ts'
import { areaName, flowName } from '../i18n/names.ts'
import { useApp } from '../state.tsx'
import { Sheet } from './parts.tsx'
import { monthly } from './series.ts'

const SQL = 'https://github.com/brian-baopho/p2p-process-intelligence/blob/main/dbt/models/marts/fct_items.sql'

export function Explain() {
  const { explain, setExplain, t } = useApp()
  return (
    <Sheet open={explain !== null} onClose={() => setExplain(null)} title={explain ? t.metric[explain] : ''}>
      {explain && <Body metric={explain} />}
    </Sheet>
  )
}

function Body({ metric }: { metric: MetricId }) {
  const { d, t, f, lang, filters, go, own } = useApp()
  const u = t.ui.explain
  const def = t.definition[metric]
  const k = useMemo(() => sliceKpis(d, filters), [d, filters])
  const issue = (metric === 'clean' ? 'not_clean' : metric) as Issue
  const counted = issue in ISSUES
  const totals = sum(apply(d.cube, filters))
  const [num, den] = counted ? ISSUES[issue] : (['n_items', 'n_items'] as const)
  const top = metric === 'clean' ? totals.n_clean : totals[num]
  const points = monthly(d, filters, metric, f)
  const drivers = counted ? excessBy(apply(d.cube, filters), issue, 'segment').rows.filter((r) => r.excess > 0).slice(0, 5) : []
  const show = (v: number | null) => metricText(v, metric, f)
  return (
    <>
      <p className="big-value">{show(metricValue(k, metric))}</p>
      <p>{def.text}</p>
      {counted && (
        <p className="fraction">
          {u.fraction(f.n(top), def.top, f.n(totals[den]), def.base)}
        </p>
      )}
      {metric === 'days' && <p className="fraction">{t.ask.p90(f.days(k.p90_days))}</p>}
      {points.length > 1 && (
        <Figure title={u.trend} note={points.some((p) => p.open) ? u.openNote : undefined} table={{ head: [u.month, t.metric[metric]], rows: points.map((p) => [p.label + (p.open ? ` (${u.open})` : ''), show(p.value)]) }}>
          <MonthLine points={points} format={metric === 'days' || metric === 'items' ? show : (v) => f.pct(v, Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 1 : 0)} openLabel={u.open} label={u.trendLabel(t.metric[metric])} />
        </Figure>
      )}
      {drivers.length > 0 && (
        <Figure title={metric === 'clean' ? u.driversClean : u.drivers} note={u.driversNote}>
          <Bars rows={drivers.map((r) => ({ key: r.key, label: areaName(r.area, lang), sub: flowName(r.flow, lang), value: r.excess, text: `+${f.n(r.excess)}` }))} />
        </Figure>
      )}
      <div className="row">
        {counted && (
          <button type="button" className="button primary" onClick={() => go({ page: 'controls', issue })}>
            {u.openControls}
          </button>
        )}
        {!own && (
          <a className="button" href={SQL} target="_blank" rel="noreferrer">
            {u.sql}
          </a>
        )}
      </div>
    </>
  )
}
