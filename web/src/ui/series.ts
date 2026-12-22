import type { Point } from '../charts/simple.tsx'
import type { MetricId } from '../ask/parse.ts'
import { metricValue } from '../ask/answer.ts'
import { apply, groupBy, kpis, median, monthMaturity } from '../core/kpi.ts'
import type { CubeRow, Dataset, Filters } from '../core/types.ts'
import type { Fmt } from '../i18n/format.ts'

/** One measure per month for a slice. Whether a month is open is judged on all its months. */
export function monthly(d: Dataset, filters: Filters, metric: MetricId, f: Fmt): Point[] {
  const wide = { ...filters, months: null }
  const all = apply(d.cube, wide)
  const open = new Set(monthMaturity(all).filter((m) => m.is_open).map((m) => m.month))
  const days = apply(d.days, filters)
  const groups = groupBy(apply(d.cube, filters), (r) => r.month)
  // The log ends in the first days of a month; a rate from so few items would only mislead.
  const size = (rows: CubeRow[]) => rows.reduce((a, r) => a + r.n_items, 0)
  const usual = median([...groups.values()].map(size)) ?? 0
  return [...groups]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([month, rows]) => ({
      key: month,
      label: f.month(month),
      value: metric !== 'items' && size(rows) < usual * 0.05 ? null : metricValue(kpis(rows, metric === 'days' ? days.filter((x) => x.month === month) : []), metric),
      open: open.has(month),
    }))
}
