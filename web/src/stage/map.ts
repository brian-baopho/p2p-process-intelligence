// The process map. The four main steps stand on the line of the first scene; what else happens
// branches off it: changes above, everything else below. Every dot is an item on its way from
// one step to the next, so a busy road is a crowded one.

import { hash, INK } from '../crowd/formation.ts'
import { MOST_ROADS, ON_ROAD, ROAD_SIZE, setRoad } from '../crowd/walk.ts'
import type { Items } from '../data/items.ts'
import { HIDDEN, handOvers, mainSteps, placeOnHandOvers, standIns, visits, whereabouts, type HandOver, type Shown } from '../engine/flow.ts'
import { clamp, leave, oneInk, roomy, type Anchor, type Picture, type Room } from './pictures.ts'

export interface MapView {
  /** `often`: how many go this way. `long`: where they are at a random moment, so where the days go. */
  by: 'often' | 'long'
  /** How many steps to show; the most frequent ones come first. */
  steps: number
}

/** The steps in the order in which a map adds them: the four main ones, then by how many items take them. */
export function stepOrder(items: Items): number[] {
  const seen = visits(items, standIns(items))
  const main = mainSteps(items)
  // What happens to fewer than one item in a thousand would be a name without a road.
  const least = Math.max(1, items.n / 1000)
  return [...seen.keys()].filter((a) => seen[a] >= least || (seen[a] && main.includes(a))).sort((a, b) => Number(main.includes(b)) - Number(main.includes(a)) || seen[b] - seen[a]).slice(0, 26)
}
/** What a map of so many steps shows. */
export function shownSteps(items: Items, steps: number): Shown {
  const keep = new Set(stepOrder(items).slice(0, steps))
  return standIns(items).map((a) => (keep.has(a) ? a : HIDDEN))
}
export const nodesOf = (as: Shown): number[] => [...new Set(as)].filter((a) => a !== HIDDEN).sort((a, b) => a - b)

/** The hand-overs worth a road: the strongest, and for every step its best way in and out. */
export function roadsOf(items: Items, shown: Shown, by: MapView['by']): HandOver[] {
  const all = handOvers(items, shown)
  const weight = (h: HandOver) => (by === 'long' ? h.total : h.n)
  const ranked = [...all].sort((a, b) => weight(b) - weight(a))
  const nodes = nodesOf(shown)
  const least = weight(ranked[0] ?? { n: 0, total: 0 } as HandOver) / (by === 'long' ? 50 : 90)
  const keep = new Set(ranked.slice(0, Math.round(nodes.length * 1.35)).filter((h) => weight(h) >= least))
  const seen = visits(items, shown)
  for (const a of nodes) {
    const way = all.find((h) => h.to === a)
    const out = all.find((h) => h.from === a)
    // Where most items of a step end, a road onward would tell the story of a few.
    if (way && way.n >= seen[a] / 8) keep.add(way)
    if (out && out.n >= seen[a] / 8) keep.add(out)
  }
  return all.filter((h) => keep.has(h)).slice(0, MOST_ROADS)
}

interface Spot {
  a: number
  /** Along the way and across it, in pixels; the way goes right, on a phone down. */
  along: number
  across: number
  /** 0 = on the line, above it negative, below it positive. */
  lane: number
}

function layout(items: Items, shown: Shown, room: Room, long: number, wide: number): { spots: Map<number, Spot>; pitch: number; lanes: number } {
  const seen = visits(items, shown)
  const { gap: gaps, at, along } = whereabouts(items)
  // What follows the last main step stands before it, where there is room; the road leads back.
  const gap = gaps.map((g) => Math.min(g, 3))
  const { activities } = items.paths!
  const main = mainSteps(items)
  const nodes = nodesOf(shown)
  const stations = main.map((a, m) => ({ a, m })).filter((x) => nodes.includes(x.a))
  const side = nodes.filter((a) => !main.includes(a))
  const has = (g: number) => side.some((a) => gap[a] === g && at[a] < 0)
  // A label needs so much of the way for itself.
  const need = room.phone ? 50 : 148
  const start = has(0) ? Math.min(0.16 * long, need * 1.1) : 0
  const end = long
  const spots = new Map<number, Spot>()
  const station = (m: number): number => {
    // Where a file leaves a main step out, its neighbours close the gap.
    const k = stations.findIndex((x) => x.m >= m)
    const n = stations.length - 1
    const i = k < 0 ? n : k
    return n > 0 ? start + ((end - start) * i) / n : start
  }
  for (const x of stations) spots.set(x.a, { a: x.a, along: station(x.m), across: 0, lane: 0 })
  let up = 0
  let down = 0
  const place = (list: number[], from: number, to: number, sign: 1 | -1, first: number) => {
    // The most frequent ones stand next to the line.
    const columns = Math.max(1, Math.min(list.length, Math.floor((to - from) / need)))
    const ranked = [...list].sort((a, b) => seen[b] - seen[a])
    for (let row = 0; row * columns < ranked.length; row++) {
      const here = ranked.slice(row * columns, (row + 1) * columns).sort((a, b) => along[a] - along[b])
      here.forEach((a, k) => {
        const lane = sign * (row + first)
        spots.set(a, { a, along: from + ((to - from) * (k + 1 + (here.length < columns ? (columns - here.length) / 2 : 0))) / (columns + 1), across: 0, lane })
        if (lane < 0) up = Math.max(up, -lane)
        else down = Math.max(down, lane)
      })
    }
  }
  const around = side.filter((a) => at[a] >= 0 && !activities[a].changes)
  for (const a of around) {
    const lane = around.filter((b) => at[b] === at[a] && seen[b] > seen[a]).length + 1
    // On a phone its name would stand on that of the main step.
    spots.set(a, { a, along: station(at[a]) - (room.phone ? 0.3 * (station(1) - station(0)) : 0), across: 0, lane })
    down = Math.max(down, lane)
  }
  for (let g = 0; g < 4; g++) {
    const here = side.filter((a) => gap[a] === g && !around.includes(a))
    const from = g === 0 ? -need / 2 : station(g - 1)
    const to = g === 0 ? start : station(g)
    const above = here.filter((a) => activities[a].changes)
    const below = here.filter((a) => !activities[a].changes)
    if (above.length) place(above, from, to, -1, 1)
    if (below.length) place(below, from, room.phone && around.some((a) => at[a] === g) ? to - 0.32 * (to - from) : to, 1, 1)
  }
  const lanes = up + down
  const pitch = lanes ? Math.min(room.phone ? 92 : 124, wide / (lanes + 0.35)) : 0
  const zero = lanes ? Math.max(up * pitch, (wide - lanes * pitch) / 2 + up * pitch) : wide / 2
  for (const s of spots.values()) s.across = zero + s.lane * pitch
  return { spots, pitch, lanes }
}

const PER = { often: 11, long: 24 }

/** How high a map wants to be, so that the names of its steps do not stand on top of each other. */
export function mapNeeds(items: Items, view: MapView, room: { w: number; phone: boolean }): number {
  const { lanes } = layout(items, shownSteps(items, view.steps), { ...room, x: 0, y: 0, h: 0, ground: 0, width: room.w }, room.w - 16, 1e4)
  if (room.phone) return 640
  return lanes > 3 ? 126 + 92 * lanes : 0
}

export function mapScene(items: Items, room: Room, view: MapView): Picture {
  const shown = shownSteps(items, view.steps)
  const roads = roadsOf(items, shown, view.by)
  const f = leave(items, room)
  f.walks = true
  f.roads = new Float32Array(MOST_ROADS * ROAD_SIZE)
  const { phone } = room
  // On a phone the way goes down the page.
  const head = phone ? 14 : 40
  const foot = phone ? 26 : 46
  const box = phone ? { x: room.x + 96, y: room.y + head, w: room.w - 196, h: room.h - head - foot } : { x: room.x + 8, y: room.y + head, w: room.w - 16, h: room.h - head - foot }
  const [long, wide] = phone ? [box.h, box.w] : [box.w, box.h]
  const { spots, pitch } = layout(items, shown, room, long, wide)
  const xy = (along: number, across: number): [number, number] => (phone ? [box.x + across, box.y + along] : [box.x + along, box.y + across])
  const weight = (h: HandOver) => (view.by === 'long' ? h.total : h.n)
  const most = Math.max(1, ...roads.map(weight))
  const mains = [...spots.values()].filter((s) => s.lane === 0).map((s) => s.a)
  const both = new Set(roads.map((h) => `${h.from}>${h.to}`))
  const anchors: Anchor[] = []
  const arrows: Picture['arrows'] = []
  const { activities } = items.paths!
  roads.forEach((h, k) => {
    const a = spots.get(h.from)!
    const b = spots.get(h.to)!
    const half = Math.max(phone ? 1.2 : 1.6, (phone ? 0.62 : 1) * PER[view.by] * (weight(h) / most))
    const way = b.along - a.along
    // Two roads between the same steps keep to their own side.
    const aside = both.has(`${h.to}>${h.from}`) ? half + 5 : 0
    let c1: [number, number]
    let c2: [number, number]
    let p0: [number, number] = [a.along, a.across]
    let p3: [number, number] = [b.along, b.across]
    if (Math.abs(way) < 2) {
      // Straight across, one above the other.
      const out = Math.sign(b.across - a.across) * (aside || 1)
      p0 = [p0[0] + out, p0[1]]
      p3 = [p3[0] + out, p3[1]]
      c1 = [p0[0] + out * 1.6, a.across + (b.across - a.across) * 0.33]
      c2 = [p0[0] + out * 1.6, a.across + (b.across - a.across) * 0.67]
    } else if (way > 0 && a.lane === 0 && b.lane === 0) {
      const over = [...spots.values()].filter((s) => s.lane === 0 && s.along > a.along + 1 && s.along < b.along - 1).length
      const bow = over ? pitch * (0.42 + 0.16 * over) : 0
      c1 = [a.along + way * 0.22, a.across + bow * 1.3]
      c2 = [b.along - way * 0.22, b.across + bow * 1.3]
    } else if (way > 0) {
      c1 = [a.along + way * 0.5, a.across + aside]
      c2 = [a.along + way * 0.5, b.across + aside]
      p0 = [p0[0], p0[1] + aside]
      p3 = [p3[0], p3[1] + aside]
    } else {
      // Back again: a loop on the outer side.
      const out = (a.lane + b.lane <= 0 ? -1 : 1) * Math.max(26, pitch * 0.42)
      c1 = [a.along + 14, a.across + out]
      c2 = [b.along - 14, b.across + out]
    }
    const flat = [p0, c1, c2, p3].flatMap(([u, v]) => xy(u, v))
    const length = Math.max(30, Math.hypot(flat[6] - flat[0], flat[7] - flat[1]))
    const rounds = view.by === 'long' ? Math.max(1, 26 / (1 + h.days)) : clamp(2600 / length, 2, 40)
    setRoad(f.roads!, k, flat, half, rounds)
    const mid = (s: number, d: 0 | 1) => {
      const q = 1 - s
      return q ** 3 * flat[d] + 3 * q * q * s * flat[2 + d] + 3 * q * s * s * flat[4 + d] + s ** 3 * flat[6 + d]
    }
    const [x, y] = [mid(0.5, 0), mid(0.5, 1)]
    if (phone) anchors.push({ id: `${h.from}>${h.to}:value`, x: x + (x < box.x + spots.get(mains[0])!.across - 4 ? -half - 4 : half + 4), y, align: x < box.x + spots.get(mains[0])!.across - 4 ? 'right' : 'left', valign: 'middle' })
    else anchors.push({ id: `${h.from}>${h.to}:value`, x, y: y - half - 3, align: 'center', valign: 'bottom' })
    const [x2, y2] = [mid(0.66, 0), mid(0.66, 1)]
    const change = activities[h.to].changes || activities[h.from].changes
    arrows.push({ x: x2, y: y2, turn: (Math.atan2(mid(0.69, 1) - mid(0.63, 1), mid(0.69, 0) - mid(0.63, 0)) * 180) / Math.PI, ink: change ? 1 : INK.strong })
  })

  const on = placeOnHandOvers(items, roads, shown, view.by)
  const size = (phone ? 1.35 : 1.7) * roomy(items.n)
  for (let i = 0; i < items.n; i++) {
    if (on[i] < 0) continue
    const k = 4 * i
    f.place[k] = hash(i + 31)
    f.place[k + 1] = 0.9 * (hash(i) + hash(i + 7_919) - 1)
    f.place[k + 2] = on[i]
    f.place[k + 3] = 0
    const ink = oneInk(items.bits[i], i)
    f.look[k] = ON_ROAD
    f.look[k + 1] = ink
    f.look[k + 2] = clamp((ink ? 1.25 : 1) * size * 8, 5, 60)
    f.look[k + 3] = 255
  }

  const rings: Picture['rings'] = []
  const areas: Picture['areas'] = []
  for (const s of spots.values()) {
    const [x, y] = xy(s.along, s.across)
    const main = s.lane === 0
    rings.push({ id: String(s.a), x, y, size: main ? 17 : 11, ink: activities[s.a].changes ? 1 : INK.strong })
    areas.push({ id: String(s.a), x: x - 24, y: y - 24, w: 48, h: 48 })
    if (phone) anchors.unshift({ id: String(s.a), x: x + (s.lane < 0 ? -10 : 12), y, align: s.lane < 0 ? 'right' : 'left', valign: 'middle', max: 120 })
    else {
      const up = s.lane < 0
      const edge = x < box.x + 40 ? 'left' : x > box.x + box.w - 40 ? 'right' : 'center'
      anchors.unshift({ id: String(s.a), x: edge === 'left' ? x - 8 : edge === 'right' ? x + 8 : x, y: y + (up ? -10 : main ? 22 : 10), align: edge, valign: up ? 'bottom' : 'top', max: 150 })
    }
  }
  return { formation: f, anchors, rings, arrows, areas }
}
