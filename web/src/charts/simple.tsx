// Small charts shared by the pages. Bars are HTML, so their labels and values are real text.

import { scaleLinear } from 'd3-scale'
import { area as d3area, line } from 'd3-shape'
import { type KeyboardEvent, type ReactNode, useState } from 'react'
import { Tooltip, useWidth } from './base.tsx'

export interface Bar {
  key: string
  label: string
  value: number
  text: string
  sub?: string
  strong?: boolean
  color?: string
}

export function Bars({ rows, max, onPick, picked, pickLabel }: { rows: Bar[]; max?: number; onPick?: (key: string) => void; picked?: string | null; pickLabel?: string }) {
  const top = max ?? Math.max(...rows.map((r) => r.value), 0)
  return (
    <ul className="bars">
      {rows.map((r) => {
        const body = (
          <>
            <span className="bar-label">
              {r.label}
              {r.sub && <small>{r.sub}</small>}
            </span>
            <span className="bar-value">{r.text}</span>
            <span className="bar-track" aria-hidden="true">
              <span style={{ width: `${top ? Math.max(0.6, (r.value / top) * 100) : 0}%`, background: r.color ?? (r.strong === false ? 'var(--bar-soft)' : 'var(--accent-fill)') }} />
            </span>
          </>
        )
        return (
          <li key={r.key}>
            {onPick ? (
              <button type="button" className="bar pick" aria-pressed={picked === r.key} title={pickLabel} onClick={() => onPick(r.key)}>
                {body}
              </button>
            ) : (
              <div className="bar">{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export interface Point {
  key: string
  label: string
  value: number | null
  open?: boolean
}

/** A bare line for a KPI. Open months are dotted. */
export function Spark({ points, color = 'var(--accent-fill)' }: { points: Point[]; color?: string }) {
  const [w, h] = [120, 34]
  const vals = points.flatMap((p) => (p.value === null ? [] : [p.value]))
  if (vals.length < 2) return null
  const x = scaleLinear([0, points.length - 1], [3, w - 3])
  const y = scaleLinear([Math.min(...vals), Math.max(...vals) || 1], [h - 4, 4])
  const path = line<Point>((p) => x(points.indexOf(p)), (p) => y(p.value!)).defined((p) => p.value !== null)
  const settled = points.filter((p) => !p.open)
  const last = settled[settled.length - 1]
  const tail = last ? points.slice(points.indexOf(last)) : points
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMinYMid" aria-hidden="true">
      <path d={path(tail) ?? ''} fill="none" stroke="var(--faint)" strokeWidth="2" strokeDasharray="1.5 4" strokeLinecap="round" />
      <path d={path(settled) ?? ''} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {last && last.value !== null && <circle cx={x(points.indexOf(last))} cy={y(last.value)} r="3.5" fill={color} />}
    </svg>
  )
}

/** One measure per month, with the months that were still open marked. */
export function MonthLine({ points, format, height = 190, openLabel, label }: { points: Point[]; format: (v: number) => string; height?: number; openLabel: string; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [at, setAt] = useState<number | null>(null)
  const m = { l: 50, r: 14, t: 14, b: 26 }
  const vals = points.flatMap((p) => (p.value === null ? [] : [p.value]))
  if (!vals.length) return null
  const x = scaleLinear([0, Math.max(1, points.length - 1)], [m.l, width - m.r])
  const y = scaleLinear([0, Math.max(...vals) * 1.12 || 1], [height - m.b, m.t]).nice(4)
  const path = line<Point>((p) => x(points.indexOf(p)), (p) => y(p.value ?? 0)).defined((p) => p.value !== null)
  const settled = points.filter((p) => !p.open)
  const last = settled.length ? points.indexOf(settled[settled.length - 1]) : 0
  const firstOpen = points.findIndex((p, i) => p.open && i > last)
  const every = Math.ceil(points.length / Math.max(2, Math.floor(width / 78)))
  const p = at === null ? null : points[at]
  const keys = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    setAt(Math.max(0, Math.min(points.length - 1, (at ?? (step > 0 ? -1 : points.length)) + step)))
  }
  return (
    <div className="plot" ref={ref}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={label}
        tabIndex={0}
        onKeyDown={keys}
        onBlur={() => setAt(null)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          setAt(Math.max(0, Math.min(points.length - 1, Math.round(x.invert(e.clientX - box.left)))))
        }}
        onPointerLeave={() => setAt(null)}
      >
        {firstOpen > 0 && (
          <g>
            <rect x={x(firstOpen - 0.5)} y={m.t} width={Math.max(0, width - m.r - x(firstOpen - 0.5) + 8)} height={height - m.b - m.t} fill="var(--wash)" />
            <text x={width - m.r + 4} y={m.t + 14} textAnchor="end" className="tick">
              {openLabel}
            </text>
          </g>
        )}
        {y.ticks(4).map((v) => (
          <g key={v}>
            <line x1={m.l} x2={width - m.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={m.l - 8} y={y(v) + 4} textAnchor="end" className="tick">
              {format(v)}
            </text>
          </g>
        ))}
        {points.map((q, i) =>
          i % every === 0 ? (
            <text key={q.key} x={x(i)} y={height - 6} textAnchor={i === points.length - 1 ? 'end' : 'middle'} className="tick">
              {q.label}
            </text>
          ) : null,
        )}
        <path d={path(points.slice(last)) ?? ''} fill="none" stroke="var(--faint)" strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" />
        <path d={path(settled) ?? ''} fill="none" stroke="var(--accent-fill)" strokeWidth="2" strokeLinejoin="round" />
        {settled.map((q) => q.value !== null && <circle key={q.key} cx={x(points.indexOf(q))} cy={y(q.value)} r="4" fill="var(--accent-fill)" stroke="var(--surface)" strokeWidth="2" />)}
        {p && p.value !== null && (
          <g>
            <line x1={x(at!)} x2={x(at!)} y1={m.t} y2={height - m.b} stroke="var(--muted)" />
            <circle cx={x(at!)} cy={y(p.value)} r="6" fill={p.open ? 'var(--faint)' : 'var(--accent-fill)'} stroke="var(--surface)" strokeWidth="2" />
          </g>
        )}
      </svg>
      <Tooltip width={width} tip={p && p.value !== null ? { x: x(at!), y: y(p.value), text: <><b>{format(p.value)}</b> {p.label}{p.open ? `, ${openLabel}` : ''}</> } : null} />
    </div>
  )
}

export interface Bin {
  from: number
  to: number
  n: number
}
export function Histogram({ bins, marks, label, tip, xLabel }: { bins: Bin[]; marks: { at: number; label: string }[]; label: string; tip: (b: Bin) => ReactNode; xLabel: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [at, setAt] = useState<number | null>(null)
  const height = 330
  const m = { l: 4, r: 4, t: 46, b: 40 }
  const end = bins[bins.length - 1].to
  const x = scaleLinear([0, end], [m.l, width - m.r])
  const y = scaleLinear([0, Math.max(...bins.map((b) => b.n))], [height - m.b, m.t])
  const b = at === null ? null : bins[at]
  return (
    <div className="plot" ref={ref}>
      <svg width={width} height={height} role="img" aria-label={label} onPointerLeave={() => setAt(null)}>
        {bins.map((q, i) => (
          <g key={q.from} onPointerEnter={() => setAt(i)}>
            <rect x={x(q.from)} y={m.t} width={Math.max(1, x(q.to) - x(q.from))} height={height - m.b - m.t} fill="transparent" />
            <rect
              x={x(q.from) + 1}
              y={y(q.n)}
              width={Math.max(1, x(q.to) - x(q.from) - 2)}
              height={height - m.b - y(q.n)}
              rx="2"
              fill="var(--accent-fill)"
              opacity={at === null || at === i ? 1 : 0.45}
            />
          </g>
        ))}
        <line x1={m.l} x2={width - m.r} y1={height - m.b} y2={height - m.b} stroke="var(--line-strong)" />
        {x.ticks(Math.min(8, Math.floor(width / 70))).map((v) => (
          <text key={v} x={x(v)} y={height - m.b + 17} textAnchor={v === 0 ? 'start' : 'middle'} className="tick">
            {v}
          </text>
        ))}
        <text x={width / 2} y={height - 5} textAnchor="middle" className="tick">
          {xLabel}
        </text>
        {marks.map((k, i) => {
          const right = x(k.at) > width * 0.6
          return (
            <g key={k.label}>
              <line x1={x(k.at)} x2={x(k.at)} y1={14 + i * 17} y2={height - m.b} stroke="var(--ink)" strokeWidth="1.5" />
              <text x={x(k.at) + (right ? -6 : 6)} y={19 + i * 17} textAnchor={right ? 'end' : 'start'} className="mark">
                {k.label}
              </text>
            </g>
          )
        })}
      </svg>
      <Tooltip width={width} tip={b ? { x: x((b.from + b.to) / 2), y: y(b.n), text: tip(b) } : null} />
    </div>
  )
}

/** Cumulative share of order value over vendors, largest first. */
export function Pareto({ values, marks, label, tip, xLabel, format }: { values: number[]; marks: { at: number; label: string }[]; label: string; tip: (i: number) => ReactNode; xLabel: string; format: (v: number) => string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [at, setAt] = useState<number | null>(null)
  const height = 340
  const m = { l: 46, r: 10, t: 12, b: 40 }
  const x = scaleLinear([0, values.length], [m.l, width - m.r])
  const y = scaleLinear([0, 1], [height - m.b, m.t])
  const step = Math.max(1, Math.floor(values.length / 400))
  const pts: [number, number][] = [[0, 0], ...values.flatMap((v, i): [number, number][] => (i % step === 0 || i < 60 || i === values.length - 1 ? [[i + 1, v]] : []))]
  const shape = d3area<[number, number]>((p) => x(p[0]), y(0), (p) => y(p[1]))
  return (
    <div className="plot" ref={ref}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={label}
        onPointerMove={(e) => setAt(Math.max(0, Math.min(values.length - 1, Math.round(x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
        onPointerLeave={() => setAt(null)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={m.l} x2={width - m.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={m.l - 8} y={y(v) + 4} textAnchor="end" className="tick">
              {format(v)}
            </text>
          </g>
        ))}
        <path d={shape(pts) ?? ''} fill="var(--accent-soft)" />
        <path d={line()(pts.map(([a, b]) => [x(a), y(b)])) ?? ''} fill="none" stroke="var(--accent-fill)" strokeWidth="2" />
        {x.ticks(Math.min(6, Math.floor(width / 90))).map((v) => (
          <text key={v} x={x(v)} y={height - m.b + 17} textAnchor={v === 0 ? 'start' : 'middle'} className="tick">
            {v}
          </text>
        ))}
        <text x={(width + m.l) / 2} y={height - 5} textAnchor="middle" className="tick">
          {xLabel}
        </text>
        {marks.map((k) => (
          <g key={k.at}>
            <circle cx={x(k.at)} cy={y(values[k.at - 1])} r="5" fill="var(--accent-fill)" stroke="var(--surface)" strokeWidth="2" />
            <text x={x(k.at) + 11} y={y(values[k.at - 1]) + 16} className="mark">
              {k.label}
            </text>
          </g>
        ))}
        {at !== null && <circle cx={x(at + 1)} cy={y(values[at])} r="5" fill="var(--ink)" stroke="var(--surface)" strokeWidth="2" />}
      </svg>
      <Tooltip width={width} tip={at === null ? null : { x: x(at + 1), y: y(values[at]), text: tip(at) }} />
    </div>
  )
}

export interface Dot {
  key: string
  x: number
  y: number
  r: number
  tip: ReactNode
  hot: boolean
}
export function Scatter({ dots, picked, onPick, xLabel, yLabel, format, label, name }: { dots: Dot[]; picked: string | null; onPick: (key: string) => void; xLabel: string; yLabel: string; format: (v: number) => string; label: string; name: (key: string) => string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [at, setAt] = useState<string | null>(null)
  const height = Math.min(420, Math.max(300, width * 0.62))
  const m = { l: 48, r: 16, t: 26, b: 42 }
  const x = scaleLinear([0, 1], [m.l, width - m.r])
  const y = scaleLinear([0, 1], [height - m.b, m.t])
  const focus = dots.find((p) => p.key === at)
  const chosen = dots.find((p) => p.key === picked)
  const nearest = (cx: number, cy: number) => {
    let best: Dot | null = null
    let far = 26 ** 2
    for (const p of dots) {
      const dist = (x(p.x) - cx) ** 2 + (y(p.y) - cy) ** 2
      if (dist < far) [best, far] = [p, dist]
    }
    return best
  }
  return (
    <div className="plot" ref={ref}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={label}
        style={{ cursor: focus ? 'pointer' : 'default' }}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          setAt(nearest(e.clientX - box.left, e.clientY - box.top)?.key ?? null)
        }}
        onPointerLeave={() => setAt(null)}
        onClick={() => at && onPick(at)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={m.l} x2={width - m.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={m.l - 8} y={y(v) + 4} textAnchor="end" className="tick">
              {format(v)}
            </text>
            <text x={x(v)} y={height - m.b + 18} textAnchor={v === 1 ? 'end' : 'middle'} className="tick">
              {format(v)}
            </text>
          </g>
        ))}
        <text x={m.l} y={12} className="tick">
          {yLabel}
        </text>
        <text x={width - m.r} y={height - 5} textAnchor="end" className="tick">
          {xLabel}
        </text>
        {dots.map((p) => (
          <circle key={p.key} cx={x(p.x)} cy={y(p.y)} r={p.r} fill={p.hot ? 'var(--c-rework)' : 'var(--c-order)'} fillOpacity={p.hot ? 0.85 : 0.35} stroke="var(--surface)" strokeWidth="1" />
        ))}
        {[chosen, focus].map((p, i) => p && <circle key={i} cx={x(p.x)} cy={y(p.y)} r={p.r + 4} fill="none" stroke="var(--ink)" strokeWidth="2" />)}
        {chosen && (
          <text x={x(chosen.x) + (chosen.x > 0.75 ? -chosen.r - 9 : chosen.r + 9)} y={y(chosen.y) + 4} textAnchor={chosen.x > 0.75 ? 'end' : 'start'} className="mark halo">
            {name(chosen.key)}
          </text>
        )}
      </svg>
      <Tooltip width={width} tip={focus ? { x: x(focus.x), y: y(focus.y), text: focus.tip } : null} />
    </div>
  )
}

/** Today against the plan, on one scale. */
export function BeforeAfter({ before, after, max, texts }: { before: number; after: number; max: number; texts: [string, string, string, string] }) {
  const w = (v: number) => `${max ? Math.max(0.5, (v / max) * 100) : 0}%`
  return (
    <div className="before-after">
      <span>{texts[0]}</span>
      <span className="ba-track">
        <span style={{ width: w(before), background: 'var(--bar-soft)' }} />
      </span>
      <b>{texts[1]}</b>
      <span>{texts[2]}</span>
      <span className="ba-track">
        <span style={{ width: w(after), background: 'var(--accent-fill)' }} />
      </span>
      <b>{texts[3]}</b>
    </div>
  )
}

