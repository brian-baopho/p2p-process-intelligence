// The key figures of the dashboard. Each leads to the view that explains it, and shows its course
// over the months in which most orders are finished.

import { useMemo } from 'react'
import type { Ctx, Kpi } from '../answer/types.ts'
import { plain } from '../text/rich.ts'
import { ui } from '../text/ui.ts'
import { useStore } from './store.ts'

function Course({ line }: { line: number[] }) {
  const [w, h] = [120, 30]
  const [low, high] = [Math.min(...line), Math.max(...line)]
  const at = line.map((v, k) => [(k / (line.length - 1)) * (w - 8) + 4, h - 4 - ((v - low) / (high - low || 1)) * (h - 8)] as const)
  const [x, y] = at[at.length - 1]
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">
      <polyline points={at.map((p) => p.join(',')).join(' ')} />
      <circle cx={x} cy={y} r="3.5" />
    </svg>
  )
}

export function Kpis({ list, c }: { list: Kpi[]; c: Ctx }) {
  const store = useStore()
  const { lang } = c
  const whole = c.lens?.length ? store.whole(lang) : null
  const all = useMemo(() => (whole ? new Map(store.state.later!.kpis(whole).map((x) => [x.id, x])) : null), [whole]) // eslint-disable-line
  return (
    <ul className="kpis">
      {list.map((k) => {
        const other = all?.get(k.id)
        return (
          <li key={k.id}>
            <button type="button" onClick={() => store.tap(k.tap)}>
              <small>{k.name}</small>
              <b>{plain(k.value)}</b>
              {other ? <small>{ui('against', lang).replace('#', plain(other.value))}</small> : k.line.length > 0 && <Course line={k.line} />}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
