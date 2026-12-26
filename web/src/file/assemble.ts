// From events in any order to `Items`: puts each item's steps in order, finds the five
// milestones, runs the four checks and numbers the paths. The rules are the ones the public data
// goes through in dbt (int_item_milestones, int_sod_conflicts, fct_items); tests compare the two.

import { BIT, NEVER, PAID, RULE_SHIFT, type Activity, type Dimension, type Items } from '../data/items.ts'
import { flowNeeds } from '../engine/spans.ts'
import { Names, UNDATED, type Draft } from './draft.ts'
import { place, settle, type Role, type Step } from './steps.ts'
import { Dict } from './table.ts'
import { DAY_MS } from './values.ts'

const MINUTE = 60_000

const ROLES: Role[] = ['order', 'approve', 'goods', 'bill', 'booked', 'unblock', 'paid']
const [ORDER, APPROVE, GOODS, BILL, BOOKED, UNBLOCK, CLEARED] = [1, 2, 3, 4, 5, 6, 7]
/** One person should not do both steps of a pair on the same item (dbt/seeds/sod_rules.csv). */
const RULES = [
  [ORDER, GOODS],
  [ORDER, APPROVE],
  [BOOKED, UNBLOCK],
  [BOOKED, CLEARED],
]

const monthStart = (month: number) => Date.UTC(Math.floor(month / 12), ((month % 12) + 12) % 12, 1)

/**
 * Finds the time the data is about, as [from, to) in milliseconds. It starts at the busiest month and goes
 * on while the neighbours are busy too. Old orders may be a year older; anything further away is
 * a typing error or a test, like the public log's invoices from 1948.
 */
function periodOf(time: Float64Array, n: number): [number, number] {
  const days = new Map<number, number>()
  for (let e = 0; e < n; e++) {
    if (time[e] === UNDATED) continue
    const day = Math.floor(time[e] / DAY_MS)
    days.set(day, (days.get(day) ?? 0) + 1)
  }
  const months = new Map<number, number>()
  for (const [day, events] of days) {
    const d = new Date(day * DAY_MS)
    const month = d.getUTCFullYear() * 12 + d.getUTCMonth()
    months.set(month, (months.get(month) ?? 0) + events)
  }
  let top = 0
  for (const [month, events] of months) if (events > (months.get(top) ?? 0)) top = month
  const most = months.get(top) ?? 0
  const edge = (step: number) => {
    let last = top
    let before = most
    for (let month = top + step; Math.abs(month - last) <= 13; month += step) {
      const events = months.get(month) ?? 0
      if (events && events >= Math.min(most * 0.005, before * 0.05)) [last, before] = [month, events]
    }
    return last
  }
  return [monthStart(edge(-1) - 12), monthStart(edge(1) + 1)]
}

export interface Assembled {
  items: Items
  /** So many items were left out because one of their dates is far off. */
  odd: number
  /** So many items have each milestone, by role. */
  known: Record<Role, number>
  /** Each duties rule has two sides; these say whether the first and the second name a person. */
  sides: [boolean, boolean][]
  /** The steps have their final roles here. */
  steps: Step[]
  /** This is the draft's number of each item. */
  kept: Uint32Array
}

/** Turns the number each item has into a list of names with the most frequent first. */
export function dimension(of: Uint32Array, texts: string[]): Dimension {
  const count = new Uint32Array(texts.length)
  for (const k of of) count[k]++
  const names = texts.map((text, k) => ({ text, k })).filter(({ k }) => count[k])
  names.sort((a, b) => count[b.k] - count[a.k] || (a.text < b.text ? -1 : 1))
  const place = new Uint32Array(texts.length)
  names.forEach(({ k }, i) => (place[k] = Math.min(i, 65_535)))
  const out = names.length > 256 ? new Uint16Array(of.length) : new Uint8Array(of.length)
  for (let i = 0; i < of.length; i++) out[i] = place[of[i]]
  return { names: names.length ? names.slice(0, 65_536).map((n) => n.text) : [''], of: out }
}

export function assemble(
  d: Draft,
  /** Returns the matching rule of an item, or '' when the file has none. */
  flowOf: (item: number, received: boolean) => string,
  /** A booked invoice also tells that there was one, if the file has no invoice date. */
  billFromBooking: boolean,
): Assembled {
  const steps = settle(d.steps)
  const role = Uint8Array.from(steps, (s) => (s.role ? ROLES.indexOf(s.role) + 1 : 0))
  const changes = Uint8Array.from(steps, (s) => (s.changes ? 1 : 0))
  /** This is the usual place of a step in the process, for events of the same day; it is 0 when the file has the time. */
  const rank = Uint8Array.from(steps, place)
  const [start, end] = periodOf(d.time, d.events)

  // An item stays if all its dates are inside the period and it has at least one.
  const dated = new Uint32Array(d.n)
  const far = new Uint8Array(d.n)
  /** Says whether a step has real times; dates alone can only be compared as days. */
  const timed = new Uint8Array(steps.length)
  const from = new Uint32Array(d.n + 1)
  for (let e = 0; e < d.events; e++) {
    const [i, t] = [d.item[e], d.time[e]]
    from[i + 1]++
    if (t === UNDATED) continue
    dated[i]++
    if (t < start || t >= end) far[i] = 1
    if (t % DAY_MS) timed[d.step[e]] = 1
  }
  const exact = new Uint8Array(ROLES.length + 1)
  timed.forEach((yes, s) => yes && (exact[role[s]] = 1))
  for (let s = 0; s < rank.length; s++) if (timed[s]) rank[s] = 0
  for (let i = 0; i < d.n; i++) from[i + 1] += from[i]
  const at = new Uint32Array(d.events)
  const next = from.slice(0, d.n)
  for (let e = 0; e < d.events; e++) at[next[d.item[e]]++] = e

  let n = 0
  let odd = 0
  let days = 0
  for (let i = 0; i < d.n; i++) {
    if (far[i]) odd++
    else if (dated[i]) [n, days] = [n + 1, days + dated[i]]
  }
  const known = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<Role, number>
  const sides = RULES.map((): [boolean, boolean] => [false, false])
  const milestone = () => new Int32Array(n).fill(NEVER)
  const times = { po: milestone(), goods: milestone(), bill: milestone(), booked: milestone(), paid: milestone() }
  const bits = new Uint16Array(n)
  const flow = new Uint32Array(n)
  const flows = new Names()
  const order = new Uint32Array(n)
  const stepFrom = new Uint32Array(n + 1)
  const day = new Uint16Array(days)
  const repeat = new Uint16Array(days)
  const total = steps.map((s): Activity => ({ name: s.name, stage: s.stage, changes: s.changes, events: 0, items: 0, batch: 0, person: 0 }))
  const paths = new Dict()
  const pathOf = new Uint32Array(n)
  const kept = new Uint32Array(n)

  const first = new Float64Array(ROLES.length + 1)
  const people: number[][] = ROLES.map(() => []).concat([[]])
  const seenIn = new Int32Array(steps.length).fill(-1)
  let walk = new Uint8Array(1024)
  let written = 0
  const minutes = (t: number) => (t === Infinity ? NEVER : Math.floor((t - start) / MINUTE))
  const before = (a: number, b: number) =>
    exact[a] && exact[b] ? first[a] < first[b] : Math.floor(first[a] / DAY_MS) < Math.floor(first[b] / DAY_MS)

  for (let i = 0, k = 0; i < d.n; i++) {
    if (far[i] || !dated[i]) continue
    const events = sorted(at.subarray(from[i], from[i + 1]), d, rank)
    first.fill(Infinity)
    for (const p of people) p.length = 0
    if (events.length > walk.length) walk = new Uint8Array(events.length * 2)
    let length = 0
    let bit = 0
    for (const e of events) {
      const [s, t, who] = [d.step[e], d.time[e], d.who[e]]
      const r = role[s]
      if (changes[s]) bit |= BIT.changed
      if (r && who > 1 && !people[r].includes(who)) people[r].push(who)
      if (t === UNDATED) continue
      if (t < first[r]) first[r] = t
      const a = total[s]
      a.events++
      if (who === 1) a.batch++
      else if (who) a.person++
      if (seenIn[s] !== k) [seenIn[s], a.items] = [k, a.items + 1]
      // The same step several times in a row is one step of the path.
      if (length && walk[length - 1] === s) {
        repeat[written - 1]++
        continue
      }
      walk[length++] = s
      day[written++] = Math.floor((t - start) / DAY_MS)
    }
    if (billFromBooking) first[BILL] = first[BOOKED]
    const received = first[GOODS] < Infinity
    const name = flowOf(i, received)
    if (first[BILL] < Infinity && first[ORDER] < Infinity && before(BILL, ORDER)) bit |= BIT.early
    if (first[CLEARED] < Infinity) {
      bit |= PAID
      if (flowNeeds(name).goods && (!received || before(CLEARED, GOODS))) bit |= BIT.prepaid
    }
    RULES.forEach(([a, b], rule) => {
      if (people[a].length) sides[rule][0] = true
      if (people[b].length) sides[rule][1] = true
      if (people[a].some((p) => people[b].includes(p))) bit |= BIT.duties | (1 << (RULE_SHIFT + rule))
    })
    ROLES.forEach((r, x) => {
      if (first[x + 1] < Infinity) known[r]++
    })
    times.po[k] = minutes(first[ORDER])
    times.goods[k] = minutes(first[GOODS])
    times.bill[k] = minutes(first[BILL])
    times.booked[k] = minutes(first[BOOKED])
    times.paid[k] = minutes(first[CLEARED])
    bits[k] = bit
    flow[k] = flows.id(name)
    pathOf[k] = paths.add(walk, 0, length)
    kept[k] = i
    order[k] = d.order[i]
    stepFrom[++k] = written
  }

  const none = (): Dimension => ({ names: [''], of: new Uint8Array(n) })
  const items: Items = {
    source: 'file',
    title: '',
    n,
    epoch: start,
    dims: { vendor: none(), area: none(), type: none(), flow: dimension(flow, flows.texts) },
    bits,
    checks: [],
    times,
    paths: numbered(paths, pathOf, total),
    steps: { from: stepFrom, day: day.slice(0, written), repeat: repeat.slice(0, written), order, orders: [], no: [] },
  }
  return { items, odd, known, sides, steps, kept }
}

/** Sorts events in the order they happened. The same moment keeps the file's order, the same day the usual one. */
function sorted(events: Uint32Array, d: Draft, rank: Uint8Array): Uint32Array | number[] {
  const { time, step } = d
  const usual = (a: number, b: number) => {
    const [x, y] = [rank[step[a]], rank[step[b]]]
    return x && y ? x - y : 0
  }
  const later = (a: number, b: number) => time[a] - time[b] || usual(a, b) || a - b
  let i = 1
  while (i < events.length && !(later(events[i - 1], events[i]) > 0)) i++
  if (i >= events.length) return events
  if (events.length > 40) return Array.from(events).sort((a, b) => (time[a] === time[b] ? later(a, b) : time[a] < time[b] ? -1 : 1))
  for (; i < events.length; i++) {
    const e = events[i]
    let k = i
    while (k && later(events[k - 1], e) > 0) events[k] = events[--k]
    events[k] = e
  }
  return events
}

/** Numbers paths and activities by how common they are. */
function numbered(paths: Dict, of: Uint32Array, total: Activity[]): Items['paths'] {
  const used = total.map((a, s) => ({ a, s })).filter(({ a }) => a.events)
  used.sort((x, y) => y.a.events - x.a.events || (x.a.name < y.a.name ? -1 : 1))
  const activity = new Uint8Array(total.length)
  used.forEach(({ s }, k) => (activity[s] = k))

  const count = new Uint32Array(paths.size)
  for (const p of of) count[p]++
  const order = Array.from({ length: paths.size - 1 }, (_, k) => k + 1).sort((a, b) => count[b] - count[a] || a - b)
  const place = new Uint32Array(paths.size)
  const from = new Uint32Array(order.length + 1)
  order.forEach((p, k) => {
    place[p] = k
    from[k + 1] = from[k] + paths.raw(p).length
  })
  const steps = new Uint8Array(from[order.length])
  order.forEach((p, k) => {
    const walk = paths.raw(p)
    for (let i = 0; i < walk.length; i++) steps[from[k] + i] = activity[walk[i]]
  })
  const number = order.length > 65_536 ? new Uint32Array(of.length) : new Uint16Array(of.length)
  for (let i = 0; i < of.length; i++) number[i] = place[of[i]]
  return { activities: used.map(({ a }) => a), of: number, from, steps }
}
