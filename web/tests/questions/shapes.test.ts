// Questions that go in two directions, compare periods or ask what comes first. Version 3 answered
// each of these with something else, sometimes with full confidence. The numbers in the answers go
// to golden/answers.json, and tests/test_answers.py counts them again with SQL written by hand.

import { describe, expect, test } from 'vitest'
import { context, needsOf, tell } from '../../src/answer/answer.ts'
import { ASK } from '../../src/answer/questions.ts'
import type { Items } from '../../src/data/items.ts'
import type { Filter } from '../../src/engine/select.ts'
import { languageOf } from '../../src/question/language.ts'
import { closest } from '../../src/question/known.ts'
import { leadOn, lensFor } from '../../src/question/lead.ts'
import { normal } from '../../src/question/normal.ts'
import { TESTED } from '../../src/question/tested.ts'
import { understand } from '../../src/question/understand.ts'
import { plain } from '../../src/text/rich.ts'
import { company } from '../data.ts'

const { items, sketch, facts } = company
const ctx = { en: context(items, sketch, facts, 'en'), de: context(items, sketch, facts, 'de') }
const ask = (question: string) => {
  const u = understand(question, items)
  const parts = tell(ctx[languageOf(normal(question)) === 'de' ? 'de' : 'en'], question, u.plan).parts
  return { ...u, parts, says: parts.map((a) => [a.headline, ...a.body].map(plain).join(' ')).join(' ') }
}

describe('what version 3 got wrong', () => {
  test.each<[string, string, RegExp]>([
    ['What is changed most often after ordering?', 'view changes', /mostly the quantity, then the price/],
    ['Was wird nach der Bestellung am häufigsten geändert?', 'view changes', /Menge, danach der Preis/],
    ['Where do items wait the longest?', 'view waiting', /longest for the payment, not for the goods/],
    ['Welche Schritte dauern am längsten?', 'view waiting', /auf die Zahlung, nicht auf die Ware/],
    ['Which vendors improved over the year?', 'shift', /got better the most: from 51\.8% to 3\.2%/],
    ['Which vendors should we talk to first?', 'view calls', /Three calls pay off first/],
    ['Do blocked payments take longer?', 'view blocks', /^Yes\. .*14 days longer/],
    ['Dauern gesperrte Zahlungen länger?', 'view blocks', /^Ja\. .*14 Tage länger/],
    ['Show rework for Sales in March and April by vendor', 'rank', /from March to April 2018/],
    ['Rework by spend area and matching type', 'cross', /Goods must come first/],
    ['Nacharbeit je Warengruppe und Monat', 'cross', /Trading & End Products im August 2018 mit 42,5\s%/],
    ['What share of orders goes straight through without any manual change?', 'count', /82\.2% of the items went straight through/],
    ['Um wie viel Prozentpunkte liegt Packaging unter dem Durchschnitt?', 'count', /4,2 Prozentpunkte unter dem Durchschnitt/],
    ['Show me a process map', 'view map', /four steps/],
    // A question that can be answered with yes or no is.
    ['Is vendor 0136 a problem?', 'count', /^Yes, but less often than elsewhere: 2,176/],
    ['Does the invoice often come before the goods?', 'before', /^Rarely: for 7\.8%/],
    ['Are most orders paid within 60 days?', 'within', /^No: 33\.2%/],
    ['Werden die meisten Waren innerhalb einer Woche geliefert?', 'within', /^Nein: 37,5\s%/],
    ['Do we pay too early?', 'count', /^Yes: 655 items were paid before the goods arrived/],
    ['Do we pay invoices twice?', 'count', /9,616 items with more than one booked invoice/],
    ['Gibt es Lieferanten ohne Probleme?', 'loyal', /253 von 1\.972 Lieferanten/],
    // Several problems on one item are explained.
    ['Haben manche Positionen mehrere Probleme gleichzeitig?', 'pairs', /4\.824 zwei und 201 drei oder vier/],
  ])('%s', (question, kind, says) => {
    const { plan, sure, exact, says: text } = ask(question)
    const [s] = plan.steps
    expect(s.kind === 'view' ? `view ${s.page}` : s.kind).toBe(kind)
    expect(sure || exact).toBe(true)
    expect(text).toMatch(says)
  })

  test('a count says what was counted', () => {
    for (const [q, says] of [['How many items were corrected?', /./], ['Wie viele Positionen verletzen die Funktionstrennung?', /./], ['Do we pay invoices twice?', /part deliveries/]] as const) {
      const { parts } = ask(q)
      expect(plain(parts[0].note ?? []), q).toMatch(says)
    }
  })

  test('two different questions about vendors get two different answers', () => {
    expect(ask('Which vendors improved over the year?').says).not.toBe(ask('Which vendors should we talk to first?').says)
  })

  test('the next question is never the one that was just asked', () => {
    for (const lang of ['en', 'de'] as const)
      for (const pair of Object.values(ASK)) {
        const question = pair[lang === 'de' ? 1 : 0]
        const { plan } = understand(question, items)
        const { parts } = tell(ctx[lang], question, plan)
        const next = leadOn(parts[parts.length - 1].next, question, plan, items, lang)
        expect(next, question).not.toContain(question)
        for (const q of next) expect(JSON.stringify(understand(q, items).plan.steps), `${question} > ${q}`).not.toBe(JSON.stringify(plan.steps))
      }
  })
})

test('a question means the same whether all data has arrived or only the first half of it', () => {
  const { class: _, ...dims } = items.dims
  const half: Items = { ...items, dims, steps: undefined, value: undefined }
  for (const line of TESTED.trim().split('\n')) {
    if (line.startsWith('>')) continue
    const { plan } = understand(line, items)
    expect(JSON.stringify(understand(line, half).plan), line).toBe(JSON.stringify(plan))
    expect(needsOf(plan).has('times'), line).toBe(true)
  }
})

test('without an answer the closest tested questions stand there, in the same language', () => {
  const { plan, sure } = understand('Is the zebra crossing rate of purchasing fine', items)
  expect(plan.steps).toEqual([{ kind: 'missing', topic: 'unknown' }])
  expect(sure).toBe(false)
  for (const [q, lang] of [['zebra vendors rework crossing stripes', 'en'], ['Zebra Lieferanten Nacharbeit Streifen über die Straße', 'de']] as const) {
    const near = closest(q, lang)
    expect(near.length).toBeGreaterThan(1)
    for (const x of near) {
      expect(languageOf(normal(x)) ?? lang).toBe(lang)
      expect(understand(x, items).sure).toBe(true)
    }
  }
})

describe('the filter on the page gives way to what the question names', () => {
  const area = (name: string): Filter[number] => ({ by: 'area', is: [name] })
  const spring: Filter[number] = { ordered: ['2018-03', '2018-04'] }
  const left = (question: string, lens: Filter) => lensFor(understand(question, items).plan, lens, items)
  test('another area, all areas, all months, or a vendor from elsewhere', () => {
    expect(left('How is Sales doing?', [area('Packaging'), spring])).toEqual([spring])
    expect(left('Which spend area has the most rework?', [area('Packaging')])).toEqual([])
    expect(left('How did rework develop over the year?', [area('Packaging'), spring])).toEqual([area('Packaging')])
    expect(left('How is vendorID_0104 doing?', [area('Marketing')])).toEqual([])
  })
  test('everything else is asked about the part on the page', () => {
    const lens = [area('Packaging'), spring]
    expect(left('What is our rework rate?', lens)).toBe(lens)
    expect(left('Which vendors cause the most rework?', lens)).toBe(lens)
  })
})

test('the answers that tests/test_answers.py counts again', async () => {
  const questions = [
    'What percentage of invoices is paid within 30 days?',
    'How many vendors have no problems at all?',
    'How many items had both the price and the quantity changed?',
    'Rework rate per quarter',
    'Rework rate by spend area and month',
    'Which vendors improved over the year?',
    'How long does it take from the goods receipt to payment?',
    'What share of the order value has a problem?',
    'Do larger orders have more problems?',
    'Which vendor has the most purchase orders?',
  ]
  await expect(`${JSON.stringify(Object.fromEntries(questions.map((q) => [q, ask(q).says])), null, 1)}\n`).toMatchFileSnapshot('../golden/answers.json')
})
