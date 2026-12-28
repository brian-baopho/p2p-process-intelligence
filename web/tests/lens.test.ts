// The part of the company a visitor looks at. Every page counts on a copy of these items only; that
// has to come to the same numbers as filtering the whole data, and every page has to survive it.

import { describe, expect, test } from 'vitest'
import { context } from '../src/answer/kit.ts'
import { chip, facet, facetChecks, toggled, toggledName } from '../src/answer/lens.ts'
import type { Ctx } from '../src/answer/types.ts'
import { linkTo, read } from '../src/app/links.ts'
import { handOvers, isCart, standIns, visits } from '../src/engine/flow.ts'
import { narrow } from '../src/engine/narrow.ts'
import { run, type Query } from '../src/engine/query.ts'
import type { Filter } from '../src/engine/select.ts'
import { needs, select } from '../src/engine/select.ts'
import { line } from '../src/story/opening.ts'
import { CHAPTERS, isPage, SCENES, VIEW, VIEWS, type PageId } from '../src/story/pages.ts'
import { scene } from '../src/story/scenes.ts'
import type { Room } from '../src/stage/pictures.ts'
import { plain } from '../src/text/rich.ts'
import { company } from './data.ts'

const { items, sketch } = company
const LENSES: Record<string, Filter> = {
  packaging: [{ by: 'area', is: ['Packaging'] }],
  'packaging in spring': [{ by: 'area', is: ['Packaging'] }, { ordered: ['2018-03', '2018-04'] }],
  'one vendor': [{ by: 'vendor', is: ['vendorID_0550'] }],
  consignment: [{ by: 'flow', is: ['Consignment'] }],
  'only early invoices': [{ check: 'early' }],
  'nothing wrong': [{ check: 'any', not: true }],
  'price changed': [{ step: 'Change Price' }],
  'the most common path': [{ path: [1] }],
  'a handful': [{ by: 'area', is: ['Energy'] }],
  'one item': [{ by: 'vendor', is: [items.dims.vendor.names[items.dims.vendor.of[items.n - 1]]] }, { ordered: ['2018-01', '2018-01'] }],
}
const part = (lens: Filter, lang: 'en' | 'de' = 'en'): Ctx => {
  const p = narrow(items, sketch, lens)
  return { ...context(p.items, p.sketch, undefined, lang), lens, index: p.index }
}

describe('a part counts like the whole with a filter', () => {
  const queries: Query[] = [
    { measure: 'items', stat: 'count' },
    { measure: 'problem', stat: 'share' },
    { measure: 'changed', stat: 'count' },
    { measure: 'early', stat: 'share' },
    { measure: 'clean', stat: 'share' },
    { measure: 'blocked', stat: 'count' },
    { measure: 'order_paid', stat: 'median' },
    { measure: 'booked_paid', stat: 'p90' },
    { measure: 'items', stat: 'value', where: [{ check: 'any' }] },
    { measure: 'items', stat: 'count', where: [{ by: 'class', is: ['A'] }] },
  ]
  test.each(Object.entries(LENSES))('%s', (_, lens) => {
    const p = narrow(items, sketch, lens)
    for (const q of queries) {
      const [own, all] = [run(p.items, q), run(items, { ...q, within: lens })]
      // Consignment items are never paid, so they have no time until payment.
      if (Number.isNaN(all)) expect(own).toBeNaN()
      else expect(own, JSON.stringify(q)).toBeCloseTo(all, 9)
    }
    // Every item keeps its own days and steps.
    const s = p.items.steps!
    for (let k = 0; k < p.items.n; k += Math.ceil(p.items.n / 40)) {
      const i = p.index[k]
      expect([...s.day.subarray(s.from[k], s.from[k + 1])]).toEqual([...items.steps!.day.subarray(items.steps!.from[i], items.steps!.from[i + 1])])
      expect(p.items.dims.vendor.names[p.items.dims.vendor.of[k]]).toBe(items.dims.vendor.names[items.dims.vendor.of[i]])
    }
  })
})

test('the filter says how many items every choice leaves', () => {
  const lens: Filter = [{ by: 'area', is: ['Sales'] }, { check: 'changed' }]
  const areas = facet(items, 'area', lens)
  // Its own names stay to choose from, counted with everything else that is set.
  expect(areas.find((x) => x.name === 'Packaging')!.n).toBe(run(items, { measure: 'items', stat: 'count', where: [{ by: 'area', is: ['Packaging'] }, { check: 'changed' }] }))
  expect(facetChecks(items, lens).duties).toBe(run(items, { measure: 'duties', stat: 'count', where: [lens[0]] }))
  const months = facet(items, 'month', [])
  expect(months.reduce((s, x) => s + x.n, 0)).toBe(items.n)
  expect(months[0].name).toBe('2018-01')
})

test('a tap adds a condition, a second one takes it away', () => {
  let lens: Filter = toggled([], { step: 'Change Price' })
  lens = toggledName(lens, 'area', 'Sales')
  lens = toggledName(lens, 'area', 'Packaging')
  expect(lens.map((c) => chip(c, 'en'))).toEqual(['Price changed', 'Sales and Packaging'])
  lens = toggled(toggled(lens, { check: 'early' }), { check: 'duties' })
  expect(lens).toHaveLength(3)
  lens = toggledName(toggledName(lens, 'area', 'Sales'), 'area', 'Packaging')
  expect(toggled(toggled(lens, { check: 'duties' }), { step: 'Change Price' })).toEqual([])
})

describe('links', () => {
  test.each(Object.entries(LENSES))('%s comes back from its address', (_, lens) => {
    for (const id of [...SCENES, ...VIEWS]) {
      const back = read(linkTo({ kind: 'scene', id }, lens))
      expect(back.lens).toEqual(lens)
      expect('scene' in back && back.scene).toBe(id)
    }
    expect(read(linkTo({ kind: 'asked', question: 'Why? 100 % & more' }, lens))).toEqual({ question: 'Why? 100 % & more', lens })
  })
  test('what is set on a view is part of the address', () => {
    const view = { ...VIEW, by: 'long' as const, steps: 17, see: 'duties' as const, vendor: 'vendorID_0197' }
    expect(read(linkTo({ kind: 'scene', id: 'map' }, [], view)).view).toEqual({ by: 'long', steps: 17 })
    expect(read(linkTo({ kind: 'scene', id: 'matrix' }, [], view)).view).toEqual({ see: 'duties' })
    expect(read(linkTo({ kind: 'scene', id: 'calls' }, [], view))).toEqual({ scene: 'calls', view: { vendor: 'vendorID_0197' }, lens: [] })
  })
  test.each([
    ['#process', 'map', []],
    ['#process?area=Packaging&from=2018-03&to=2018-05', 'map', [{ by: 'area', is: ['Packaging'] }, { ordered: ['2018-03', '2018-05'] }]],
    ['#controls?issue=sod', 'matrix', []],
    ['#controls?issue=paid_before_gr&flow=3-way%2C+invoice+after+GR', 'matrix', [{ by: 'flow', is: ['3-way, invoice after GR'] }]],
    ['#vendors', 'vendors', []],
    ['#vendors?vendor=vendorID_0550', 'calls', []],
    ['#plan', 'fix', []],
    ['#log', 'line', undefined],
    ['#about', 'author', undefined],
    ['#where', 'where', []],
    ['#why', 'why', []],
    ['#briefing', 'line', []],
    ['#process?from=garbage&vendor=', 'map', [{ by: 'vendor', is: [''] }]],
  ] as [string, PageId, Filter | undefined][])('%s still leads to the right page', (hash, page, lens) => {
    const t = read(hash)
    expect('scene' in t && t.scene).toBe(page)
    expect(t.lens).toEqual(lens)
  })
  test('every page has a chapter', () => {
    for (const id of [...SCENES, ...VIEWS]) expect(isPage(id) && CHAPTERS.filter((c) => c.pages.includes(id))).toHaveLength(1)
  })
})

describe('hand-overs', () => {
  test('nobody is lost on the way', () => {
    const all = handOvers(items)
    const p = items.paths!
    let steps = 0
    for (let i = 0; i < items.n; i++) steps += p.from[p.of[i] + 1] - p.from[p.of[i]] - 1
    expect(all.reduce((s, h) => s + h.n, 0)).toBe(steps)
    expect(all[0].n).toBeGreaterThan(all[1].n)
  })
  test('the steps of a shopping cart are one step', () => {
    const names = items.paths!.activities.map((a) => a.name)
    const as = standIns(items)
    expect(new Set(as).size).toBe(names.length - names.filter(isCart).length + 1)
    const cart = names.findIndex(isCart)
    const mask = new Uint8Array(items.n)
    for (const name of names.filter(isCart)) select(items, [{ step: name }]).forEach((x, i) => x && (mask[i] = 1))
    expect(visits(items, as)[cart]).toBe(mask.reduce((s, x) => s + x, 0))
  })
})

const ROOMS: Room[] = [
  { x: 58, y: 290, w: 1324, h: 510, phone: false, ground: 860, width: 1440 },
  { x: 18, y: 8, w: 354, h: 330, phone: true, ground: 350, width: 390 },
]
describe.each(Object.entries(LENSES))('every page about %s', (_, lens) => {
  test.each(['en', 'de'] as const)('%s', (lang) => {
    const c = part(lens, lang)
    expect(needs(lens)).toBeDefined()
    for (const id of [...SCENES, ...VIEWS]) {
      const s = id === 'line' ? line(c) : scene(id, c, VIEW)
      if (!s) continue
      const said = [s.headline, ...s.body, ...(s.table?.rows.flat() ?? [])].map(plain).join('\n')
      expect(said, id).not.toMatch(/NaN|undefined|Infinity|\bnull\b/)
      // The name of the author is drawn by the browser.
      for (const room of id === 'author' ? [] : ROOMS) {
        const f = s.picture?.build(room).formation
        if (f) expect(f.place.every(Number.isFinite), `${id} has a place for everybody`).toBe(true)
      }
    }
  })
})
