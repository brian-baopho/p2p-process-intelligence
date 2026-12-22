import { useMemo, useState } from 'react'
import { Figure } from '../charts/base.tsx'
import { Bars, MonthLine } from '../charts/simple.tsx'
import { apply, excessBy, groupBy, isFiltered, ISSUES, rate, sum } from '../core/kpi.ts'
import { CHECKS, findingsFor } from '../core/signals.ts'
import type { Issue } from '../core/types.ts'
import { areaName, flowName } from '../i18n/names.ts'
import { useApp } from '../state.tsx'
import { FilterBar } from '../ui/Filters.tsx'
import { FindingItem } from '../ui/FindingItem.tsx'
import { monthly } from '../ui/series.ts'

const MIN_BASE = 100
const FIRST_AREAS = 10

/** What every part of the page needs about the chosen issue and slice. */
function useIssue() {
  const app = useApp()
  const { d, filters, issue } = app
  const rows = useMemo(() => apply(d.cube, filters), [d, filters])
  const [num, den] = ISSUES[issue]
  return { ...app, u: app.t.ui.controls, rows, num, den, overall: rate(rows, issue) }
}

export function Controls() {
  const { d, t, f, u, issue, go, rows, num, den, overall } = useIssue()
  const totals = useMemo(() => sum(rows), [rows])
  const issues: Issue[] = ['not_clean', ...CHECKS]
  const base = MIN_BASE * Math.min(1, d.metrics.overview.n_items / 20_000)

  return (
    <div className="wrap">
      <header className="page-head">
        <h1>{u.title}</h1>
        <p className="lead">{u.lead}</p>
      </header>
      <div className="tabs" role="radiogroup" aria-label={u.pick} id="issues">
        {issues.map((i) => (
          <label key={i} className={i === issue ? 'on' : ''}>
            <input type="radio" name="issue" checked={i === issue} onChange={() => go({ issue: i })} />
            <span>{t.metric[i]}</span>
            <b>{f.pct(rate(rows, i))}</b>
          </label>
        ))}
      </div>
      <FilterBar />
      <p className="definition">
        {t.definition[issue].text} <span className="fraction">{t.ui.explain.fraction(f.n(totals[num]), t.definition[issue].top, f.n(totals[den]), t.definition[issue].base)}</span>
      </p>
      {overall === null || totals[num] === 0 ? (
        <p className="empty">{u.none(t.inline[issue])}</p>
      ) : (
        <>
          <Matrix base={base} />
          <div className="two">
            <Drivers />
            <Trend />
          </div>
          {issue === 'sod' && d.metrics.sod_rules.length > 0 && <Duties />}
          <Related />
        </>
      )}
      <p className="sr" aria-live="polite">
        {t.metric[issue]}: {f.pct(overall)}
      </p>
    </div>
  )
}

function Matrix({ base }: { base: number }) {
  const { d, t, f, lang, u, issue, filters, setFilters, num, den } = useIssue()
  const [all, setAll] = useState(false)
  const cells = useMemo(() => {
    const m = new Map<string, { n: number; b: number }>()
    for (const r of apply(d.cube, { ...filters, areas: [], flows: [] })) {
      const key = `${r.area}|${r.flow}`
      const c = m.get(key) ?? { n: 0, b: 0 }
      c.n += r[num]
      c.b += r[den]
      m.set(key, c)
    }
    return m
  }, [d, filters, num, den])
  const flows = d.dims.flow
  const order = [...groupBy(d.cube, (r) => r.area)].map(([a, rs]) => [a, sum(rs)[den]] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([a]) => a)
  if (order.length < 2 && flows.length < 2) return null
  const peak = Math.max(...[...cells.values()].filter((c) => c.b >= base).map((c) => c.n / c.b), 0.0001)
  const areas = all ? order : order.slice(0, FIRST_AREAS)
  return (
    <Figure level={2} title={u.matrixTitle(t.metric[issue])} note={u.matrixNote}>
      <div className="scroll-x" tabIndex={0} role="region" aria-label={u.matrixTitle(t.metric[issue])}>
        <table className="heat">
          <thead>
            <tr>
              <th scope="col">{u.area}</th>
              {flows.map((x) => (
                <th key={x} scope="col">
                  {flowName(x, lang)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {areas.map((a) => (
              <tr key={a}>
                <th scope="row">{areaName(a, lang)}</th>
                {flows.map((x) => {
                  const c = cells.get(`${a}|${x}`)
                  if (!c || !c.b) return <td key={x} className="none">{u.noItems}</td>
                  const r = c.n / c.b
                  const small = c.b < base
                  const level = small ? 0 : Math.round((r / peak) * 100)
                  const on = filters.areas.length === 1 && filters.areas[0] === a && filters.flows.length === 1 && filters.flows[0] === x
                  return (
                    <td key={x}>
                      <button
                        type="button"
                        aria-pressed={on}
                        className={small ? 'small' : ''}
                        style={small ? undefined : { background: `color-mix(in oklab, var(--heat) ${level}%, var(--heat-0))` }}
                        title={small ? u.tooSmall : undefined}
                        aria-label={u.cell(areaName(a, lang), flowName(x, lang), f.pct(r), f.n(c.n), f.n(c.b))}
                        onClick={() => setFilters(on ? { ...filters, areas: [], flows: [] } : { ...filters, areas: [a], flows: [x] })}
                      >
                        <b>{f.pct(r)}</b>
                        <small>{u.of(f.n(c.n), f.n(c.b))}</small>
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {order.length > FIRST_AREAS && (
        <button type="button" className="quiet" onClick={() => setAll(!all)}>
          {all ? u.fewerAreas : u.allAreas(f.n(order.length))}
        </button>
      )}
    </Figure>
  )
}

function Drivers() {
  const { t, f, lang, u, issue, filters, rows, overall } = useIssue()
  const by = filters.areas.length === 1 && filters.flows.length !== 1 ? 'flow' : 'segment'
  const x = excessBy(rows, issue, by).rows.filter((r) => r.excess >= 1).slice(0, 7)
  if (x.length < 2) return null
  return (
    <Figure
      level={2}
      title={u.driversTitle}
      note={u.driversNote(f.pct(overall))}
      table={{ head: [u.group, u.extra, t.ui.items, t.metric[issue]], rows: x.map((r) => [[areaName(r.area, lang), flowName(r.flow, lang)].filter(Boolean).join(', '), f.n(r.excess), f.n(r.base), f.pct(r.rate)]) }}
    >
      <Bars
        rows={x.map((r) => ({
          key: r.key,
          label: r.area ? areaName(r.area, lang) : flowName(r.flow, lang),
          sub: [r.area ? flowName(r.flow, lang) : '', f.pct(r.rate)].filter(Boolean).join(', '),
          value: r.excess,
          text: `+${f.n(r.excess)}`,
        }))}
      />
    </Figure>
  )
}

function Trend() {
  const { d, t, f, u, issue, filters } = useIssue()
  const points = monthly(d, filters, issue, f)
  if (points.length < 2) return null
  const e = t.ui.explain
  return (
    <Figure level={2} title={u.trendTitle} note={points.some((p) => p.open) ? e.openNote : undefined} table={{ head: [e.month, t.metric[issue]], rows: points.map((p) => [p.label + (p.open ? ` (${e.open})` : ''), f.pct(p.value)]) }}>
      <MonthLine points={points} format={(v) => f.pct(v, Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 1 : 0)} height={340} openLabel={e.open} label={e.trendLabel(t.metric[issue])} />
    </Figure>
  )
}

function Duties() {
  const { d, t, f, u, filters } = useIssue()
  const top = new Map(d.metrics.sod_top_person_by_rule.map((r) => [r.rule_id, r.n_items]))
  return (
    <section className="figure">
      <div className="figure-head">
        <h2>{u.dutiesTitle}</h2>
      </div>
      <p className="note">{isFiltered(filters) ? `${u.dutiesNote} ${u.dutiesWhole}` : u.dutiesNote}</p>
      <div className="scroll-x" tabIndex={0} role="region" aria-label={u.dutiesTitle}>
        <table className="data">
          <thead>
            <tr>
              <th scope="col">{u.duty}</th>
              <th scope="col" className="num">{t.ui.items}</th>
              <th scope="col" className="num">{u.people}</th>
              <th scope="col" className="num">{u.topPerson}</th>
            </tr>
          </thead>
          <tbody>
            {d.metrics.sod_rules.map((r) => (
              <tr key={r.rule_id}>
                <th scope="row">
                  {t.rule[r.rule_id][0]}
                  <small>{t.rule[r.rule_id][1]}</small>
                </th>
                <td className="num">{f.n(r.n_items)}</td>
                <td className="num">{f.n(r.n_people)}</td>
                <td className="num">{f.pct(r.n_items ? (top.get(r.rule_id) ?? 0) / r.n_items : null, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="callout">{u.works}</p>
    </section>
  )
}

function Related() {
  const { d, u, issue, filters } = useIssue()
  const x = findingsFor(d, filters).filter((q) => (q.kind === 'segment' ? issue === 'not_clean' || q.checks.some((c) => c.issue === issue) : q.kind === 'month' ? issue === 'not_clean' || q.issue === issue : q.kind === 'vendor' ? issue === 'invoice_before_po' : issue === 'sod'))
  if (!x.length) return null
  return (
    <section className="findings" aria-labelledby="related">
      <h2 id="related">{u.related}</h2>
      <ol className="finding-list">
        {x.slice(0, 3).map((q) => (
          <FindingItem key={q.id} x={q} />
        ))}
      </ol>
    </section>
  )
}
