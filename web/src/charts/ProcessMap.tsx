import { curveBasis, line } from 'd3-shape'
import { useEffect, useMemo, useRef, useState } from 'react'
import { END, edgeId, type MapEdge, type MapNode, pathEdges, processMap, START } from '../core/graph.ts'
import type { Dataset, Variant } from '../core/types.ts'
import { activityName } from '../i18n/names.ts'
import { useApp } from '../state.tsx'
import { useReducedMotion, useWidth } from './base.tsx'

export type MapMode = 'often' | 'long'

const curve = line<{ x: number; y: number }>(
  (p) => p.x,
  (p) => p.y,
).curve(curveBasis)

const DROPS = 44

/** Splits a name into at most two lines that fit the box. */
function wrap(name: string, max = 19): string[] {
  if (name.length <= max) return [name]
  const words = name.split(' ')
  let first = ''
  while (words.length && (first + ' ' + words[0]).trim().length <= max) first = `${first} ${words.shift()}`.trim()
  if (!first) return [`${name.slice(0, max - 1)}…`]
  const rest = words.join(' ')
  return [first, rest.length > max ? `${rest.slice(0, max - 1)}…` : rest]
}

export function ProcessMap({ d, nSteps, mode, path }: { d: Dataset; nSteps: number; mode: MapMode; path: Variant | null }) {
  const { t, f, lang } = useApp()
  const reduced = useReducedMotion()
  const [moving, setMoving] = useState(true)
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<MapEdge | MapNode | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const map = useMemo(() => processMap(d, nSteps, false), [d, nSteps])
  const items = d.metrics.overview.n_items
  const lit = useMemo(() => (path ? new Set(pathEdges(path.variant)) : null), [path])
  const litNodes = useMemo(() => {
    if (!lit) return null
    return new Set([...lit].flatMap((id) => id.split('→')))
  }, [lit])
  const peak = Math.max(...map.edges.map((e) => e.n_transitions))
  const slowest = Math.max(...map.edges.map((e) => e.median_hours ?? 0), 1)
  const missing = lit ? [...lit].filter((id) => !map.edges.some((e) => e.id === id)).length : 0

  // Drops follow whole paths, drawn by how common each path is, and slow down where items wait.
  useEffect(() => {
    const root = svg.current
    if (!root || reduced || !moving) return
    const layer = root.querySelector<SVGGElement>('.drops')!
    const paths = new Map([...root.querySelectorAll<SVGPathElement>('path[data-edge]')].map((p) => [p.dataset.edge!, p]))
    const pool = path ? [path] : d.variants
    const routes = pool
      .map((v) => ({ share: v.n_items, edges: pathEdges(v.variant) }))
      .filter((r) => r.edges.every((e) => paths.has(e)))
      .map((r) => {
        const legs = r.edges.map((id) => {
          const el = paths.get(id)!
          const e = map.edges.find((x) => x.id === id)!
          return { el, length: el.getTotalLength(), seconds: 0.55 + 2.6 * Math.sqrt((e.median_hours ?? 0) / slowest), to: e.to_activity }
        })
        return { share: r.share, legs, total: legs.reduce((a, l) => a + l.seconds, 0) }
      })
    if (!routes.length) return
    const all = routes.reduce((a, r) => a + r.share, 0)
    const pick = (u: number) => {
      let k = u * all
      for (const r of routes) if ((k -= r.share) <= 0) return r
      return routes[0]
    }
    const n = path ? 14 : DROPS
    const drops = Array.from({ length: n }, (_, i) => {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      c.setAttribute('r', '4.5')
      layer.append(c)
      const route = pick((i * 0.618034) % 1)
      return { c, route, at: ((i * 0.414214) % 1) * route.total }
    })
    let frame = 0
    let before = 0
    let visible = true
    const tick = (now: number) => {
      const dt = before ? Math.min(0.05, (now - before) / 1000) : 0
      before = now
      for (const p of drops) {
        p.at += dt
        if (p.at >= p.route.total) {
          p.at = 0
          p.route = pick(Math.random())
        }
        let s = p.at
        let leg = p.route.legs[0]
        for (const l of p.route.legs) {
          leg = l
          if (s < l.seconds) break
          s -= l.seconds
        }
        const q = leg.el.getPointAtLength(Math.min(1, s / leg.seconds) * leg.length)
        p.c.setAttribute('cx', q.x.toFixed(1))
        p.c.setAttribute('cy', q.y.toFixed(1))
      }
      frame = visible ? requestAnimationFrame(tick) : 0
    }
    const watch = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !frame) {
        before = 0
        frame = requestAnimationFrame(tick)
      }
    })
    watch.observe(root)
    return () => {
      visible = false
      cancelAnimationFrame(frame)
      watch.disconnect()
      layer.replaceChildren()
    }
  }, [d, map, path, reduced, moving, slowest])

  const days = (h: number | null) => f.days(h === null ? null : h / 24)
  const name = (a: string) => activityName(a, lang)
  const info = hover
    ? 'points' in hover
      ? t.ui.process.edgeInfo(name(hover.from_activity), name(hover.to_activity), f.n(hover.n_items), f.pct(hover.n_items / items), hover.median_hours === null ? '' : days(hover.median_hours))
      : hover.stage === 'end'
        ? name(hover.id)
        : t.ui.process.nodeInfo(name(hover.id), hover.id, f.n(hover.n), hover.loops ? f.n(hover.loops) : '')
    : path
      ? t.ui.process.pathInfo(f.pct(path.share_of_items), f.n(path.n_items), missing)
      : t.ui.process.mapHint

  const scale = Math.min(1.15, width / map.width)
  return (
    <div className="map" ref={ref}>
      <p className="map-info" aria-live="polite">
        {info}
      </p>
      <div className="map-scroll" tabIndex={0} role="region" aria-label={t.ui.process.mapLabel}>
        <svg ref={svg} viewBox={`0 0 ${map.width} ${map.height}`} width={map.width * Math.max(scale, 0.62)} height={map.height * Math.max(scale, 0.62)} role="img" aria-label={t.ui.process.mapSummary(f.n(map.nodes.length - 2), f.n(map.edges.length))}>
          <defs>
            <marker id="tip" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M0 0L8 4L0 8z" fill="var(--edge-tip)" />
            </marker>
          </defs>
          {map.edges.map((e) => {
            const on = !lit || lit.has(e.id)
            const slow = mode === 'long' ? Math.sqrt((e.median_hours ?? 0) / slowest) : 0
            const w = mode === 'often' ? 1.4 + 9 * (e.n_transitions / peak) : 1.4 + 7 * slow
            return (
              <g key={e.id} className={`edge ${on ? '' : 'off'} ${hover === e ? 'hot' : ''}`} onPointerEnter={() => setHover(e)} onPointerLeave={() => setHover(null)}>
                <path d={curve(e.points) ?? ''} fill="none" stroke="transparent" strokeWidth={Math.max(16, w)} />
                <path
                  data-edge={edgeId(e.from_activity, e.to_activity)}
                  d={curve(e.points) ?? ''}
                  fill="none"
                  stroke={mode === 'long' ? `color-mix(in oklab, var(--c-rework) ${Math.round(18 + 82 * slow)}%, var(--edge))` : lit && on ? 'var(--accent-fill)' : 'var(--edge)'}
                  strokeWidth={w}
                  markerEnd="url(#tip)"
                />
              </g>
            )
          })}
          <g className="drops" aria-hidden="true" />
          {mode === 'long' &&
            map.edges
              .filter((e) => (e.median_hours ?? 0) >= 24 && (!lit || lit.has(e.id)))
              .map((e) => {
                const p = e.points[Math.floor(e.points.length / 2)]
                return (
                  <text key={e.id} x={p.x + 7} y={p.y + 4} className="edge-label">
                    {days(e.median_hours)}
                  </text>
                )
              })}
          {map.nodes.map((n) => {
            const on = !litNodes || litNodes.has(n.id)
            if (n.id === START || n.id === END) {
              return (
                <g key={n.id} className={on ? '' : 'off'}>
                  <circle cx={n.x} cy={n.y} r="8" fill={n.id === START ? 'var(--ink)' : 'var(--surface)'} stroke="var(--ink)" strokeWidth="3" />
                  <text x={n.x + 15} y={n.y + 4} className="node-sub">
                    {name(n.id)}
                  </text>
                </g>
              )
            }
            const lines = wrap(name(n.id))
            const [x, y] = [n.x - n.w / 2, n.y - n.h / 2]
            return (
              <g key={n.id} className={`node ${on ? '' : 'off'} ${hover === n ? 'hot' : ''}`} onPointerEnter={() => setHover(n)} onPointerLeave={() => setHover(null)}>
                <rect x={x} y={y} width={n.w} height={n.h} rx="4" fill="var(--surface)" stroke="var(--line-strong)" />
                <path d={`M${x + 4} ${y}h${n.w - 8}a4 4 0 0 1 4 4v7h${-n.w}v-7a4 4 0 0 1 4 -4z`} fill={`var(--c-${n.stage})`} />
                {lines.map((l, i) => (
                  <text key={i} x={n.x} y={y + (lines.length === 1 ? 30 : 23) + i * 13} textAnchor="middle" className="node-name">
                    {l}
                  </text>
                ))}
                <text x={n.x} y={y + (lines.length === 1 ? 47 : 51)} textAnchor="middle" className="node-sub">
                  {f.n(n.n)}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
      {!reduced && (
        <button type="button" className="quiet" onClick={() => setMoving(!moving)}>
          {moving ? t.ui.pause : t.ui.play}
        </button>
      )}
    </div>
  )
}
