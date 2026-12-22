import { useMemo, useState } from 'react'
import { BeforeAfter } from '../charts/simple.tsx'
import { FRAMEWORK_STEPS } from '../core/kpi.ts'
import { DEFAULT_PLAN, type LeverResult, plan, type PlanInput, reworkSegments } from '../core/plan.ts'
import { areaName, flowName } from '../i18n/names.ts'
import { useApp } from '../state.tsx'
import { CopyButton, framed, mailto, Segmented, Slider } from '../ui/parts.tsx'

export function Plan() {
  const { d, t, f, lang } = useApp()
  const u = t.ui.plan
  const [p, setP] = useState<PlanInput>(DEFAULT_PLAN)
  const r = useMemo(() => plan(d, p), [d, p])
  const nSegments = Math.min(6, useMemo(() => reworkSegments(d).length, [d]))
  const rules = d.metrics.sod_top_person_by_rule
  const picked = p.duties.rules.filter((x) => rules.some((q) => q.rule_id === x))
  const act = t.findings.action
  const o = d.metrics.overview

  const levers = [
    {
      key: 'contracts',
      on: o.n_invoice_before_po > 0,
      r: r.contracts,
      color: 'invoice',
      title: u.contracts,
      text: u.contractsText,
      metric: t.metric.invoice_before_po,
      owner: act.vendor.owner,
      step: u.contractsStep,
      does: u.contractsDoes(p.contracts.vendors, f.pct(p.contracts.adoption, 0)),
      controls: (
        <>
          <Segmented label={u.topVendors} value={p.contracts.vendors} options={FRAMEWORK_STEPS.map((n) => ({ value: n, label: f.n(n) }))} onChange={(vendors) => setP({ ...p, contracts: { ...p.contracts, vendors } })} />
          <Slider label={u.contractsAdoption} min={0} max={100} step={5} value={Math.round(p.contracts.adoption * 100)} text={f.pct(p.contracts.adoption, 0)} onChange={(v) => setP({ ...p, contracts: { ...p.contracts, adoption: v / 100 } })} />
        </>
      ),
    },
    {
      key: 'rework',
      on: nSegments > 0,
      r: r.rework as LeverResult,
      color: 'rework',
      title: u.rework,
      text: u.reworkText,
      metric: t.metric.rework,
      owner: act.rework.owner,
      step: u.reworkStep,
      does: u.reworkDoes(f.list(r.rework.segments.map((s) => `${areaName(s.area, lang)} (${flowName(s.flow, lang)})`)), f.pct(p.rework.adoption, 0)),
      controls: (
        <>
          <Slider label={u.groups} min={1} max={Math.max(1, nSegments)} value={Math.min(p.rework.segments, Math.max(1, nSegments))} text={f.n(Math.min(p.rework.segments, nSegments))} onChange={(segments) => setP({ ...p, rework: { ...p.rework, segments } })} />
          <Slider label={u.reworkAdoption} min={0} max={100} step={5} value={Math.round(p.rework.adoption * 100)} text={f.pct(p.rework.adoption, 0)} onChange={(v) => setP({ ...p, rework: { ...p.rework, adoption: v / 100 } })} />
        </>
      ),
    },
    {
      key: 'duties',
      on: rules.length > 0 && o.n_sod_conflict_items > 0,
      r: r.duties as LeverResult,
      color: 'payment',
      title: u.duties,
      text: u.dutiesText,
      metric: t.metric.sod,
      owner: act.person.owner,
      step: u.dutiesStep,
      does: picked.length ? u.dutiesDoes(f.list(picked.map((x) => `“${t.rule[x][0]}”`))) : u.dutiesNone,
      controls: (
        <fieldset className="checks">
          <legend>{u.dutiesPick}</legend>
          {rules.map((x) => (
            <label key={x.rule_id}>
              <input
                type="checkbox"
                checked={p.duties.rules.includes(x.rule_id)}
                onChange={() => setP({ ...p, duties: { ...p.duties, rules: p.duties.rules.includes(x.rule_id) ? p.duties.rules.filter((q) => q !== x.rule_id) : [...p.duties.rules, x.rule_id].sort() } })}
              />
              <span>{t.rule[x.rule_id][0]}</span>
              <small>{f.n(x.n_items)}</small>
            </label>
          ))}
        </fieldset>
      ),
    },
  ].filter((l) => l.on)

  if (!levers.length)
    return (
      <div className="wrap">
        <header className="page-head">
          <h1>{u.titleNone}</h1>
          <p className="lead">{u.none}</p>
        </header>
      </div>
    )

  const result = (l: (typeof levers)[number]) => u.result(l.metric, f.pct(l.r.rateToday), f.pct(l.r.rateAfter), f.n(l.r.avoided))
  const memo = () => [u.docTitle(d.name), '', ...levers.flatMap((l, i) => [`${i + 1}. ${l.title}`, l.does, result(l), `${t.ui.briefing.owner}: ${l.owner}`, `${t.ui.briefing.firstStep}: ${l.step}`, '']), u.caveat].join('\n')

  return (
    <div className="wrap">
      <header className="page-head">
        <h1>{u.title}</h1>
        <p className="lead">{u.lead}</p>
      </header>
      <section className="levers no-print" id="levers">
        {levers.map((l) => (
          <article key={l.key} className="lever">
            <div>
              <h2>
                <i className="swatch" style={{ background: `var(--c-${l.color})` }} aria-hidden="true" />
                {l.title}
              </h2>
              <p>{l.text}</p>
            </div>
            <div className="lever-controls">{l.controls}</div>
            <div className="lever-result" aria-live="polite">
              <p>
                <b>{u.upTo(f.n(l.r.avoided))}</b> {u.fewer(l.metric)}
              </p>
              <BeforeAfter before={l.r.rateToday ?? 0} after={l.r.rateAfter ?? 0} max={l.r.rateToday ?? 0} texts={[u.today, f.pct(l.r.rateToday), u.after, f.pct(l.r.rateAfter)]} />
            </div>
          </article>
        ))}
      </section>
      <section className="plan-doc" aria-labelledby="doc">
        <div className="figure-head">
          <h2 id="doc">{u.docTitle(d.name)}</h2>
          <div className="row no-print">
            <CopyButton className="button primary" label={u.copy} text={memo} />
            <a className="button" href={mailto(u.docTitle(d.name), memo())}>
              {t.ui.briefing.email}
            </a>
            {!framed && (
              <button type="button" className="button" onClick={() => print()}>
                {u.print}
              </button>
            )}
          </div>
        </div>
        <ol>
          {levers.map((l) => (
            <li key={l.key}>
              <h3>{l.title}</h3>
              <p>
                {l.does} {result(l)}
              </p>
              <dl className="draft">
                <dt>{t.ui.briefing.owner}</dt>
                <dd>{l.owner}</dd>
                <dt>{t.ui.briefing.firstStep}</dt>
                <dd>{l.step}</dd>
              </dl>
            </li>
          ))}
        </ol>
        <p className="callout">{u.caveat}</p>
      </section>
    </div>
  )
}
