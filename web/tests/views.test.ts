// The deeper views: their headlines rest on the published numbers, and the things on a picture lead
// to where they say.

import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { context } from '../src/answer/kit.ts'
import { lookedAt } from '../src/answer/lens.ts'
import { csvOf } from '../src/app/save.ts'
import { linkTo, read } from '../src/app/links.ts'
import { handOvers, lateSteps, standIns, waysOf } from '../src/engine/flow.ts'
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
  expect(said('blocks')).toMatch(/14 days longer.*52 days with a block and 38 days without/)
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
