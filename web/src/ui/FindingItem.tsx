import type { Finding } from '../core/signals.ts'
import { type Filters, type Issue, NO_FILTERS } from '../core/types.ts'
import { describe } from '../i18n/findings.ts'
import { useApp } from '../state.tsx'
import { useSettled } from './Filters.tsx'
import { CopyButton, mailto } from './parts.tsx'

/** Where a finding can be looked at in full. */
export function target(x: Finding, settled: Filters['months']): { page: 'controls' | 'vendors'; filters?: Filters; issue?: Issue; vendor?: string } {
  switch (x.kind) {
    case 'segment':
      return { page: 'controls', issue: x.checks[0].issue, filters: { areas: [x.spend_area], flows: [x.flow], months: settled } }
    case 'month':
      return { page: 'controls', issue: x.issue, filters: { areas: [x.spend_area], flows: [x.flow], months: null } }
    case 'vendor':
      return { page: 'vendors', vendor: x.vendor_id }
    case 'person':
      return { page: 'controls', issue: 'sod', filters: NO_FILTERS }
  }
}

const TONE = { rework: 'rework', invoice_before_po: 'invoice', sod: 'payment', paid_before_gr: 'receipt' } as const
export const toneOf = (x: Finding) => TONE[x.kind === 'segment' ? x.checks[0].issue : x.kind === 'month' ? (x.issue as keyof typeof TONE) : x.kind === 'vendor' ? 'invoice_before_po' : 'sod']

export function FindingItem({ x, open = false }: { x: Finding; open?: boolean }) {
  const { t, f, d, go, filters } = useApp()
  const u = t.ui.briefing
  const w = describe(x, t, f)
  const months = d.dims.month
  const range = useSettled()
  const settled = range && (range[0] !== months[0] || range[1] !== months[months.length - 1]) ? range : null
  const to = target(x, filters.months ?? settled)
  const memo = () =>
    [w.title, w.place, '', `${u.evidence}:`, ...w.why.map((s) => `- ${s}`), '', `${u.owner}: ${w.owner}`, `${u.firstStep}: ${w.step}`, `${u.target}: ${w.target}`, '', u.memoSource(d.name)]
      .filter((s, i) => s !== '' || i !== 1)
      .join('\n')
  return (
    <li className="finding">
      <details open={open}>
        <summary>
          <i className="swatch" style={{ background: `var(--c-${toneOf(x)})` }} aria-hidden="true" />
          <span>
            <b>{w.title}</b>
            {w.place && <small>{w.place}</small>}
          </span>
          <span className="extra">
            <b>{f.n(x.extra)}</b> <small>{u.extraCases}</small>
          </span>
        </summary>
        <div className="finding-body">
          <div>
            <h3>{u.evidence}</h3>
            <ul className="plain">
              {w.why.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>{u.draft}</h3>
            <dl className="draft">
              <dt>{u.owner}</dt>
              <dd>{w.owner}</dd>
              <dt>{u.firstStep}</dt>
              <dd>{w.step}</dd>
              <dt>{u.target}</dt>
              <dd>{w.target}</dd>
            </dl>
          </div>
          <div className="row">
            <button type="button" className="button primary" onClick={() => go(to)}>
              {to.page === 'vendors' ? u.openVendor : u.openControls}
            </button>
            <CopyButton label={u.copyAction} text={memo} />
            <a className="button" href={mailto(w.title, memo())}>
              {u.email}
            </a>
          </div>
        </div>
      </details>
    </li>
  )
}
