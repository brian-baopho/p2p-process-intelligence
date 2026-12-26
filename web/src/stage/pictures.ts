// Where the crowd stands for each kind of answer. Every picture places all items: the ones the
// answer is about form it, the rest keep walking along a thin line underneath.

import { ANY_CHECK, NEVER, RULE_SHIFT, type Items, type Sketch } from '../data/items.ts'
import { hash, INK, makeFormation, type Formation } from '../crowd/formation.ts'
import { kindOf, WALKS, type Line } from '../crowd/walk.ts'
import { DAY } from '../engine/spans.ts'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The room a picture has, in CSS pixels. */
export interface Room extends Rect {
  phone: boolean
  /** Where the thin line of everybody else runs. */
  ground: number
  width: number
}

/** A place for a piece of text next to the dots; the text itself comes from the scene. */
export interface Anchor {
  id: string
  x: number
  y: number
  /** How the text sits on the point. */
  align: 'left' | 'center' | 'right'
  valign?: 'top' | 'middle' | 'bottom'
  /** Width the text may take. */
  max?: number
  /** The number and the small text side by side instead of one below the other. */
  flat?: boolean
}

export interface Picture {
  formation: Formation
  anchors: Anchor[]
  /** Straight hairlines: axes, medians. */
  rules?: Rule[]
  /** The columns are too narrow for the full names. */
  narrow?: boolean
}
export interface Rule {
  x1: number
  y1: number
  x2: number
  y2: number
  strong?: boolean
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
/** Bell-shaped noise around 0, always the same for the same item. */
const noise = (i: number) => hash(i) + hash(i + 7_919) + hash(i + 104_729) - 1.5

/** Vendor facts for the line; from the item times when there are any. */
export function sketchOf(items: Items): Sketch {
  const t = items.times!
  const v = items.dims.vendor
  const size = v.names.length
  const waits: number[][] = Array.from({ length: size }, () => [])
  const early: number[][] = Array.from({ length: size }, () => [])
  let first = Infinity
  let last = -Infinity
  for (let i = 0; i < items.n; i++) {
    if (t.po[i] === NEVER) continue
    const day = Math.floor(t.po[i] / DAY)
    first = Math.min(first, day)
    last = Math.max(last, day)
    if (t.goods[i] !== NEVER && t.goods[i] >= t.po[i]) waits[v.of[i]].push((t.goods[i] - t.po[i]) / DAY)
    if (t.bill[i] !== NEVER && t.bill[i] < t.po[i]) early[v.of[i]].push((t.po[i] - t.bill[i]) / DAY)
  }
  const middle = (a: number[]) => (a.length ? Math.round(a.sort((x, y) => x - y)[a.length >> 1]) : -1)
  if (first > last) first = last = 0
  const perDay = new Uint16Array(last - first + 1)
  for (let i = 0; i < items.n; i++) if (t.po[i] !== NEVER) perDay[Math.floor(t.po[i] / DAY) - first]++
  return { wait: Int32Array.from(waits, middle), early: Int32Array.from(early, middle), firstDay: first, ordersPerDay: perDay }
}

/** Phase of the calm items: the line pulses the way the orders came in, one beat per week. */
function rhythm(items: Items, sketch: Sketch): Float32Array {
  const days = sketch.ordersPerDay
  const out = new Float32Array(items.n)
  if (items.times) {
    const { po } = items.times
    for (let i = 0; i < items.n; i++) out[i] = po[i] === NEVER ? hash(i + 31) : (po[i] / DAY - sketch.firstDay) / days.length
    return out
  }
  // Before the dates arrive: the same number of dots per day, not yet the right ones.
  const upTo = new Float64Array(days.length)
  let sum = 0
  for (let d = 0; d < days.length; d++) upTo[d] = sum += days[d]
  for (let i = 0; i < items.n; i++) {
    const want = hash(i + 31) * sum
    let a = 0
    let b = days.length - 1
    while (a < b) {
      const m = (a + b) >> 1
      if (upTo[m] < want) a = m + 1
      else b = m
    }
    out[i] = (a + 0.35 + 0.4 * hash(i + 77)) / days.length
  }
  return out
}

/** Height of a label with two lines, and of the big one a picture is about. */
const LABEL = 44
const ACCENT = 58

export function lineIn(room: Room, vertical = room.phone): Line {
  if (vertical) {
    const across = room.x + room.w * 0.36
    const unit = (room.x + room.w - across) / 4.35
    // The loops reach up beyond the first step; the label above them should stay clear of the dots.
    const reach = clamp(2.1 * unit - 0.2 * (room.h - 2 * LABEL), 0, 0.12 * room.h)
    const top = room.y + LABEL + 2 + reach
    const bottom = room.y + room.h - LABEL + 6
    const at = [0, 1 / 3, 2 / 3, 1].map((k) => top + k * (bottom - top)) as Line['at']
    return { at, across, thick: 13, unit, vertical: true }
  }
  // Loops need 4.1 units above the line, early invoices 2.25 below it, and both ends a label. In a
  // narrow room the loops would reach over its left edge, so there everything gets smaller.
  const full = (room.h - 2 * LABEL) / 6.35
  const unit = Math.min(full, (0.2 * room.w + 40) / 2.3)
  const across = room.y + LABEL + 4.1 * unit + (full - unit) * 3.2
  const at = [0, 1 / 3, 2 / 3, 1].map((k) => room.x + k * room.w) as Line['at']
  return { at, across, thick: clamp(unit * 0.3, 12, 26), unit, vertical: false }
}

/**
 * The whole company on its way. `out` = false shows the plan: everybody in line.
 * `bits` may come from a "what if"; items without a problem fall back into line.
 */
/** A few hundred dots get more room each than a quarter of a million. */
const roomy = (n: number) => clamp((60_000 / n) ** 0.3, 1, 3.2)

export function lineScene(items: Items, sketch: Sketch, room: Room, o: { out?: boolean; bits?: Uint16Array; dim?: number } = {}): Picture {
  const { out = true, dim = 15 } = o
  const line = lineIn(room)
  const f = makeFormation(items.n, line)
  f.walks = true
  const bits = o.bits ?? items.bits
  const v = items.dims.vendor.of
  const vendors = items.dims.vendor.names.length
  const phase = rhythm(items, sketch)
  // Beads of one vendor follow each other at even distances, so that a vendor reads as a thread.
  const count = new Uint32Array(vendors)
  const seen = new Uint32Array(vendors)
  for (let i = 0; i < items.n; i++) if (items.bits[i] & ANY_CHECK) count[v[i]]++
  const small = (room.phone ? 1 : 1.25) * roomy(items.n)
  const big = (room.phone ? 1.7 : 2.1) * roomy(items.n)
  for (let i = 0; i < items.n; i++) {
    const k = 4 * i
    const was = items.bits[i] & ANY_CHECK
    const vendor = v[i]
    // The strays keep to the middle of the line, so that the weekly beat stays visible at its edges.
    f.place[k + 1] = 0.7 * noise(vendor + 1) + (was ? 0.2 : 0.45) * noise(i)
    if (was) {
      f.place[k] = ((seen[vendor]++ + 0.3 * hash(i)) / count[vendor] + hash(vendor + 5)) % 1
      const wait = sketch.wait[vendor] < 0 ? 10 : Math.min(80, sketch.wait[vendor])
      const wobble = 1 + 0.045 * noise(i + 3) * Math.min(3, 0.5 + Math.sqrt(count[vendor]) / 16)
      f.place[k + 2] = Math.max(0.03, Math.sqrt(wait / 80) * wobble)
      const days = sketch.early[vendor] < 0 ? 10 : Math.min(60, sketch.early[vendor])
      f.place[k + 3] = was & 2 ? Math.sqrt(days / 60) * wobble : hash(vendor + 9) + 0.12 * noise(i)
    } else {
      f.place[k] = phase[i]
    }
    const now = out ? bits[i] & ANY_CHECK : 0
    f.look[k] = now ? kindOf(now, bits[i] >> RULE_SHIFT) : WALKS
    f.look[k + 1] = now
    f.look[k + 2] = (now ? big : small) * 8
    f.look[k + 3] = now && !(now & dim) ? 70 : 255
  }
  const { at, across, unit } = line
  const steps = ['order', 'goods', 'invoice', 'payment']
  const right = room.x + room.w
  const tight = at[1] - at[0] < 64
  // Beside a text the picture is narrower, and these two would touch.
  const [changed, duties] = [at[0] + 0.2 * (at[3] - at[0]) + 2.1 * unit + 26, at[2] + 0.37 * (at[3] - at[2])]
  const anchors: Anchor[] = line.vertical
    ? [
        ...steps.map((id, s): Anchor => ({ id, x: across - line.thick - 12, y: at[s], align: 'right', valign: 'middle' })),
        { id: 'changed', x: right, y: room.y + LABEL - 6, align: 'right', valign: 'bottom', max: 170 },
        { id: 'duties', x: across + line.thick + 1.7 * unit, y: (at[2] + at[3]) / 2, align: 'left', valign: 'middle', max: 110 },
        tight
          ? { id: 'early', x: room.x, y: at[3] + 13, align: 'left', valign: 'top', max: 132 }
          : { id: 'early', x: room.x, y: (at[2] + at[3]) / 2, align: 'left', valign: 'middle', max: 100 },
        { id: 'prepaid', x: room.x + room.w, y: at[3] + 8, align: 'right', valign: 'top', max: 160 },
      ]
    : [
        ...steps.map((id, s): Anchor => ({ id, x: at[s], y: across + line.thick + 14, align: s === 0 ? 'left' : s === 3 ? 'right' : 'center', valign: 'top' })),
        { id: 'changed', x: changed, y: across - 2.45 * unit, align: 'left', valign: 'middle', max: duties - changed < 240 ? 112 : 190 },
        { id: 'duties', x: duties, y: across - 1.95 * unit, align: 'center', valign: 'bottom', max: duties - changed < 270 ? 124 : 220 },
        { id: 'early', x: (at[0] + at[2]) / 2, y: across + 2.25 * unit, align: 'center', valign: 'top', max: 260 },
        { id: 'prepaid', x: (at[1] + at[2]) / 2 + 0.6 * unit, y: across - 4.05 * unit, align: 'left', valign: 'bottom', max: Math.min(220, right - (at[1] + at[2]) / 2 - 0.6 * unit) },
      ]
  return { formation: f, anchors }
}

// ---- Pictures of standing dots

/** Everybody who has no part in the answer walks on, along a thin line at the bottom. */
function startGround(items: Items, sketch: Sketch, room: Room): Formation {
  const at = [room.x, room.x + room.w / 3, room.x + (2 * room.w) / 3, room.x + room.w] as Line['at']
  const f = makeFormation(items.n, { at, across: room.ground, thick: room.phone ? 4 : 6, unit: 20, vertical: false })
  f.walks = true
  const phase = rhythm(items, sketch)
  for (let i = 0; i < items.n; i++) {
    const k = 4 * i
    f.place[k] = phase[i]
    f.place[k + 1] = 0.7 * noise(items.dims.vendor.of[i] + 1) + 0.45 * noise(i)
    f.look[k] = WALKS
    f.look[k + 2] = 8 * roomy(items.n)
    f.look[k + 3] = 255
  }
  return f
}

export interface Placed {
  /** Items in the order they are to stand, group after group. */
  index: Uint32Array
  /** Group g is `index[from[g] .. from[g + 1]]`. */
  from: Uint32Array
}

/** Sorts items into groups, inside a group by ink, in one pass each. */
export function sortInto(n: number, groups: number, groupOf: (i: number) => number, keyOf: (i: number) => number): Placed {
  const KEYS = 32
  const count = new Uint32Array(groups * KEYS + 1)
  const where = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    const g = groupOf(i)
    where[i] = g < 0 || g >= groups ? -1 : g * KEYS + keyOf(i)
    if (where[i] >= 0) count[where[i] + 1]++
  }
  for (let k = 1; k < count.length; k++) count[k] += count[k - 1]
  const from = new Uint32Array(groups + 1)
  for (let g = 0; g <= groups; g++) from[g] = count[g * KEYS]
  const at = count.slice()
  const index = new Uint32Array(count[count.length - 1])
  for (let i = 0; i < n; i++) if (where[i] >= 0) index[at[where[i]]++] = i
  return { index, from }
}

/**
 * One colour for every item. Whoever has several problems takes one of their colours, always the
 * same one: a mixture would be a fifth colour that nobody can name.
 */
export function oneInk(bits: number, i: number): number {
  const mine = bits & ANY_CHECK
  if (!(mine & (mine - 1))) return mine
  const inks = [1, 2, 4, 8].filter((b) => mine & b)
  return inks[Math.floor(hash(i + 97) * inks.length)]
}

type Fill = 'across' | 'up'
/** Stands items in a rectangle: row after row, or, growing from an axis, column after column. */
function stand(f: Formation, index: Uint32Array, from: number, to: number, r: Rect, inkOf: (i: number) => number, fill: Fill, most = 7) {
  const count = to - from
  if (!count || r.w <= 0 || r.h <= 0) return
  const pitch = Math.sqrt((r.w * r.h) / count)
  const lines = Math.max(1, Math.round((fill === 'across' ? r.h : r.w) / pitch))
  const per = Math.ceil(count / lines)
  const dx = fill === 'across' ? r.w / per : r.w / lines
  const dy = fill === 'across' ? r.h / lines : r.h / per
  const size = clamp(Math.min(dx, dy) * 0.82, 0.55, most)
  // Close dots on a strict grid flicker into plaid on ordinary screens; a little disorder avoids it.
  const loose = clamp((5 - pitch) / 5, 0, 0.62)
  for (let j = 0; j < count; j++) {
    const i = index[from + j]
    const k = 4 * i
    // Column by column, so that the colours form blocks and the end of a bar stays sharp.
    const line = j % lines
    const step = Math.floor(j / lines)
    const x = fill === 'across' ? step : line
    const y = fill === 'across' ? line : per - 1 - step
    f.place[k] = r.x + (x + 0.5 + loose * (hash(i) - 0.5)) * dx
    f.place[k + 1] = r.y + (y + 0.5 + loose * (hash(i + 13) - 0.5)) * dy
    f.place[k + 2] = 0
    f.place[k + 3] = 0
    f.look[k] = 0
    f.look[k + 1] = inkOf(i)
    f.look[k + 2] = clamp(size * 8, 5, 255)
    f.look[k + 3] = 255
  }
}

/** Squarified treemap: splits a rectangle into areas that stay close to squares. */
export function tiles(sizes: number[], r: Rect): Rect[] {
  const out: Rect[] = []
  const total = sizes.reduce((a, b) => a + b, 0)
  if (!total) return sizes.map(() => ({ ...r, w: 0, h: 0 }))
  const scale = (r.w * r.h) / total
  let { x, y, w, h } = r
  let at = 0
  while (at < sizes.length) {
    const side = Math.min(w, h)
    let sum = 0
    let best = Infinity
    let end = at
    while (end < sizes.length) {
      const next = sum + sizes[end] * scale
      const thick = next / side
      const worst = Math.max((sizes[at] * scale) / thick / thick, (thick * thick) / Math.max(1e-9, sizes[end] * scale))
      if (worst > best) break
      best = worst
      sum = next
      end++
    }
    if (end === at) end = at + 1
    const thick = sum / side || 0
    let along = 0
    for (let k = at; k < end; k++) {
      const len = thick ? (sizes[k] * scale) / thick : 0
      out.push(w >= h ? { x, y: y + along, w: thick, h: len } : { x: x + along, y, w: len, h: thick })
      along += len
    }
    if (w >= h) {
      x += thick
      w -= thick
    } else {
      y += thick
      h -= thick
    }
    at = end
  }
  return out
}

const inset = (r: Rect, by: number): Rect => {
  const m = Math.min(by, r.w / 4, r.h / 4)
  return { x: r.x + m / 2, y: r.y + m / 2, w: r.w - m, h: r.h - m }
}

export interface Block {
  id: string
  /** Length of its label, which needs a second line when the block is narrow. */
  letters: number
  /** Vendor numbers of this block, biggest first, with their item counts. */
  tiles: { key: number; n: number }[]
}

/**
 * A map of the whole company: every block is a spend area, every tile in it a vendor, every dot
 * an item. Items out of line keep their colour, so trouble shows where it sits.
 */
export function mapScene(items: Items, room: Room, by: ArrayLike<number>, tilesOf: ArrayLike<number>, blocks: Block[], accent?: string): Picture {
  const f = makeFormation(items.n)
  const ink = (i: number) => oneInk(items.bits[i], i)
  const vendors = tilesOf as Uint16Array
  // Every pair of block and vendor is one slot.
  const width = 1 + blocks.reduce((m, b) => b.tiles.reduce((x, t) => Math.max(x, t.key), m), 0)
  const slot = new Int32Array(blocks.length * width).fill(-1)
  const blockOf = new Map(blocks.map((b, k) => [+b.id, k]))
  let slots = 0
  blocks.forEach((b, k) => b.tiles.forEach((t) => (slot[k * width + t.key] = slots++)))
  const sorted = sortInto(
    items.n,
    slots,
    (i) => {
      const k = blockOf.get(by[i])
      return k === undefined ? -1 : slot[k * width + vendors[i]]
    },
    (i) => (items.bits[i] & ANY_CHECK ? 16 - ink(i) : 20),
  )
  const gap = room.phone ? 5 : 9
  const strip = room.phone ? 17 : 24
  const sizes = blocks.map((b) => b.tiles.reduce((s, t) => s + t.n, 0))
  let boxes = tiles(sizes, room)
  const at0 = blocks.findIndex((b) => b.id === accent)
  if (room.phone && at0 >= 0) {
    // On a phone the block in question would be tiny, so it stands on its own above all others.
    const head = ACCENT + 2 * gap
    const h = head + ((room.h - head) * sizes[at0]) / sizes.reduce((s, n) => s + n, 0)
    const others = tiles(sizes.filter((_, k) => k !== at0), { ...room, y: room.y + h, h: room.h - h })
    boxes = sizes.map((_, k) => (k === at0 ? { ...room, h } : others[k > at0 ? k - 1 : k]))
  }
  const anchors: Anchor[] = []
  let at = 0
  blocks.forEach((b, k) => {
    const box = inset(boxes[k], gap)
    const mine = b.id === accent
    const lines = b.letters * (room.phone ? 7.4 : 8.2) > box.w ? 2 : 1
    const high = mine ? ACCENT : strip + (lines - 1) * 19
    const named = mine || (box.w > (room.phone ? 74 : 116) && box.h > high * 2.2)
    const inner = named ? { ...box, y: box.y + high, h: box.h - high } : box
    if (named) anchors.push({ id: b.id, x: box.x, y: box.y + high - (room.phone ? 3 : 5), align: 'left', valign: 'bottom', max: mine ? Math.max(box.w, 150) : box.w })
    tiles(b.tiles.map((t) => t.n), inner).forEach((r) => {
      stand(f, sorted.index, sorted.from[at], sorted.from[at + 1], inset(r, room.phone ? 0.8 : 1.6), ink, 'across', 5)
      if (accent && !mine) for (let j = sorted.from[at]; j < sorted.from[at + 1]; j++) f.look[4 * sorted.index[j] + 3] = 92
      at++
    })
  })
  return { formation: f, anchors }
}

/** The crowd writes a few words. `inside` says whether a point of the text field is ink. */
export function wordScene(items: Items, sketch: Sketch, room: Room, word: { w: number; h: number; inside(x: number, y: number): boolean }): Picture {
  const f = startGround(items, sketch, room)
  const writers: number[] = []
  for (let i = 0; i < items.n; i++) if (items.bits[i] & ANY_CHECK) writers.push(i)
  // In a fixed random order, so that every letter gets the same mix of colours.
  writers.sort((a, b) => hash(a + 211) - hash(b + 211))
  const scale = Math.min(room.w / word.w, room.h / word.h)
  let area = 0
  const probe = Math.max(1, Math.round(word.w / 700))
  for (let y = 0; y < word.h; y += probe) for (let x = 0; x < word.w; x += probe) if (word.inside(x, y)) area += probe * probe
  const pitch = Math.max(room.phone ? 1.5 : 2, Math.sqrt((area * scale * scale) / Math.max(1, writers.length)))
  const left = room.x
  const top = room.y + (room.h - word.h * scale) / 2
  let k = 0
  for (let y = pitch / 2, row = 0; y < word.h * scale; y += pitch, row++) {
    for (let x = pitch / 2 + (row % 2 ? pitch / 2 : 0); x < word.w * scale && k < writers.length; x += pitch) {
      if (!word.inside(x / scale, y / scale)) continue
      const i = writers[k++]
      const p = 4 * i
      f.place[p] = left + x + (hash(i) - 0.5) * 0.35 * pitch
      f.place[p + 1] = top + y + (hash(i + 13) - 0.5) * 0.35 * pitch
      f.place[p + 2] = f.place[p + 3] = 0
      f.look[p] = 0
      f.look[p + 1] = oneInk(items.bits[i], i)
      f.look[p + 2] = clamp(pitch * 0.92 * 8, 8, 40)
    }
  }
  return { formation: f, anchors: [{ id: 'under', x: left, y: top + word.h * scale + 10, align: 'left', valign: 'top', max: room.w }] }
}

export interface Half {
  id: string
  /** Vendor numbers, biggest first. */
  groups: number[]
}

/** Two fields of the same size: a few big blocks against many small ones. */
export function halvesScene(items: Items, sketch: Sketch, room: Room, mask: Uint8Array, by: ArrayLike<number>, halves: [Half, Half]): Picture {
  const f = startGround(items, sketch, room)
  const ink = (i: number) => oneInk(items.bits[i], i)
  const place = new Map<number, number>()
  halves.forEach((h) => h.groups.forEach((g) => place.set(g, place.size)))
  let top = 0
  for (const g of place.keys()) top = Math.max(top, g)
  const slot = new Int32Array(top + 1).fill(-1)
  for (const [g, s] of place) slot[g] = s
  const sorted = sortInto(
    items.n,
    place.size,
    (i) => (mask[i] ? slot[by[i]] ?? -1 : -1),
    ink,
  )
  const gap = room.phone ? 34 : 44
  const head = room.phone ? 26 : 34
  const boxes: Rect[] = room.phone
    ? [0, 1].map((k) => ({ x: room.x, y: room.y + head + k * ((room.h - gap - head) / 2 + gap), w: room.w, h: (room.h - gap - head) / 2 }))
    : [0, 1].map((k) => ({ x: room.x + k * ((room.w - gap) / 2 + gap), y: room.y + head, w: (room.w - gap) / 2, h: room.h - head }))
  let at = 0
  halves.forEach((half, k) => {
    const sizes = half.groups.map((_, j) => sorted.from[at + j + 1] - sorted.from[at + j])
    tiles(sizes, boxes[k]).forEach((r, j) => {
      const tile = inset(r, k ? 1.6 : room.phone ? 3 : 5)
      stand(f, sorted.index, sorted.from[at + j], sorted.from[at + j + 1], tile, ink, 'across', 5)
    })
    at += half.groups.length
  })
  return {
    formation: f,
    anchors: halves.map((h, k) => ({ id: h.id, x: boxes[k].x, y: boxes[k].y - 8, align: 'left', valign: 'bottom', max: boxes[k].w })),
  }
}

/**
 * One field of items, `inside` 2 = counts, 1 = belongs to it but does not count, 0 = walks on.
 * The colour takes exactly its share of the width.
 */
export function fieldScene(items: Items, sketch: Sketch, room: Room, inside: Uint8Array, inkOf: (i: number) => number): Picture {
  const f = startGround(items, sketch, room)
  const sorted = sortInto(items.n, 2, (i) => (inside[i] === 2 ? 0 : inside[i] === 1 ? 1 : -1), (i) => (inside[i] === 2 ? inkOf(i) : 0))
  const hits = sorted.from[1]
  const all = sorted.from[2]
  const head = room.phone ? 52 : 60
  const free = { w: room.w, h: Math.min(room.h - head, room.w * 0.62) }
  // A handful of items gets big dots and a small field instead of a few lost points.
  const pitch = Math.min(room.phone ? 13 : 17, Math.sqrt((free.w * free.h) / Math.max(1, all)))
  const area = all * pitch * pitch
  const h = Math.min(free.h, Math.max(pitch, Math.sqrt(area * 0.42)))
  const w = Math.min(free.w, area / h)
  const gap = hits && all > hits ? Math.min(14, w * 0.03) : 0
  const cut = all ? (hits / all) * (w - gap) : 0
  const y = room.y + head
  stand(f, sorted.index, 0, hits, { x: room.x, y, w: Math.max(cut, hits ? pitch : 0), h }, inkOf, 'across', 12)
  stand(f, sorted.index, hits, all, { x: room.x + cut + gap, y, w: w - gap - cut, h }, () => INK.calm, 'across', 12)
  const wide = room.phone ? 150 : 210
  const anchors: Anchor[] = [{ id: 'hit', x: room.x, y: y - 10, align: 'left', valign: 'bottom', max: wide }]
  if (all > hits) anchors.push({ id: 'rest', x: Math.max(room.x + cut + gap, room.x + wide + 12), y: y - 10, align: 'left', valign: 'bottom', max: wide })
  return { formation: f, anchors }
}

export interface Bar {
  id: string
  /** Length of the bar, 0..1 of the longest. */
  length: number
}

/**
 * Bars made of the items themselves. The length is the value; how close the dots stand shows
 * how many items are behind it, so a rate from a handful of items looks as thin as it is.
 * `over`: the first and last of some bars that share a remark.
 */
export function barsScene(items: Items, sketch: Sketch, room: Room, bars: Bar[], groupOf: (i: number) => number, inkOf: (i: number) => number, o: { upright?: boolean; axis?: boolean; over?: [number, number] } = {}): Picture {
  const f = startGround(items, sketch, room)
  const sorted = sortInto(items.n, bars.length, groupOf, inkOf)
  const anchors: Anchor[] = []
  const upright = o.upright && bars.length > 0
  if (upright) {
    const foot = o.axis ? 52 : 30
    const head = 30
    const gap = clamp(room.w / bars.length / 6, 3, 22)
    const w = (room.w - gap * (bars.length - 1)) / bars.length
    const h = room.h - foot - head
    bars.forEach((b, k) => {
      const tall = Math.max(1, b.length * h)
      const r = { x: room.x + k * (w + gap), y: room.y + head + h - tall, w, h: tall }
      stand(f, sorted.index, sorted.from[k], sorted.from[k + 1], r, inkOf, 'up')
      anchors.push({ id: `${b.id}:value`, x: r.x + w / 2, y: r.y - 6, align: 'center', valign: 'bottom', max: w + gap })
      anchors.push({ id: b.id, x: r.x + w / 2, y: room.y + head + h + 8, align: 'center', valign: 'top', max: w + gap })
    })
    const rules: Rule[] = [{ x1: room.x, y1: room.y + head + h + 1, x2: room.x + room.w, y2: room.y + head + h + 1 }]
    if (o.over) {
      const [a, b] = o.over
      const y = room.y + head + h - Math.max(...bars.slice(a, b + 1).map((x) => x.length)) * h - 32
      const [x1, x2] = [room.x + a * (w + gap), room.x + b * (w + gap) + w]
      rules.push({ x1, y1: y, x2, y2: y })
      anchors.push({ id: 'over', x: (x1 + x2) / 2, y: y - 4, align: 'center', valign: 'bottom' })
    }
    if (o.axis) anchors.push({ id: 'axis', x: room.x, y: room.y + head + h + 29, align: 'left', valign: 'top', max: room.w })
    return { formation: f, anchors, rules, narrow: w + gap < 84 }
  }
  const label = room.phone ? 0 : Math.min(300, room.w * 0.27)
  const tail = room.phone ? 0 : 150
  const row = Math.min(room.phone ? 62 : 74, room.h / Math.max(1, bars.length))
  const thick = room.phone ? row - 34 : Math.min(40, row - 12)
  const top = room.y + Math.max(0, (room.h - row * bars.length) / (room.phone ? 8 : 3))
  bars.forEach((b, k) => {
    const y = top + k * row + (room.phone ? 24 : (row - thick) / 2)
    const long = Math.max(2, b.length * (room.w - label - tail))
    const r = { x: room.x + label, y, w: long, h: thick }
    stand(f, sorted.index, sorted.from[k], sorted.from[k + 1], r, inkOf, 'across')
    if (room.phone) {
      anchors.push({ id: b.id, x: room.x, y: y - 4, align: 'left', valign: 'bottom', max: room.w * 0.62 })
      anchors.push({ id: `${b.id}:value`, x: room.x + room.w, y: y - 4, align: 'right', valign: 'bottom', flat: true })
    } else {
      anchors.push({ id: b.id, x: room.x, y: y + thick / 2, align: 'left', valign: 'middle', max: label - 20 })
      anchors.push({ id: `${b.id}:value`, x: r.x + long + 14, y: y + thick / 2, align: 'left', valign: 'middle', max: tail })
    }
  })
  return { formation: f, anchors }
}

/** One dot per item at the day it took; `marks` are days to point out, such as the median. */
export function daysScene(items: Items, sketch: Sketch, room: Room, days: Float64Array, mask: Uint8Array | undefined, last: number, inkOf: (i: number) => number, marks: { id: string; day: number }[]): Picture {
  const f = startGround(items, sketch, room)
  const bins = Math.min(last, Math.floor(room.w / (room.phone ? 3 : 5)))
  const per = last / bins
  const sorted = sortInto(
    items.n,
    bins,
    (i) => ((!mask || mask[i]) && days[i] >= 0 && days[i] < last ? Math.floor(days[i] / per) : -1),
    inkOf,
  )
  let most = 1
  for (let b = 0; b < bins; b++) most = Math.max(most, sorted.from[b + 1] - sorted.from[b])
  const foot = 30
  const head = 54
  const h = room.h - foot - head
  const w = room.w / bins
  const pitch = Math.sqrt((w * h) / most)
  for (let b = 0; b < bins; b++) {
    const c = sorted.from[b + 1] - sorted.from[b]
    const tall = (c / most) * h
    stand(f, sorted.index, sorted.from[b], sorted.from[b + 1], { x: room.x + b * w, y: room.y + head + h - tall, w, h: tall }, inkOf, 'up', pitch)
  }
  const base = room.y + head + h
  const x = (d: number) => room.x + (d / last) * room.w
  // What a mark says stands on the side of its line that has room for it.
  const says = 130
  let taken = -Infinity
  let line = 0
  const anchors: Anchor[] = marks.map((m, k): Anchor => {
    const at = x(m.day)
    const after = room.x + room.w - at
    const left = after < 100 || (room.phone && k < marks.length - 1 && at - room.x > says)
    if ((left ? at - says : at) < taken) line++
    taken = left ? at : at + says
    return { id: m.id, x: left ? at - 8 : at + 8, y: room.y + 4 + line * 42, align: left ? 'right' : 'left', valign: 'top', max: Math.min(260, (left ? at - room.x : after) - 8) }
  })
  const step = last > 100 ? 30 : last > 40 ? 10 : 5
  for (let d = 0; d <= last; d += step) anchors.push({ id: `day:${d}`, x: x(d), y: base + 8, align: d === 0 ? 'left' : 'center', valign: 'top' })
  return {
    formation: f,
    anchors,
    rules: [{ x1: room.x, y1: base + 1, x2: room.x + room.w, y2: base + 1 }, ...marks.map((m) => ({ x1: x(m.day), y1: room.y + 4, x2: x(m.day), y2: base, strong: true }))],
  }
}

export const calmInk = () => INK.calm
