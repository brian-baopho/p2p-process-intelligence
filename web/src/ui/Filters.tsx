import { useMemo } from 'react'
import { apply, isFiltered, monthMaturity, settledRange } from '../core/kpi.ts'
import { type Filters as F, NO_FILTERS } from '../core/types.ts'
import { areaName, flowName } from '../i18n/names.ts'
import { useApp } from '../state.tsx'
import { CopyButton, Popover } from './parts.tsx'

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

export function useSettled() {
  const { d } = useApp()
  return useMemo(() => settledRange(monthMaturity(d.cube)), [d])
}

export function describeFilters(filters: F, app: Pick<ReturnType<typeof useApp>, 'f' | 't' | 'lang'>): string {
  const { f, lang } = app
  return [
    filters.areas.length ? f.list(filters.areas.map((a) => areaName(a, lang))) : '',
    filters.flows.length ? f.list(filters.flows.map((x) => flowName(x, lang))) : '',
    filters.months ? f.range(filters.months) : '',
  ]
    .filter(Boolean)
    .join(', ')
}

export function FilterBar() {
  const { d, t, f, lang, filters, setFilters, own } = useApp()
  const settled = useSettled()
  const u = t.ui.filter
  const counts = useMemo(() => {
    const by = (key: 'area' | 'flow') => {
      const m = new Map<string, number>()
      for (const r of d.cube) m.set(r[key], (m.get(r[key]) ?? 0) + r.n_items)
      return [...m].sort((a, b) => b[1] - a[1])
    }
    return { area: by('area'), flow: by('flow') }
  }, [d])
  const found = apply(d.cube, filters).reduce((a, r) => a + r.n_items, 0)
  const months = d.dims.month
  const [from, to] = filters.months ?? [months[0], months[months.length - 1]]
  const isSettled = settled !== null && from === settled[0] && to === settled[1]
  const setMonths = (a: string, b: string) => setFilters({ ...filters, months: a === months[0] && b === months[months.length - 1] ? null : a <= b ? [a, b] : [b, a] })

  const boxes = (key: 'areas' | 'flows', rows: [string, number][], name: (v: string, l: typeof lang) => string) => (
    <ul className="checks">
      {rows.map(([v, n]) => (
        <li key={v}>
          <label>
            <input type="checkbox" checked={filters[key].includes(v)} onChange={() => setFilters({ ...filters, [key]: toggle(filters[key], v) })} />
            <span>{name(v, lang)}</span>
            <small>{f.n(n)}</small>
          </label>
        </li>
      ))}
    </ul>
  )
  const label = (all: string, picked: string[], name: (v: string, l: typeof lang) => string) =>
    picked.length === 0 ? all : picked.length === 1 ? name(picked[0], lang) : u.count(name(picked[0], lang), picked.length - 1)

  return (
    <div className="filters" role="group" aria-label={u.title}>
      {counts.area.length > 1 && (
        <Popover label={label(u.allAreas, filters.areas, areaName)} active={filters.areas.length > 0}>
          {() => boxes('areas', counts.area, areaName)}
        </Popover>
      )}
      {counts.flow.length > 1 && (
        <Popover label={label(u.allFlows, filters.flows, flowName)} active={filters.flows.length > 0}>
          {() => (
            <>
              {boxes('flows', counts.flow, flowName)}
              <p className="note">{u.flowHelp}</p>
            </>
          )}
        </Popover>
      )}
      <Popover label={filters.months ? f.range(filters.months) : u.allMonths} active={filters.months !== null}>
        {(close) => (
          <div className="months">
            {settled && (
              <button type="button" className="button" aria-pressed={isSettled} onClick={() => (setMonths(settled[0], settled[1]), close())}>
                {u.settled(f.range(settled))}
              </button>
            )}
            <div className="month-range">
              {([['from', from], ['to', to]] as const).map(([k, v]) => (
                <label key={k}>
                  {u[k]}
                  <select value={v} onChange={(e) => (k === 'from' ? setMonths(e.target.value, to < e.target.value ? e.target.value : to) : setMonths(from > e.target.value ? e.target.value : from, e.target.value))}>
                    {months.map((m) => (
                      <option key={m} value={m}>
                        {f.month(m)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <p className="note">{u.settledHelp}</p>
          </div>
        )}
      </Popover>
      <span className="filter-count" aria-live="polite">
        {u.found(f.n(found))}
      </span>
      {isFiltered(filters) && (
        <>
          <button type="button" className="quiet" onClick={() => setFilters(NO_FILTERS)}>
            {u.reset}
          </button>
          {!own && <CopyButton className="quiet" label={u.copyLink} text={() => location.href} />}
        </>
      )}
    </div>
  )
}
