// The stage: the crowd on a canvas, with the texts that belong to it on top. On wide screens it
// covers the whole window and the page only leaves a hole for the picture; on phones it is a box
// of its own.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from 'react'
import type { PictureSpec } from '../answer/types.ts'
import { createCrowd, type CrowdView } from '../crowd/crowd.ts'
import { INK, type Formation } from '../crowd/formation.ts'
import { ANY_CHECK } from '../data/items.ts'
import { spread, type Anchor, type Picture, type Room } from '../stage/pictures.ts'
import { named } from '../text/names.ts'
import { ui } from '../text/ui.ts'
import { RichText, useSpeech } from './Rich.tsx'
import { useApp, useStore } from './store.ts'

interface Placed {
  spec: PictureSpec
  picture: Picture
  room: Room
  /** Labels stay as long as only a visitor's switch changes the numbers in them. */
  turn: number
}

/** A new crowd needs a new canvas, also when a file is read again with other columns. */
const ids = new WeakMap<object, number>()
let last = 0
const idOf = (o: object) => ids.get(o) ?? (ids.set(o, ++last), last)

const PHONE = 760
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Colour of a label's dot; the CSS variables hold the same inks as the palette of the crowd. */
export const inkVar = (ink: number): string => {
  const one = [1, 2, 4, 8].indexOf(ink & ANY_CHECK)
  const named: Record<number, string> = { [INK.calm]: 'var(--calm-dot)', [INK.back]: 'var(--ink-back)', [INK.pale]: 'var(--ink-pale)' }
  return ink < 16 && one >= 0 ? `var(--ink-${one})` : (named[ink] ?? 'var(--ink)')
}

/**
 * How long the words are is only known once they stand there. Labels move back in from the edge.
 * Of the repeated ones, such as the value on every bar, those that touch a neighbour first lose
 * their small words and then go; the taller bar comes first, on the map the busier road. All values
 * are also in the table.
 */
function tidy(labels: HTMLElement) {
  const edge = labels.getBoundingClientRect()
  const range = document.createRange()
  const words = (el: HTMLElement) => (range.selectNodeContents(el), range.getBoundingClientRect())
  const all = [...labels.querySelectorAll<HTMLElement>('.label')]
  const small = (el: HTMLElement) => el.querySelector<HTMLElement>('small')
  for (const el of all) {
    el.style.translate = el.style.visibility = ''
    small(el)?.style.removeProperty('display')
  }
  const kept: DOMRect[] = []
  const repeated: { el: HTMLElement; r: DOMRect; day: boolean; road: boolean }[] = []
  for (const el of all) {
    const r = words(el)
    if (/:value$|^day:/.test(el.dataset.id!)) {
      repeated.push({ el, r, day: el.dataset.id!.startsWith('day:'), road: el.dataset.id!.includes('>') })
      continue
    }
    const by = Math.max(0, edge.left + 6 - r.left) - Math.max(0, r.right - (edge.right - 6))
    if (by) el.style.translate = `${by}px`
    kept.push(by ? words(el) : r)
  }
  const fits = (r: DOMRect) =>
    r.left > edge.left && r.right < edge.right && !kept.some((k) => Math.min(k.right, r.right) - Math.max(k.left, r.left) > -3 && Math.min(k.bottom, r.bottom) - Math.max(k.top, r.top) > 3)
  for (const { el, r } of repeated.sort((a, b) => (a.road && b.road ? 0 : a.day && b.day ? a.r.left - b.r.left : a.r.top - b.r.top))) {
    let at = r
    const extra = small(el)
    if (extra && !fits(at)) {
      extra.style.display = 'none'
      at = words(el)
    }
    if (fits(at)) kept.push(at)
    else el.style.visibility = 'hidden'
  }
}

/** `rim` is the paper around a sign: its words, not its edge, stand where the anchor says. */
const place = (a: Anchor, rim = 0): CSSProperties => ({
  left: a.x,
  top: a.y,
  maxWidth: a.max,
  textAlign: a.align,
  transform: `translate(${a.align === 'left' ? `${-rim}px` : a.align === 'right' ? `calc(-100% + ${rim}px)` : '-50%'}, ${a.valign === 'bottom' ? -100 : a.valign === 'top' ? 0 : -50}%)`,
})

export function Stage({ picture, index, intro, hold = 0, swift, hole, children, onHere, onOut, onSpot }: {
  picture: PictureSpec | null
  /** Which items the picture is about, when it is only a part of the company. */
  index?: Uint32Array
  /** Shown first, for a moment: everybody in line. */
  intro?: PictureSpec | null
  /** For how long, in milliseconds. */
  hold?: number
  /** Straight and quick, for changes a visitor makes. */
  swift?: boolean
  hole: RefObject<HTMLElement | null>
  children?: ReactNode
  /** The first picture has been drawn. */
  onHere?(): void
  /** The crowd has begun to step out of line. */
  onOut?(): void
  /** Where in the window the picked dot stands. */
  onSpot?(p: { x: number; y: number } | null): void
}) {
  const store = useStore()
  const { data, theme, moving, marked, later } = useApp()
  const lang = useSpeech()
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const crowd = useRef<CrowdView | null>(null)
  const shown = useRef<{ spec: PictureSpec | null; room: Room | null }>({ spec: null, room: null })
  const turn = useRef({ n: 0, began: 0 })
  const [room, setRoom] = useState<Room | null>(null)
  const [placed, setPlaced] = useState<Placed | null>(null)
  const labels = useRef<HTMLDivElement>(null)
  const [hint, setHint] = useState<{ i: number; x: number; y: number } | null>(null)
  const still = !moving || reduced()

  // Where the picture may stand. Read after every change of the page, before it is painted.
  useLayoutEffect(() => {
    const measure = () => {
      const b = box.current!.getBoundingClientRect()
      const phone = b.width < PHONE
      const h = hole.current?.getBoundingClientRect()
      const next: Room =
        phone || !h?.width
          ? { x: 18, y: 8, w: b.width - 36, h: b.height - 16, phone, ground: b.height + 12, width: b.width }
          : { x: h.left - b.left, y: h.top - b.top, w: h.width, h: h.height, phone, ground: h.bottom - b.top + 60, width: b.width }
      setRoom((r) => (r && (Object.keys(next) as (keyof Room)[]).every((k) => Math.abs(+r[k] - +next[k]) < 1) ? r : next))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box.current!)
    if (hole.current) watch.observe(hole.current)
    return () => watch.disconnect()
  }, [hole, picture])

  // One crowd per data set.
  const items = data?.items
  // A phone may take the graphics card away while another app is open. Then the crowd starts anew on
  // a fresh canvas, and does without the card when it refuses or goes missing again.
  const [round, setRound] = useState(0)
  useEffect(() => {
    const at = canvas.current
    if (!items || !at) return
    const force = new URLSearchParams(location.search).get('render')
    const anew = () => setRound((r) => r + 1)
    const lost = () => (document.hidden ? document.addEventListener('visibilitychange', anew, { once: true }) : anew())
    let c: CrowdView
    try {
      c = createCrowd(at, items.n, round > 1 ? 'cpu' : force)
    } catch {
      return setRound(2)
    }
    at.addEventListener('webglcontextlost', lost)
    crowd.current = c
    shown.current = { spec: null, room: null }
    if (import.meta.env.DEV) Object.assign(window, { crowd: c })
    return () => {
      at.removeEventListener('webglcontextlost', lost)
      document.removeEventListener('visibilitychange', anew)
      c.destroy()
      crowd.current = null
    }
  }, [items, round])

  useEffect(() => crowd.current?.theme(theme), [theme, items, round])
  // Everybody waits while a visitor looks at one of them.
  useEffect(() => crowd.current?.pace(still || marked >= 0 ? 0 : 1), [still, marked, items, round])
  useEffect(() => {
    crowd.current?.mark(marked)
    const p = marked >= 0 ? crowd.current?.locate(marked) : null
    const b = box.current!.getBoundingClientRect()
    onSpot?.(p ? { x: b.left + p.x, y: b.top + p.y } : null)
  }, [marked, items, round]) // eslint-disable-line

  // The picture itself: move the crowd whenever the picture or the room changes.
  useEffect(() => {
    const c = crowd.current
    if (!c || !room || !picture || room.w < 40 || room.h < 40) return
    const { clientWidth: w, clientHeight: h } = box.current!
    const same = shown.current.spec === picture
    const fresh = shown.current.spec === null
    c.resize(w, h, Math.min(devicePixelRatio || 1, 2))
    const above = picture.legend ? (room.phone ? 26 : 36) : 0
    const next = picture.build({ ...room, y: room.y + above, h: room.h - above })
    const whole = (f: Formation) => (index ? spread(f, index, data!.items.n, room) : f)
    const formation = whole(next.formation)
    let timer = 0
    if (!same && !swift) turn.current.n++
    const reveal = () => setPlaced({ spec: picture, picture: next, room, turn: turn.current.n })
    if (fresh) requestAnimationFrame(() => onHere?.())
    if (fresh && intro && !still) {
      c.show(whole(intro.build(room).formation), { ms: 0 })
      timer = window.setTimeout(() => {
        shown.current = { spec: picture, room }
        c.show(formation, { ms: 2600, swirl: 0 })
        reveal()
        onOut?.()
      }, hold)
      return () => clearTimeout(timer)
    }
    // A moment after the crowd has set off, a new text can move the room, or a switch the goal.
    const now = performance.now()
    if (same || (swift && now - turn.current.began < 150)) c.aim(formation)
    else c.show(formation, fresh || still ? { ms: 0 } : swift ? { ms: 1300, swirl: 0 } : { ms: 1900 })
    if (!same && !swift) turn.current.began = now
    shown.current = { spec: picture, room }
    reveal()
    if (fresh) onOut?.()
  }, [picture, room, items, round]) // eslint-disable-line

  // A magnifying glass for the mouse, and the name of the dot in its middle.
  const rest = useRef(0)
  const start = useRef<{ x: number; y: number; busy: boolean } | null>(null)
  const at = (e: PointerEvent) => {
    const b = canvas.current!.getBoundingClientRect()
    return { x: e.clientX - b.left, y: e.clientY - b.top }
  }
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || marked >= 0) return
    const p = at(e)
    crowd.current?.lens({ ...p, radius: 70 })
    setHint(null)
    clearTimeout(rest.current)
    rest.current = window.setTimeout(() => {
      const i = crowd.current?.pick(p.x, p.y, 7) ?? -1
      if (i >= 0) setHint({ i, ...p })
    }, 110)
  }
  const leave = () => {
    clearTimeout(rest.current)
    crowd.current?.lens(null)
    setHint(null)
  }
  const up = (e: PointerEvent) => {
    const from = start.current
    start.current = null
    if (!from) return
    const p = at(e)
    const dx = p.x - from.x
    if (e.pointerType !== 'mouse' && Math.abs(dx) > 60 && Math.abs(p.y - from.y) < 50) {
      box.current!.dispatchEvent(new CustomEvent('swipe', { detail: dx < 0 ? 1 : -1, bubbles: true }))
      return
    }
    // A tap beside the question field only leaves the field.
    if (from.busy || Math.hypot(dx, p.y - from.y) > 8) return
    const group = placed?.picture.areas?.find((r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h)
    const label = group && placed?.spec.labels[group.id]
    if (label?.tap) return store.tap(label.tap)
    const question = e.pointerType === 'mouse' ? undefined : label?.ask
    if (question) return store.ask(named(question, lang), { offered: true })
    const i = crowd.current?.pick(p.x, p.y, e.pointerType === 'mouse' ? 12 : 24) ?? -1
    leave()
    store.set({ marked: i === marked ? -1 : i, playing: false })
  }

  const current = placed && (placed.spec === picture || swift) ? placed : null
  useLayoutEffect(() => {
    if (labels.current) tidy(labels.current)
  }, [current])
  return (
    <div className="stage" ref={box} data-still={still || undefined}>
      <canvas
        key={`${items ? idOf(items) : 0} ${round}`}
        ref={canvas}
        role="img"
        aria-label={picture ? named(picture.alt, lang) : undefined}
        onPointerMove={move}
        onPointerLeave={leave}
        onPointerDown={(e) => (start.current = { ...at(e), busy: document.activeElement instanceof HTMLTextAreaElement })}
        onPointerUp={up}
      />
      {children}
      {current && (
        <div className="labels" ref={labels} key={`turn ${current.turn}`} data-dim={marked >= 0 || undefined}>
          {current.spec.legend && (
            <p className="legend" style={{ left: current.room.x, top: current.room.y, width: current.room.w }}>
              {current.spec.legend.map((l) => (
                <span key={l.ink}>
                  <i className="ink" style={{ background: inkVar(l.ink) }} />
                  {(current.room.phone && l.tiny) || l.text}
                </span>
              ))}
            </p>
          )}
          {current.picture.shapes?.map((r, k) => (
            <i key={k} className="shape" style={{ left: r.x, top: r.y, width: r.w, height: r.h, background: inkVar(r.ink) }} />
          ))}
          {current.picture.rules?.map((l, k) => (
            <i key={k} className={l.strong ? 'rule strong' : 'rule'} style={{ left: Math.min(l.x1, l.x2), top: Math.min(l.y1, l.y2), width: Math.max(1, Math.abs(l.x2 - l.x1)), height: Math.max(1, Math.abs(l.y2 - l.y1)) }} />
          ))}
          {current.picture.arrows && (
            <svg className="arrows" aria-hidden="true">
              {current.picture.arrows.map((a, k) => (
                <path key={k} d="M-4 -4.5 4 0 -4 4.5" transform={`translate(${a.x} ${a.y}) rotate(${a.turn})`} style={{ stroke: inkVar(a.ink) }} />
              ))}
            </svg>
          )}
          {current.picture.rings?.map((g) => (
            <i key={g.id} className="ring" style={{ left: g.x, top: g.y, width: g.size, height: g.size, borderColor: inkVar(g.ink) }} />
          ))}
          {current.picture.stops?.map((s) => (
            <i key={s.x} className="stop" style={{ left: s.x, top: s.y, height: s.down }} />
          ))}
          {current.picture.anchors.map((a) => {
            const l = current.spec.labels[a.id]
            if (!l) return null
            const short = current.room.phone || (current.picture.narrow && !a.id.endsWith(':value'))
            return (
              <div key={a.id} className={l.big ? 'label big' : l.stop ? 'label sign' : l.sign ? 'label step' : short && l.tiny ? 'label tiny' : 'label'} data-id={a.id} data-flat={a.flat} data-gone={l.gone} style={place(a, l.stop ? 7 : l.sign ? 5 : 0)}>
                {l.text.length > 0 && (
                  <b>
                    {l.ink !== undefined && <i className="ink" style={{ background: inkVar(l.ink) }} />}
                    {l.was && (
                      <>
                        <span className="unseen">{ui('before', lang)} </span>
                        <s>{l.was}</s>{' '}
                      </>
                    )}
                    <RichText text={(short && l.tiny) || l.text} ask={l.ask} tap={l.tap} />
                  </b>
                )}
                {l.small && (
                  <small>
                    <RichText text={l.small} ask={l.ask} />
                  </small>
                )}
              </div>
            )
          })}
        </div>
      )}
      {hint && later && marked < 0 && room && <later.ItemHint {...hint} width={room.width} />}
    </div>
  )
}
