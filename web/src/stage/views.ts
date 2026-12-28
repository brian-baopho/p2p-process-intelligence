// The pictures behind the story: paths, a mirror of two waiting times, a heatmap, clouds of
// vendors, and a board of several pictures at once. All of them are made of the same items.

import { hash, INK, makeFormation } from '../crowd/formation.ts'
import { MOST_ROADS, ON_ROAD, ROAD_SIZE, setRoad } from '../crowd/walk.ts'
import type { Items } from '../data/items.ts'
import { clamp, leave, oneInk, roomy, sortInto, stand, type Anchor, type Picture, type Rect, type Room } from './pictures.ts'

export interface Rail {
  id: string
  /** Number of steps, and which of them change something. */
  steps: boolean[]
  n: number
}

/** The most common paths, one below the other. The longer a rail, the more steps it has; the thicker, the more items take it. */
export function railsScene(items: Items, room: Room, rails: Rail[], railOf: (i: number) => number): Picture {
  const f = leave(items, room)
  f.walks = true
  f.roads = new Float32Array(MOST_ROADS * ROAD_SIZE)
  const { phone } = room
  const left = phone ? 0 : 168
  const foot = phone ? 4 : 8
  const row = Math.min(phone ? 112 : 104, (room.h - foot) / Math.max(1, rails.length))
  const most = Math.max(2, ...rails.map((x) => x.steps.length))
  const tail = phone ? 10 : 70
  const step = Math.min(phone ? 90 : 170, (room.w - left - tail - 14) / (most - 1))
  const biggest = Math.max(1, ...rails.map((x) => x.n / Math.max(1, x.steps.length - 1)))
  const anchors: Anchor[] = []
  const rings: Picture['rings'] = []
  const areas: Picture['areas'] = []
  rails.forEach((rail, k) => {
    const top = room.y + k * row
    const y = top + (phone ? 38 : 26)
    const x0 = room.x + left + 8
    const x1 = x0 + step * Math.max(1, rail.steps.length - 1)
    const thick = (phone ? 9 : 14) * Math.sqrt(rail.n / Math.max(1, rail.steps.length - 1) / biggest)
    setRoad(f.roads!, k, [x0, y, x0 + (x1 - x0) / 3, y, x0 + ((x1 - x0) * 2) / 3, y, x1, y], Math.max(1.4, thick), clamp(2600 / (x1 - x0), 2, 40))
    areas.push({ id: rail.id, x: room.x - 8, y: top, w: room.w + 16, h: row })
    if (phone) {
      anchors.push({ id: rail.id, x: room.x, y: top + 2, align: 'left', valign: 'top', flat: true, max: room.w })
      anchors.push({ id: `${rail.id}:way`, x: room.x, y: y + 15, align: 'left', valign: 'top', max: room.w })
    } else anchors.push({ id: rail.id, x: room.x, y, align: 'left', valign: 'middle', max: left - 24 })
    rail.steps.forEach((change, s) => {
      const x = x0 + s * step
      rings.push({ id: `${rail.id}:${s}`, x, y, size: phone ? 9 : 13, ink: change ? 1 : INK.strong })
      if (!phone) anchors.push({ id: `${rail.id}:${s}`, x: s ? x : x - 7, y: y + Math.max(14, thick + 5), align: s ? 'center' : 'left', valign: 'top', max: step - 10 })
    })
  })
  const size = (phone ? 1.35 : 1.7) * roomy(items.n)
  for (let i = 0; i < items.n; i++) {
    const on = railOf(i)
    if (on < 0) continue
    const k = 4 * i
    f.place[k] = hash(i + 31)
    f.place[k + 1] = 0.9 * (hash(i) + hash(i + 7_919) - 1)
    f.place[k + 2] = on
    f.place[k + 3] = 0
    const ink = oneInk(items.bits[i], i)
    f.look[k] = ON_ROAD
    f.look[k + 1] = ink
    f.look[k + 2] = clamp((ink ? 1.25 : 1) * size * 8, 5, 60)
    f.look[k + 3] = 255
  }
  return { formation: f, anchors, rings, areas }
}

export interface MirrorSide {
  id: string
  median: number
}

/** Two groups against each other on one scale of days: one grows up, the other down. The same height means the same share of the group, whatever its size. */
export function mirrorScene(items: Items, room: Room, days: Float64Array, sideOf: (i: number) => number, last: number, inkOf: (i: number) => number, sides: [MirrorSide, MirrorSide]): Picture {
  const f = leave(items, room)
  const bins = Math.min(last, Math.floor(room.w / (room.phone ? 3 : 5)))
  const per = last / bins
  const sorted = sortInto(
    items.n,
    2 * bins,
    (i) => {
      const s = sideOf(i)
      return s >= 0 && days[i] >= 0 && days[i] < last ? s * bins + Math.floor(days[i] / per) : -1
    },
    inkOf,
  )
  const foot = 50
  const h = (room.h - foot) / 2
  const mid = room.y + h
  const w = room.w / bins
  const anchors: Anchor[] = []
  const rules: Picture['rules'] = [{ x1: room.x, y1: mid, x2: room.x + room.w, y2: mid }]
  const x = (d: number) => room.x + (Math.min(d, last) / last) * room.w
  const size = [sorted.from[bins] - sorted.from[0], sorted.from[2 * bins] - sorted.from[bins]].map((n) => Math.max(1, n))
  let peak = 0
  for (let b = 0; b < 2 * bins; b++) peak = Math.max(peak, (sorted.from[b + 1] - sorted.from[b]) / size[b < bins ? 0 : 1])
  sides.forEach((side, s) => {
    const most = Math.max(1, peak * size[s])
    const high = h - 40
    const pitch = Math.sqrt((w * high) / most)
    for (let b = 0; b < bins; b++) {
      const [from, to] = [sorted.from[s * bins + b], sorted.from[s * bins + b + 1]]
      const tall = ((to - from) / most) * high
      stand(f, sorted.index, from, to, { x: room.x + b * w, y: s ? mid + 3 : mid - 3 - tall, w, h: tall }, inkOf, 'up', Math.max(1.2, pitch))
    }
    const at = x(side.median)
    rules.push({ x1: at, y1: s ? mid : mid - h + 6, x2: at, y2: s ? mid + h - 6 : mid, strong: true })
    const far = room.x + room.w - at < 190
    anchors.push({ id: side.id, x: far ? at - 9 : at + 9, y: s ? mid + h - 6 : mid - h + 4, align: far ? 'right' : 'left', valign: s ? 'bottom' : 'top', max: room.phone ? 190 : 300 })
  })
  const step = last > 100 ? 30 : last > 40 ? 10 : 5
  for (let d = 0; d <= last; d += step) anchors.push({ id: `day:${d}`, x: x(d), y: mid + h + 6, align: d === 0 ? 'left' : 'center', valign: 'top' })
  anchors.push({ id: 'axis', x: room.x, y: mid + h + 26, align: 'left', valign: 'top', max: room.w })
  return { formation: f, anchors, rules }
}

export interface Grid {
  rows: number
  cols: number
  /** Row and column of an item, or -1. */
  rowOf(i: number): number
  colOf(i: number): number
  /** 0 = not in the picture, 1 = belongs there, 2 = counts. */
  is(i: number): number
  /** The cell the picture is about, as row * cols + col. */
  best?: number
}

/**
 * A heatmap whose cells fill up like a thermometer: every dot of a cell is one of its items, and the
 * coloured ones take exactly their share of the width. Cells with few items look as thin as they are.
 */
export function gridScene(items: Items, room: Room, grid: Grid, inkOf: (i: number) => number): Picture {
  const f = leave(items, room)
  const { rows, cols } = grid
  const cells = rows * cols
  const sorted = sortInto(
    items.n,
    2 * cells,
    (i) => {
      const is = grid.is(i)
      if (!is) return -1
      const [a, b] = [grid.rowOf(i), grid.colOf(i)]
      return a < 0 || b < 0 ? -1 : 2 * (a * cols + b) + (is === 2 ? 0 : 1)
    },
    (i) => (grid.is(i) === 2 ? inkOf(i) : 0),
  )
  const { phone } = room
  const left = phone ? 0 : Math.min(210, room.w * 0.24)
  // A name such as "Invoice may come first" takes three lines on a phone.
  const head = phone ? 76 : 42
  const gapX = phone ? 7 : 16
  const w = (room.w - left - gapX * (cols - 1)) / cols
  const row = Math.min(phone ? 72 : 74, (room.h - head) / Math.max(1, rows))
  const text = phone ? 40 : 19
  const band = Math.min(phone ? 20 : 34, row - text - 8)
  const anchors: Anchor[] = []
  const areas: Picture['areas'] = []
  const shapes: Picture['shapes'] = []
  const rules: Picture['rules'] = []
  for (let b = 0; b < cols; b++) anchors.push({ id: `col:${b}`, x: room.x + left + b * (w + gapX), y: room.y + head - 12, align: 'left', valign: 'bottom', max: w + (phone ? 4 : 8) })
  for (let a = 0; a < rows; a++) {
    const y = room.y + head + a * row
    if (phone) anchors.push({ id: `row:${a}`, x: room.x, y: y - 1, align: 'left', valign: 'top', max: room.w })
    else anchors.push({ id: `row:${a}`, x: room.x, y: y + text + band / 2, align: 'left', valign: 'middle', max: left - 16 })
    for (let b = 0; b < cols; b++) {
      const cell = a * cols + b
      const [from, mid, to] = [sorted.from[2 * cell], sorted.from[2 * cell + 1], sorted.from[2 * cell + 2]]
      const n = to - from
      if (!n) continue
      const x = room.x + left + b * (w + gapX)
      const r: Rect = { x, y: y + text, w, h: band }
      const cut = ((mid - from) / n) * w
      stand(f, sorted.index, from, mid, { ...r, w: Math.max(cut, mid > from ? 2 : 0) }, inkOf, 'across', 4)
      stand(f, sorted.index, mid, to, { ...r, x: x + cut, w: w - cut }, () => INK.calm, 'across', 4)
      anchors.push({ id: `cell:${a}:${b}:value`, x, y: y + text - 3, align: 'left', valign: 'bottom', max: w })
      areas.push({ id: `cell:${a}:${b}`, x: x - gapX / 2, y: y + (phone ? 20 : 0), w: w + gapX, h: row - (phone ? 20 : 0) })
      if (cell === grid.best) rules.push({ x1: x, y1: y + text + band + 4, x2: x + w, y2: y + text + band + 4, strong: true })
    }
  }
  return { formation: f, anchors, areas, shapes, rules }
}

export interface Cloud {
  id: string
  /** Items in it, and the share that counts. */
  n: number
  value: number
}

/**
 * One round cloud per vendor: further right means more items, higher means that a larger share of them
 * has the problem. Every cloud is made of the vendor's items, the ones with the problem in its middle.
 */
export function cloudsScene(items: Items, room: Room, clouds: Cloud[], cloudOf: (i: number) => number, inkOf: (i: number) => number, o: { usual: number; named: string[] }): Picture {
  const f = leave(items, room)
  const sorted = sortInto(items.n, clouds.length, cloudOf, (i) => (inkOf(i) ? 0 : 1))
  const { phone } = room
  const left = phone ? 34 : 52
  const foot = phone ? 52 : 34
  const box: Rect = { x: room.x + left, y: room.y + 12, w: room.w - left, h: room.h - foot - 12 }
  const top = Math.min(1, Math.max(0.1, ...clouds.map((x) => x.value)) * 1.04)
  const [low, high] = [Math.min(...clouds.map((x) => x.n)), Math.max(2, ...clouds.map((x) => x.n))]
  const all = clouds.reduce((a, x) => a + x.n, 0)
  const spot = Math.min(phone ? 5 : 7, Math.sqrt((0.2 * box.w * box.h) / Math.max(1, all)))
  const radius = (n: number) => Math.max(phone ? 2 : 2.4, spot * Math.sqrt(n / Math.PI))
  const edge = radius(high) + 2
  const scale = Math.log(high / Math.max(1, low)) || 1
  const xOf = (n: number) => box.x + 6 + (Math.log(n / Math.max(1, low)) / scale) * (box.w - 12 - edge)
  const yOf = (v: number) => box.y + box.h - (v / top) * (box.h - 8)
  const anchors: Anchor[] = []
  const areas: Picture['areas'] = []
  const rules: Picture['rules'] = [{ x1: box.x, y1: yOf(0) + 1, x2: box.x + box.w, y2: yOf(0) + 1 }]
  const step = top > 0.6 ? 0.25 : top > 0.25 ? 0.1 : 0.05
  for (let v = 0; v <= top + 1e-9; v += step) {
    anchors.push({ id: `share:${Math.round(100 * v)}`, x: box.x - 10, y: yOf(v), align: 'right', valign: 'middle' })
    if (v) rules.push({ x1: box.x, y1: yOf(v), x2: box.x + box.w, y2: yOf(v) })
  }
  rules.push({ x1: box.x, y1: yOf(o.usual), x2: box.x + box.w, y2: yOf(o.usual), strong: true })
  anchors.push({ id: 'usual', x: box.x + box.w, y: yOf(o.usual) - 5, align: 'right', valign: 'bottom', max: 220 })
  anchors.push({ id: 'axis', x: box.x, y: box.y + box.h + 10, align: 'left', valign: 'top', max: box.w })
  const turn = Math.PI * (3 - Math.sqrt(5))
  // Names go to the right of their cloud, else to the left; where there is no room, the tap still tells it.
  const taken: Rect[] = []
  const free = (r: Rect) => r.x >= room.x && r.x + r.w <= room.x + room.w && !taken.some((t) => r.x < t.x + t.w && t.x < r.x + r.w && r.y < t.y + t.h && t.y < r.y + r.h)
  clouds.forEach((c, k) => {
    const [x, y] = [xOf(c.n), Math.min(yOf(c.value), box.y + box.h - 3)]
    const [from, to] = [sorted.from[k], sorted.from[k + 1]]
    const r = radius(c.n)
    const gap = r / Math.sqrt(Math.max(1, to - from))
    for (let j = from; j < to; j++) {
      const i = sorted.index[j]
      const p = 4 * i
      const way = r * Math.sqrt((j - from + 0.5) / (to - from))
      const angle = (j - from) * turn
      f.place[p] = x + way * Math.cos(angle)
      f.place[p + 1] = y + way * Math.sin(angle)
      f.place[p + 2] = f.place[p + 3] = 0
      f.look[p] = 0
      f.look[p + 1] = inkOf(i) || INK.calm
      f.look[p + 2] = clamp(gap * 1.7 * 8, 6, 60)
      f.look[p + 3] = 255
    }
    areas.push({ id: c.id, x: x - Math.max(r, 9), y: y - Math.max(r, 9), w: 2 * Math.max(r, 9), h: 2 * Math.max(r, 9) })
    if (o.named.includes(c.id)) {
      const [w, h] = phone ? [92, 32] : [104, 38]
      const [right, before] = [{ x: x + r + 6, y: y - h / 2, w, h }, { x: x - r - 6 - w, y: y - h / 2, w, h }]
      const at = free(right) ? right : free(before) ? before : null
      if (at) {
        taken.push(at)
        anchors.push({ id: c.id, x: at === right ? at.x : at.x + w, y, align: at === right ? 'left' : 'right', valign: 'middle', max: 180 })
      }
    }
  })
  // The small ones lie on top, so a finger finds them first.
  areas.sort((a, b) => a.w - b.w)
  return { formation: f, anchors, areas, rules }
}

export interface Piece {
  /** Goes in front of every id of the picture. */
  id: string
  /** Where it stands, inside the room of the board. */
  at: Rect
  /** Room between the title and the picture, for names that stand above it. */
  gap?: number
  build(room: Room): Picture
}

/** Several pictures on one stage. `owner` says for every item which of them it stands in; 255 = none. */
export function boardScene(n: number, room: Room, pieces: Piece[], owner: Uint8Array): Picture {
  const f = makeFormation(n)
  const out: Picture = { formation: f, anchors: [], areas: [], rules: [], shapes: [], rings: [], arrows: [] }
  const away = leave({ n } as Items, room)
  f.place.set(away.place)
  f.look.set(away.look)
  pieces.forEach((piece, k) => {
    const p = piece.build({ ...room, ...piece.at })
    const g = p.formation
    for (let i = 0; i < n; i++) {
      if (owner[i] !== k) continue
      for (let d = 4 * i; d < 4 * i + 4; d++) {
        f.place[d] = g.place[d]
        f.look[d] = g.look[d]
      }
    }
    const own = (id: string) => `${piece.id}/${id}`
    out.anchors.push({ id: own('title'), x: piece.at.x, y: piece.at.y - 12 - (piece.gap ?? 0), align: 'left', valign: 'bottom', max: piece.at.w }, ...p.anchors.map((a) => ({ ...a, id: own(a.id) })))
    out.areas!.push(...(p.areas ?? []).map((a) => ({ ...a, id: own(a.id) })))
    out.rules!.push(...(p.rules ?? []))
    out.shapes!.push(...(p.shapes ?? []))
    out.narrow ||= p.narrow
  })
  return out
}

export interface Star {
  id: string
  /** Where it stands, as a share of the room, and its size as a share of the shorter side. */
  x: number
  y: number
  r: number
  /** Share of the dots that stand in it; 0 = a small table, only a name with a ring. */
  part: number
  /** The colour of all its dots; without one, each dot shows the problem of its item. */
  ink?: number
}

/** The tables of a data model: the facts are discs of dots, and the dots of the small tables stream to them. */
export function starScene(items: Items, room: Room, stars: Star[], links: [string, string][]): Picture {
  const f = leave(items, room)
  f.walks = true
  f.roads = new Float32Array(MOST_ROADS * ROAD_SIZE)
  const { phone } = room
  const box: Rect = { x: room.x + (phone ? 4 : 10), y: room.y + 16, w: room.w - (phone ? 8 : 20), h: room.h - 50 }
  const size = Math.min(box.w, box.h)
  const at = new Map(stars.map((s) => [s.id, { ...s, x: box.x + s.x * box.w, y: box.y + s.y * box.h, r: s.r * size }]))
  const anchors: Anchor[] = []
  const rings: Picture['rings'] = []
  for (const s of at.values()) {
    if (s.part) anchors.push({ id: s.id, x: s.x, y: s.y + s.r + 8, align: 'center', valign: 'top', max: 200 })
    else {
      rings.push({ id: s.id, x: s.x, y: s.y, size: phone ? 11 : 14, ink: INK.strong })
      const edge = s.x < box.x + 60 ? 'left' : s.x > box.x + box.w - 60 ? 'right' : 'center'
      anchors.push({ id: s.id, x: edge === 'left' ? s.x - 6 : edge === 'right' ? s.x + 6 : s.x, y: s.y + 11, align: edge, valign: 'top', max: phone ? 104 : 150 })
    }
  }
  links.forEach(([from, to], k) => {
    const [a, b] = [at.get(from)!, at.get(to)!]
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const [x, y] = [b.x - ((b.x - a.x) / long) * b.r * 0.92, b.y - ((b.y - a.y) / long) * b.r * 0.92]
    const [x0, y0] = [a.x + ((b.x - a.x) / long) * a.r * 0.92, a.y + ((b.y - a.y) / long) * a.r * 0.92]
    setRoad(f.roads!, k, [x0, y0, x0 + (x - x0) / 3, y0 + (y - y0) / 3, x0 + ((x - x0) * 2) / 3, y0 + ((y - y0) * 2) / 3, x, y], phone ? 2 : 2.6, clamp(1500 / long, 2, 20))
  })
  const discs = [...at.values()].filter((s) => s.part)
  const dot = roomy(items.n)
  const onRoad = 0.04
  /** Where an item stands: in a disc (0, 1, …) or, below 0, on its way to one. */
  const placeOf = (i: number) => {
    let pick = hash(i + 4_211)
    if (pick < onRoad) return -1
    pick = (pick - onRoad) / (1 - onRoad)
    return Math.max(0, discs.findIndex((d) => (pick -= d.part) < 0))
  }
  // Ring after ring: each colour takes its share of the disc, with the calm items outside.
  const sorted = sortInto(items.n, discs.length, placeOf, (i) => oneInk(items.bits[i], i) || 31)
  const turn = Math.PI * (3 - Math.sqrt(5))
  discs.forEach((s, d) => {
    const [from, to] = [sorted.from[d], sorted.from[d + 1]]
    for (let j = from; j < to; j++) {
      const k = 4 * sorted.index[j]
      const way = s.r * Math.sqrt((j - from + 0.5) / (to - from))
      f.place[k] = s.x + way * Math.cos(j * turn)
      f.place[k + 1] = s.y + way * Math.sin(j * turn)
      f.look[k] = 0
      f.look[k + 1] = s.ink ?? oneInk(items.bits[sorted.index[j]], sorted.index[j])
      f.look[k + 2] = clamp(1.3 * dot * 8, 5, 60)
    }
  })
  for (let i = 0; i < items.n; i++) {
    const k = 4 * i
    f.look[k + 3] = 255
    if (placeOf(i) >= 0) continue
    f.look[k + 1] = INK.calm
    f.place[k] = hash(i + 31)
    f.place[k + 1] = 0.9 * (hash(i) + hash(i + 7_919) - 1)
    f.place[k + 2] = Math.floor((hash(i + 4_211) / onRoad) * links.length)
    f.look[k] = ON_ROAD
    f.look[k + 2] = clamp(1.4 * dot * 8, 6, 60)
  }
  return { formation: f, anchors, rings }
}
