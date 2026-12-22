// The evaluation set of the question box: what people type, and what must be understood.
import { describe as group, expect, it } from 'vitest'
import { answer, suggestions } from '../src/ask/answer.ts'
import { checkNumbers } from '../src/ask/guard.ts'
import { type Intent, type MetricId, parse, type Question } from '../src/ask/parse.ts'
import { unpack } from '../src/core/kpi.ts'
import type { Bundle } from '../src/core/types.ts'
import bundle from '../src/data/p2p.json'
import { de } from '../src/i18n/de.ts'
import { en } from '../src/i18n/en.ts'
import { makeFmt } from '../src/i18n/format.ts'

const d = unpack(bundle as unknown as Bundle)
type Expect = [string, Intent, (MetricId | null)?, Partial<Question>?]

const QUESTIONS: Expect[] = [
  ['What should we look at first?', 'findings'],
  ['Was sollten wir zuerst ansehen?', 'findings'],
  ['give me a summary', 'findings'],
  ['Was läuft schief?', 'findings'],
  ['any anomalies?', 'findings'],
  ['Where does rework come from?', 'drivers', 'rework'],
  ['Woher kommt die Nacharbeit?', 'drivers', 'rework'],
  ['why are invoices dated before the order?', 'drivers', 'invoice_before_po'],
  ['Warum kommen Rechnungen vor der Bestellung?', 'drivers', 'invoice_before_po'],
  ['Which vendors send invoices before the order?', 'vendors', 'invoice_before_po'],
  ['Welche Lieferanten schicken Rechnungen vor der Bestellung?', 'vendors', 'invoice_before_po'],
  ['top 10 suppliers to talk to', 'vendors', null, { count: 10 }],
  ['tell me about vendor 550', 'vendor', null, { vendors: ['vendorID_0550'] }],
  ['Was ist mit vendorID_0534?', 'vendor', null, { vendors: ['vendorID_0534'] }],
  ['Where do we wait the longest?', 'slowest'],
  ['Wo warten wir am längsten?', 'slowest'],
  ['what is the bottleneck', 'slowest'],
  ['Wo ist der Engpass?', 'slowest'],
  ['Is rework getting better?', 'trend', 'rework'],
  ['Wird die Nacharbeit weniger?', 'trend', 'rework'],
  ['trend of straight-through in Packaging', 'trend', 'clean', { areas: ['Packaging'] }],
  ['How did days to payment develop?', 'trend', 'days'],
  ['What if the top 5 vendors had contracts?', 'whatif', null, { count: 5 }],
  ['Was wäre, wenn die Top 5 Lieferanten Verträge hätten?', 'whatif', null, { count: 5 }],
  ['what if we sign contracts with 3 vendors and 60% follow', 'whatif', null, { count: 3, share: 0.6 }],
  ['What does straight through mean?', 'define', 'clean'],
  ['Was bedeutet glatt durchgelaufen?', 'define', 'clean'],
  ['how is rework calculated?', 'define', 'rework'],
  ['Was ist Funktionstrennung?', 'define', 'sod'],
  ['Compare rework in Logistics and Sales', 'compare', 'rework', { areas: ['Logistics', 'Sales'] }],
  ['Vergleiche die Nacharbeit in Logistik und Vertrieb', 'compare', 'rework', { areas: ['Logistics', 'Sales'] }],
  ['packaging vs marketing', 'compare', null, { areas: ['Marketing', 'Packaging'] }],
  ['compare march and june straight-through', 'compare', 'clean', { months: ['2018-03', '2018-06'] }],
  ['Which spend area has the most rework?', 'rank', 'rework', { by: 'area', high: true }],
  ['Welcher Bereich hat die wenigste Nacharbeit?', 'rank', 'rework', { by: 'area', high: false }],
  ['worst area for straight through', 'rank', 'clean', { by: 'area', high: false }],
  ['which flow is the fastest, how long does it take?', 'rank', 'days', { by: 'flow', high: false }],
  ['which month had most rework', 'rank', 'rework', { by: 'month' }],
  ['How is Packaging doing?', 'overview', null, { areas: ['Packaging'] }],
  ['Wie läuft es in Logistik?', 'overview', null, { areas: ['Logistics'] }],
  ['What is the rework rate in Packaging in March 2018?', 'kpi', 'rework', { areas: ['Packaging'], months: ['2018-03'] }],
  ['Wie hoch ist die Nacharbeit im Mai?', 'kpi', 'rework', { months: ['2018-05'] }],
  ['rework in q2', 'kpi', 'rework', { months: ['2018-04', '2018-06'] }],
  ['How long does it take from order to payment?', 'kpi', 'days'],
  ['Wie lange dauert es bis zur Zahlung?', 'kpi', 'days'],
  ['how many items are there', 'kpi', 'items'],
  ['Wie viele Bestellpositionen gibt es?', 'kpi', 'items'],
  ['how many items were paid before the goods arrived', 'kpi', 'paid_before_gr'],
  ['straight through in 2-way', 'kpi', 'clean', { flows: ['2-way'] }],
  ['Which duties are not kept apart?', 'sod', 'sod'],
  ['Welche Aufgaben sind nicht getrennt?', 'sod', 'sod'],
  ['What is the most common path?', 'paths'],
  ['Was ist der häufigste Weg?', 'paths'],
  ['what data is in here', 'dimensions'],
  // typing mistakes
  ['wher does rewrok come from', 'drivers', 'rework'],
  ['rework in Packagng', 'kpi', 'rework', { areas: ['Packaging'] }],
  ['welche liefranten sind auffällig', 'vendors'],
  // not about this process
  ['what is the weather', 'unknown'],
  ['asdf', 'unknown'],
  ['', 'unknown'],
]

group('understands', () => {
  it.each(QUESTIONS)('%s', (text, intent, metric, slots = {}) => {
    const q = parse(text, d)
    expect(q.intent).toBe(intent)
    if (metric !== undefined) expect(q.metric).toBe(metric)
    expect(q).toMatchObject(slots)
  })
})

it('keeps the figure for a follow-up question', () => {
  const first = parse('What is the rework rate in Packaging?', d)
  expect(parse('and in Logistics?', d, first)).toMatchObject({ intent: 'kpi', metric: 'rework', areas: ['Logistics'] })
  expect(parse('Und im März?', d, first)).toMatchObject({ metric: 'rework', areas: ['Packaging'], months: ['2018-03'] })
})

for (const [name, t] of Object.entries({ en, de })) {
  const f = makeFmt(name as 'en' | 'de')
  it(`every answer in ${name} is complete`, () => {
    for (const [text] of QUESTIONS) {
      const a = answer(text, d, t, f)
      const all = [a.text, ...a.notes, ...(a.table?.rows.flatMap((r) => [r.label, r.text]) ?? [])].join(' ')
      expect(all, text).not.toMatch(/undefined|NaN|null|\[object/)
      expect(a.text.length, text).toBeGreaterThan(20)
      expect(a.suggest.length).toBeGreaterThan(0)
    }
  })
  it(`every suggested question in ${name} is understood`, () => {
    const s = Object.values(t.ask.suggest).map((x) => (typeof x === 'string' ? x : (x as (a: string, b: string) => string)('Packaging', 'Logistics')))
    for (const text of [...s, ...suggestions(d, t)]) expect(parse(text, d).intent, text).not.toBe('unknown')
  })
}

it('gives the right numbers', () => {
  const f = makeFmt('en')
  const say = (q: string) => answer(q, d, en, f)
  expect(say('straight through rate').text).toBe('82.2% of 183,593 paid items went straight through.')
  expect(say('how long until payment').text).toContain('77 days')
  expect(say('Which vendors send invoices before the order?').text).toMatch(/vendorID_0550 causes 34%.*1,215.*57%/)
  expect(say('Where does rework come from?').text).toContain('Trading & End Products')
  expect(say('Where do we wait the longest?').text).toContain('36 days')
  expect(say('compare rework in Logistics and Sales').go).toMatchObject({ page: 'controls', issue: 'rework' })
  const g = makeFmt('de')
  expect(answer('Quote glatt', d, de, g).text).toBe('82,2\u00a0% von 183.593 bezahlten Positionen sind glatt durchgelaufen.')
})

it('its own answers pass the number check', () => {
  const f = makeFmt('en')
  const a = answer('straight through rate', d, en, f)
  expect(checkNumbers(a.text, [{ rate: 0.8222, n: 183593 }]).unknown).toEqual([])
})
