// The picture the app opens with: 100 drops, one for every hundredth paid item. White drops run
// straight from order to payment; the others leave the channel, go back, and come late. The
// split follows the data and the filters, the speed is only for show.

import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state.tsx'
import { useReducedMotion, useWidth } from './base.tsx'

const STOPS = [0.12, 0.37, 0.62, 0.87]
const TRAVEL = 17 // seconds for a straight run
const LANE = 0.27
const LOW = 0.86

interface Track {
  /** x and y as shares of the canvas, evenly spaced along the way. */
  xs: Float32Array
  ys: Float32Array
  length: number
}

type Pt = [number, number]
const bezier = (a: Pt, b: Pt, c: Pt, d: Pt, n = 40): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n
    const u = 1 - t
    const mix = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]
    return [mix(0), mix(1)]
  })

/** Points at equal times: below the lane a drop moves slower, because a detour is waiting time. */
function resample(points: Pt[], w: number, h: number): Track {
  const n = 400
  const at = [0]
  for (let i = 1; i < points.length; i++) {
    const slow = 1 + 2.4 * Math.min(1, Math.max(0, (points[i][1] - LANE - 0.08) / 0.2))
    at.push(at[i - 1] + slow * Math.hypot((points[i][0] - points[i - 1][0]) * w, (points[i][1] - points[i - 1][1]) * h))
  }
  const length = at[at.length - 1]
  const xs = new Float32Array(n)
  const ys = new Float32Array(n)
  let k = 0
  for (let i = 0; i < n; i++) {
    const s = (i / (n - 1)) * length
    while (k < at.length - 2 && at[k + 1] < s) k++
    const part = at[k + 1] > at[k] ? (s - at[k]) / (at[k + 1] - at[k]) : 0
    xs[i] = points[k][0] + (points[k + 1][0] - points[k][0]) * part
    ys[i] = points[k][1] + (points[k + 1][1] - points[k][1]) * part
  }
  return { xs, ys, length }
}

function tracks(w: number, h: number) {
  const straight = resample([[-0.02, LANE], [1.02, LANE]], w, h)
  // Leave after a stop, dip, come back before it, and pass it a second time.
  const loops = STOPS.slice(1).map((s) => {
    const out = s + 0.035
    const back = s - 0.135
    const mid = (out + back) / 2
    return resample(
      [
        [-0.02, LANE],
        [out - 0.03, LANE],
        ...bezier([out - 0.03, LANE], [out + 0.05, LANE], [out + 0.04, LOW], [mid, LOW]),
        ...bezier([mid, LOW], [back - 0.05, LOW], [back - 0.06, LANE], [back + 0.03, LANE]),
        [1.02, LANE],
      ],
      w,
      h,
    )
  })
  return { straight, loops }
}

/** Always the same scatter, so a redraw does not reshuffle the drops. */
function noise(i: number): number {
  const x = Math.sin(i * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}

export function LivingFlow({ clean }: { clean: number }) {
  const { t, f, theme } = useApp()
  const reduced = useReducedMotion()
  const [paused, setPaused] = useState(false)
  const [ref, width] = useWidth<HTMLDivElement>(1200)
  const canvas = useRef<HTMLCanvasElement>(null)
  const clock = useRef(40)
  const height = width < 640 ? 210 : Math.min(300, Math.max(230, width * 0.21))
  const still = paused || reduced
  const nClean = Math.round(clean * 100)

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const ratio = Math.min(2, devicePixelRatio || 1)
    el.width = width * ratio
    el.height = height * ratio
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const { straight, loops } = tracks(width, height)
    const css = getComputedStyle(el)
    const [drop, detour, lane] = ['--drop', '--drop-detour', '--lane'].map((v) => css.getPropertyValue(v).trim())
    const channel = height * 0.36
    const size = Math.max(4.2, Math.min(7.5, width / 170))
    // Spread the detours evenly between the straight drops. The ratio differs from the one that
    // sets the starting points below, otherwise all detours would travel in one bunch.
    const order = Array.from({ length: 100 }, (_, i) => i).sort((a, b) => ((a * 0.754878) % 1) - ((b * 0.754878) % 1))
    const isDetour = new Array<boolean>(100).fill(false)
    order.slice(0, 100 - nClean).forEach((i) => (isDetour[i] = true))

    const draw = () => {
      ctx.clearRect(0, 0, width, height)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = lane
      ctx.lineWidth = channel
      ctx.beginPath()
      ctx.moveTo(-channel, LANE * height)
      ctx.lineTo(width + channel, LANE * height)
      ctx.stroke()
      if (nClean < 100) {
        ctx.lineWidth = Math.max(14, channel * 0.22)
        for (const l of loops) {
          ctx.beginPath()
          for (let i = 0; i < l.xs.length; i++) {
            if (l.ys[i] > LANE + 0.13) ctx.lineTo(l.xs[i] * width, l.ys[i] * height)
          }
          ctx.stroke()
        }
      }
      for (let i = 0; i < 100; i++) {
        const track = isDetour[i] ? loops[i % loops.length] : straight
        const seconds = TRAVEL * (track.length / straight.length)
        const p = (clock.current / seconds + i * 0.618034) % 1
        const k = p * (track.xs.length - 1)
        const a = Math.floor(k)
        const b = Math.min(a + 1, track.xs.length - 1)
        const px = track.xs[a] + (track.xs[b] - track.xs[a]) * (k - a)
        const py = track.ys[a] + (track.ys[b] - track.ys[a]) * (k - a)
        const depth = Math.max(0, Math.min(1, (py - LANE) / (LOW - LANE)))
        const spread = (noise(i) - 0.5) * (channel - size * 3) * (1 - depth * 0.9)
        ctx.fillStyle = isDetour[i] ? detour : drop
        ctx.beginPath()
        ctx.arc(px * width, py * height + spread, size * (0.8 + noise(i + 200) * 0.4), 0, 7)
        ctx.fill()
      }
    }

    draw()
    if (still) return
    let frame = 0
    let before = 0
    let visible = true
    const tick = (now: number) => {
      if (before) clock.current += Math.min(0.05, (now - before) / 1000)
      before = now
      draw()
      frame = visible ? requestAnimationFrame(tick) : 0
    }
    const watch = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !frame) {
        before = 0
        frame = requestAnimationFrame(tick)
      }
    })
    watch.observe(el)
    frame = requestAnimationFrame(tick)
    return () => {
      visible = false
      cancelAnimationFrame(frame)
      watch.disconnect()
    }
  }, [width, height, nClean, still, theme])

  const names = [t.stage.order, t.stage.receipt, t.stage.invoice, t.stage.payment]
  return (
    <div className="flow">
      <div className="flow-stops" aria-hidden="true">
        {names.map((n, i) => (
          <span key={n} style={{ left: `${STOPS[i] * 100}%` }}>
            {n}
          </span>
        ))}
      </div>
      <div ref={ref} style={{ height }}>
        <canvas ref={canvas} style={{ width: '100%', height }} role="img" aria-label={t.ui.briefing.flowLabel(f.n(nClean), f.n(100 - nClean))} />
      </div>
      <div className="flow-key">
        <span>
          <i className="drop" /> {t.ui.briefing.keyClean(f.n(nClean))}
        </span>
        <span>
          <i className="drop detour" /> {t.ui.briefing.keyDetour(f.n(100 - nClean))}
        </span>
        {!reduced && (
          <button type="button" onClick={() => setPaused(!paused)}>
            {paused ? t.ui.play : t.ui.pause}
          </button>
        )}
      </div>
    </div>
  )
}
