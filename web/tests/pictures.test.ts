import { expect, test } from 'vitest'
import { context, legendOf, fieldPicture } from '../src/answer/kit.ts'
import { daysPicture } from '../src/answer/times.ts'
import { INK } from '../src/crowd/formation.ts'
import { ANY_CHECK, BIT } from '../src/data/items.ts'
import { oneInk, wordScene } from '../src/stage/pictures.ts'
import { halve, num, plain, r } from '../src/text/rich.ts'
import { company } from './data.ts'

const { items, sketch, facts } = company
const en = context(items, sketch, facts, 'en')
const de = context(items, sketch, facts, 'de')

test('every item has one colour, and it is the colour of a problem it really has', () => {
  for (let i = 0; i < items.n; i++) {
    const bits = items.bits[i] & ANY_CHECK
    const ink = oneInk(items.bits[i], i)
    if (!bits) expect(ink).toBe(INK.calm)
    else if (!Object.values(BIT).includes(ink) || !(bits & ink)) throw new Error(`item ${i} has the problems ${bits} and the colour ${ink}`)
  }
})

test('the legend names the colours that can be seen, the most frequent first', () => {
  expect(legendOf(en, () => true)?.map((x) => x.text)).toEqual(['corrected', 'one person instead of two', 'invoiced too early', 'no problem'])
  expect(legendOf(de, (i) => (items.bits[i] & ANY_CHECK) === BIT.prepaid)?.map((x) => x.text)).toEqual(['zu früh bezahlt'])
  expect(legendOf(en, (i) => !(items.bits[i] & ANY_CHECK))).toBeUndefined()
  expect(legendOf(en, () => false)).toBeUndefined()
})

test('pictures with one colour need no legend, pictures of all problems have one', () => {
  expect(fieldPicture(en, 'changed', []).legend).toBeUndefined()
  expect(fieldPicture(en, 'problem', []).legend).toHaveLength(4)
  expect(daysPicture(en, 'order_goods', [], [], 50).legend).toHaveLength(4)
})

test('the crowd writes words that can be seen', () => {
  const { formation } = wordScene(items, { x: 0, y: 0, w: 1000, h: 300, ground: 320, width: 1000, phone: false }, { w: 1000, h: 300, inside: (x) => x % 100 < 50 })
  let seen = 0
  for (let i = 0; i < items.n; i++) seen += +(formation.look[4 * i + 3] === 255 && formation.place[4 * i + 1] < 300)
  expect(seen).toBeGreaterThan(30_000)
})

test('a long text is cut after its first sentence', () => {
  const cut = (text: Parameters<typeof halve>[0]) => halve(text).map(plain)
  expect(cut(['The first sentence says one thing. The second adds another.'])).toEqual(['The first sentence says one thing.', 'The second adds another.'])
  expect(cut(r`In December it was not more but ${num('11.8%')}. It only looks better.`)).toEqual(['In December it was not more but 11.8%.', 'It only looks better.'])
  // Neither a short "No." nor an abbreviation or a date ends the first sentence.
  expect(cut(['No. The amounts are not in any real currency. They were scaled.'])).toEqual(['No. The amounts are not in any real currency.', 'They were scaled.'])
  expect(cut(['Das betrifft viele Positionen, z. B. Verpackungen vom 3. Mai. Der Rest passt.'])).toEqual(['Das betrifft viele Positionen, z. B. Verpackungen vom 3. Mai.', 'Der Rest passt.'])
  expect(cut(['There is only one sentence here, however long it may be.'])).toEqual(['There is only one sentence here, however long it may be.', ''])
})
