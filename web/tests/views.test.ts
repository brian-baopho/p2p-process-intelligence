// The deeper views: their headlines rest on the published numbers, and the things on a picture lead
// to where they say.

import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { context } from '../src/answer/kit.ts'
import { levers } from '../src/answer/causes.ts'
import { lookedAt } from '../src/answer/lens.ts'
import { csvOf } from '../src/app/save.ts'
import { linkTo, read } from '../src/app/links.ts'
import { handOvers, lateSteps, standIns, waysOf } from '../src/engine/flow.ts'
import { narrow } from '../src/engine/narrow.ts'
import { partly, whatIf } from '../src/engine/whatif.ts'
import type { Room } from '../src/stage/pictures.ts'
import { VIEW, VIEWS } from '../src/story/pages.ts'
import { scene } from '../src/story/scenes.ts'
import { plain } from '../src/text/rich.ts'
import { company } from './data.ts'

const { items, sketch } = company
const metrics = JSON.parse(readFileSync(new URL('../../reports/metrics.json', import.meta.url), 'utf8'))
const en = context(items, sketch, undefined, 'en')
const said = (id: (typeof VIEWS)[number], view = VIEW) => {
  const s = scene(id, en, view)!
  return [s.headline, ...s.body].map(plain).join(' ')
}

test('the paths are the ones of the published count', () => {
  const { ways, most } = waysOf(items)
  expect(ways.length).toBe(metrics.variants.n_variants)
  expect(most).toBe(metrics.variants.variants_for_80pct)
  expect(ways[0].n / items.n).toBeCloseTo(metrics.variants.top_variant_share, 10)
  expect(said('paths')).toContain('7,415')
})

test('waiting: the payment takes most days, not the delivery', () => {
  const all = handOvers(items, standIns(items))
  const top = all.reduce((a, b) => (b.total > a.total ? b : a))
  const { activities } = items.paths!
  expect([activities[top.from].name, activities[top.to].name]).toEqual(['Record Invoice Receipt', 'Clear Invoice'])
  expect(said('waiting')).toContain('for the payment, not for the goods')
})

test('a price change after the goods arrived is counted per item', () => {
  const price = lateSteps(items, 'Change Price', 'Record Goods Receipt')
  expect(price.n).toBe(11_208)
  expect(price.late / price.n).toBeCloseTo(0.278, 2)
})

test('blocked payments are compared within one kind of invoice check', () => {
  expect(said('blocks')).toMatch(/14 days longer.*same vendor it is only about 4 days.*52 days with a block and 38 days without/)
})

test('heatmap and vendors name what adds most cases, not the highest rate of a tiny group', () => {
  expect(said('matrix')).toContain('Trading & End Products')
  expect(said('vendors')).toMatch(/vendorID_0197/)
  expect(said('vendors', { ...VIEW, see: 'early' })).toMatch(/vendorID_0550/)
})

test.each(['matrix', 'months', 'vendors'] as const)('%s speaks about what is chosen', (id) => {
  const texts = (['problem', 'changed', 'early', 'duties', 'prepaid'] as const).map((see) => said(id, { ...VIEW, see }))
  expect(new Set(texts).size).toBe(5)
})

test('everything that can be tapped is on the picture', () => {
  const rooms: Room[] = [
    { x: 58, y: 290, w: 1324, h: 510, phone: false, ground: 860, width: 1440 },
    { x: 18, y: 8, w: 354, h: 600, phone: true, ground: 620, width: 390 },
  ]
  for (const id of VIEWS) {
    const p = scene(id, en, VIEW)?.picture
    if (!p) continue
    for (const room of rooms) {
      const { anchors, areas } = p.build(room)
      const there = new Set([...anchors, ...(areas ?? [])].map((a) => a.id))
      for (const [key, label] of Object.entries(p.labels)) if (label.tap && id !== 'map') expect(there.has(key), `${id}: ${key}`).toBe(true)
      for (const a of anchors) expect(p.labels[a.id], `${id}: ${a.id} has words`).toBeDefined()
    }
  }
})

test('a cell of the heatmap sets both conditions, and a second tap takes both away', () => {
  const cell = [{ by: 'area' as const, is: ['Sales'] }, { by: 'flow' as const, is: ['Consignment'] }]
  const on = lookedAt([{ by: 'area', is: ['Packaging'] }], cell)
  expect(on).toEqual(cell)
  expect(lookedAt(on, cell)).toEqual([])
})

test('how the vendors are shown is part of the link', () => {
  const view = { ...VIEW, how: 'few' as const, see: 'early' as const }
  const back = read(linkTo({ kind: 'scene', id: 'vendors' }, [], view))
  expect(back.view).toMatchObject({ how: 'few', see: 'early' })
})

describe('tables for Excel', () => {
  const table = { head: ['Vendor', 'Items'], rows: [[['vendorID_0550'], ['1.263']], [['a "b"; c'], ['12,5 %']]] }
  test('German Excel gets semicolons and plain numbers', () => {
    expect(csvOf(table, 'de')).toBe('\uFEFFVendor;Items\r\nLieferant 0550;1263\r\n"a ""b""; c";12,5 %\r\n')
  })
  test('text that Excel would run as a formula stays text', () => {
    expect(csvOf({ head: ['x'], rows: [[['=1+1']], [['+5']], [['-3']]] }, 'en')).toBe("\uFEFFx\r\n'=1+1\r\n+5\r\n-3\r\n")
  })
})

describe('what to do', () => {
  test('the vendors to call are the ones with most cases beyond their size', () => {
    const text = said('calls')
    expect(text).toMatch(/vendorID_0197, vendorID_0550 and vendorID_0316/)
    // One person doing two jobs is our own matter: no vendor gets a call or a letter about it.
    expect(text).not.toMatch(/vendorID_0282/)
  })
  test('a profile has facts, questions and an email', () => {
    const page = (draft: 'facts' | 'questions' | 'mail') => scene('calls', en, { ...VIEW, vendor: 'vendorID_0550', draft })!
    expect(page('facts').body.length).toBeGreaterThan(1)
    expect(page('questions').letter!.map(plain).join(' ')).toMatch(/1\. .*2\. /s)
    expect(page('mail').letter!.map(plain).join(' ')).toMatch(/^Subject: /)
    const back = read(linkTo({ kind: 'scene', id: 'calls' }, [], { ...VIEW, vendor: 'vendorID_0550', draft: 'mail' }))
    expect(back).toMatchObject({ scene: 'calls', view: { vendor: 'vendorID_0550', draft: 'mail' } })
  })
  test('the plan counts what the changes bring back, and its bars add up to it', () => {
    const plan = scene('actions', en, VIEW)!
    expect(plan.letter!.map(plain).join(' ')).toMatch(/10,053 of 51,696/)
    const f = plan.picture!.build({ x: 0, y: 0, w: 700, h: 500, phone: false, ground: 500, width: 1440 }).formation
    let shown = 0
    for (let i = 0; i < items.n; i++) shown += f.look[4 * i + 3] ? 1 : 0
    expect(shown).toBe(10_053)
  })
  test('the plan follows the switches, a visitor’s own change and how often a change works', () => {
    const own = [{ check: 'changed' as const, where: [{ by: 'vendor' as const, is: ['vendorID_0175'] }], part: 0.5 }]
    const text = (doing: typeof VIEW.doing) => scene('actions', en, { ...VIEW, doing })!.letter!.map(plain).join(' ')
    expect(text({ off: ['early'], own: [], reach: 10 })).toMatch(/^Subject.* Two changes(?!.*Place the order before)/)
    expect(text({ off: [], own, reach: 10 })).toMatch(/Four changes.*vendorID_0175/)
    expect(text({ off: [], own: [], reach: 6 })).toMatch(/works in 60% of the cases/)
    expect(plain(scene('actions', en, { ...VIEW, doing: { off: ['early', 'changed', 'duties'], own: [], reach: 10 } })!.headline)).toBe('The plan is empty.')
  })
  test('the plan for a part of the company says so, and has something for its largest problem', () => {
    const lens = [{ by: 'area' as const, is: ['Packaging'] }, { ordered: ['2018-03', '2018-04'] as [string, string] }]
    const p = narrow(items, sketch, lens)
    for (const lang of ['en', 'de'] as const) {
      const c = { ...context(p.items, p.sketch, undefined, lang), lens, index: p.index }
      const letter = scene('actions', c, VIEW)!.letter!.map(plain).join(' ')
      expect(letter).toMatch(/Packaging/)
      expect(letter).toMatch(/19[.,]700/)
      expect(letter).toMatch(lang === 'de' ? /Menge und Preis/ : /quantity and price/)
      expect(letter).not.toMatch(/ganzen Unternehmen|whole company/)
      // Two pages must not say the opposite of each other.
      expect(plain(scene('where', c, VIEW)!.headline)).toMatch(/0175/)
      expect(plain(scene('vendors', c, VIEW)!.headline)).toMatch(/0175/)
    }
  })
  test('a change that works in half of the cases brings back about half', () => {
    const fixes = levers(items)
    const full = whatIf(items, fixes).back
    const half = whatIf(items, fixes.map((x) => partly(items, x, 0.5))).back
    expect(half / full).toBeGreaterThan(0.45)
    expect(half / full).toBeLessThan(0.55)
    expect(whatIf(items, fixes.map((x) => partly(items, x, 1))).back).toBe(full)
  })
})

describe('the dashboard', () => {
  const dash = (view = {}) => scene('board', en, { ...VIEW, ...view })!
  test('its key figures are the official ones', () => {
    expect(dash().kpis!.map((k) => plain(k.value))).toEqual(['251,646', '20.5%', '17.2%', '1.5%', '3.8%', '77 days'])
  })
  test('the course of a figure leaves out months whose orders are still open', () => {
    expect(dash().kpis!.find((k) => k.id === 'changed')!.line).toHaveLength(8)
  })
  test('every item stands in one of the four charts at most, and every label has its place', () => {
    const p = dash().picture!
    const built = p.build({ x: 60, y: 300, w: 1240, h: p.needs!(1240, false), phone: false, ground: 1300, width: 1440 })
    expect(built.formation.look).toHaveLength(4 * items.n)
    const titles = Object.keys(p.labels).filter((id) => id.endsWith('/title'))
    expect(titles).toHaveLength(4)
    const anchors = new Set(built.anchors.map((a) => a.id))
    for (const id of titles) expect(anchors.has(id)).toBe(true)
  })
})

describe('the Power BI page', () => {
  test('shows the public data only', () => {
    expect(scene('powerbi', { ...en, items: { ...items, source: 'file' } }, VIEW)).toBeNull()
  })
  test('has a name for every table in the picture, and every item has a place', () => {
    for (const phone of [false, true]) {
      const { picture } = scene('powerbi', en, VIEW)!
      const built = picture!.build({ x: 0, y: 0, w: phone ? 354 : 800, h: 560, phone, ground: 600, width: phone ? 390 : 1440 })
      expect(built.anchors.map((a) => a.id).sort()).toEqual(Object.keys(picture!.labels).sort())
      const { look } = built.formation
      for (let i = 0; i < items.n; i++) if (!look[4 * i + 3]) throw new Error(`item ${i} is missing`)
    }
  })
})
