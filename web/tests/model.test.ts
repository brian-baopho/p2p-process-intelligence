// The language model may be wrong or make things up. These tests play its part and check that
// the app only ever shows what it has counted itself.

import { describe, expect, test, vi } from 'vitest'
import { heardAs, readPlan } from '../src/ai/plan.ts'
import { settle } from '../src/ai/settle.ts'
import { faults, factsOf, read } from '../src/ai/write.ts'
import { context, tell } from '../src/answer/answer.ts'
import { ABOUT } from '../src/answer/facts.ts'
import type { Step } from '../src/answer/types.ts'
import type { Condition } from '../src/engine/select.ts'
import { understand, type Asks } from '../src/question/understand.ts'
import type { Lang } from '../src/text/format.ts'
import { plain } from '../src/text/rich.ts'
import { company } from './data.ts'

const { items } = company
const steps = (raw: unknown, question = '') => readPlan(raw, items, question)?.plan.steps
const plan = (...s: object[]) => ({ reading: 'x', steps: s, reply: 'numbers' })

describe('a plan from the model', () => {
  test('is translated into steps the app knows', () => {
    expect(steps(plan({ do: 'count', what: 'price_changed', as: 'share', where: ['Packaging', '2018-10..2018-12'] }))).toEqual([
      { kind: 'count', measure: 'step:Change Price', stat: 'share', where: [{ by: 'area', is: ['Packaging'] }, { ordered: ['2018-10', '2018-12'] }] },
    ])
    expect(steps(plan({ do: 'count', what: 'items', where: ['without_requisition'] }))).toEqual([
      { kind: 'count', measure: 'items', stat: 'count', where: [{ step: 'Create Purchase Requisition Item', not: true }] },
    ])
  })

  test('finds vendors by number, and says so when there is no such vendor', () => {
    const [first] = steps(plan({ do: 'profile', where: ['vendor 550'] })) as Extract<Step, { kind: 'profile' }>[]
    expect(first.where).toEqual([{ by: 'vendor', is: ['vendorID_0550'] }])
    expect(steps(plan({ do: 'profile', where: ['vendorID_9999'] }))?.[0]).toMatchObject({ kind: 'missing', topic: 'nobody' })
  })

  test('never becomes an answer when it makes no sense', () => {
    for (const raw of [null, 'text', {}, { steps: [] }, plan({ do: 'hack' }), plan({ do: 'count', what: 'salary' }), plan({ do: 'explain_term', term: 'nonsense' })]) expect(readPlan(raw, items)).toBeNull()
  })

  test('keeps what was meant when it comes in unusual words', () => {
    // A limit among the conditions, a topic in the wrong drawer, a comparison that says nothing.
    expect(steps(plan({ do: 'rank', what: 'rework', by: 'vendor', where: ['at_least 80%'] }))?.[0]).toMatchObject({ kind: 'rank', by: 'vendor', over: 0.8, where: [] })
    expect(steps(plan({ do: 'rank', what: 'rework', by: 'spend_area', at_least: 20 }), 'Which areas are above 20 percent?')?.[0]).toMatchObject({ over: 0.2 })
    expect(steps(plan({ do: 'cannot', topic: 'salary' }))).toEqual([{ kind: 'about', topic: 'salary' }])
    expect(steps(plan({ do: 'compare', what: 'any_problem', where: ['2018-03'], against: ['not 2018-03'] }), 'More mistakes in March than usual?')?.[0]).toMatchObject({ kind: 'count', where: [{ ordered: ['2018-03', '2018-03'] }], versus: 'more' })
    expect(steps(plan({ do: 'compare', what: 'any_problem', where: ['price_changed'], against: ['not price_changed'] }))?.[0]).toMatchObject({ kind: 'compare', measures: ['order_paid'] })
  })

  test('is weighed against the reading of the app itself', () => {
    const settled = (question: string, raw: object) => {
      const own = understand(question, items)
      return { own: own.plan.steps, ...readPlan(raw, items, question, { ...own, shown: own.sure })! }
    }
    // It fits: the app's answer stays, with the model's words for what was asked.
    const fits = settled('How long does it take from order to payment?', { reading: 'Days from order to payment', fits: true, steps: [], reply: 'numbers' })
    expect(fits.plan).toEqual({ steps: fits.own, reading: 'Days from order to payment' })
    // The model adds a detail the app has missed.
    const more = settled('Show me an example', { ...plan({ do: 'example', where: ['rework'] }), fits: false })
    expect(more.plan.steps).toEqual([{ kind: 'example', where: [{ check: 'changed' }] }])
    // It loses a vendor that is in the question.
    const less = settled('How is vendorID_0197 doing?', { ...plan({ do: 'count', what: 'any_problem' }), fits: false })
    expect(less.plan.steps).toEqual(less.own)
    // It means something else altogether, but the app could explain every word.
    const other = settled('How long does it take from order to payment?', { ...plan({ do: 'cannot', topic: 'terms' }), fits: false })
    expect(other.plan.steps).toEqual(other.own)
  })

  test('leaves the lead to the app where the app could explain every word', () => {
    const lead = (question: string, ...theirs: object[]) => {
      const own = understand(question, items)
      expect(own.sure, question).toBe(true)
      return { own: own.plan.steps, steps: readPlan(plan(...theirs), items, question, { ...own, shown: false })!.plan.steps }
    }
    // A second step nobody asked for, and a vendor nobody has named.
    const a = lead('How many items were invoiced before the order?', { do: 'count', what: 'invoice_before_order', where: ['vendorID_0550'] }, { do: 'best_measures' })
    expect(a.steps).toEqual(a.own)
    // Names of people come first, whatever else the app has understood.
    const b = lead('Wie oft hat dieselbe Person bestellt und die Ware angenommen?', { do: 'cannot', topic: 'people' })
    expect(b.steps).toEqual([{ kind: 'missing', topic: 'people', where: [] }, ...b.own])
  })

  test('is put right where it contradicts the words of the question', () => {
    const mended = (question: string, asks: Partial<Asks>, lost: string[], ...theirs: object[]) => {
      const own = understand(question, items)
      return { own: own.plan.steps, ...settle({ ...own, sure: false, lost, asks: { text: question, names: [], groups: [], ...asks } }, readPlan(plan(...theirs), items, question)!.plan.steps) }
    }
    const packaging: Condition = { by: 'area', is: ['Packaging'] }
    const two = ['some', 'words']
    // "Fewest" is read as "most", and areas are ranked where vendors were asked for.
    expect(mended('Which vendors have the fewest reworked items?', { least: true, groups: ['vendor'] }, two, { do: 'rank', what: 'rework', by: 'spend_area' }).steps[0]).toMatchObject({ kind: 'rank', by: 'vendor', least: true })
    // A place that is in the question belongs into the plan, but one that was left out on purpose is in it already.
    expect(mended('Rework in Packaging?', { names: [packaging] }, two, { do: 'count', what: 'rework' }).steps[0]).toMatchObject({ where: [packaging] })
    expect(mended('Rework without Packaging?', { names: [packaging] }, two, { do: 'count', what: 'rework', where: ['not Packaging'] })).toMatchObject({ steps: [{ where: [{ ...packaging, not: true }] }], open: [] })
    // "More than 550 items" is a number, not vendorID_0550.
    expect(mended('Rework at vendors with more than 550 items?', { min: 550, text: 'rework at vendors with more than 550 items' }, two, { do: 'rank', what: 'rework', by: 'vendor', where: ['vendorID_0550'] }).steps[0]).toMatchObject({ where: [], min: 550 })
    // With a single word left over, such a slip shows that the app has understood more.
    const one = mended('Which vendors have the fewest reworked items?', { least: true, groups: ['vendor'] }, ['word'], { do: 'rank', what: 'rework', by: 'spend_area' })
    expect(one).toMatchObject({ steps: one.own, open: ['word'] })
  })

  test('gets the words the app recognised as a hint', () => {
    expect(heardAs(understand('Was steckt hinter den WE-Stornos, Falschbuchungen oder echte Rücklieferungen?', items).heard)).toContain('goods_receipt_cancelled')
    expect(heardAs(['items', 'problem'])).toEqual([])
  })
})

/** The facts for a question, as the model would get them. */
const factsFor = (question: string, lang: Lang) => factsOf(tell(context(items, company.sketch, company.facts, lang), question, understand(question, items).plan).parts, lang)

describe('a text from the model', () => {
  const question = 'Why is rework so high in Trading & End Products?'
  const facts = factsFor(question, 'en')
  const bad = (s: string) => faults(s, facts, question)

  test('may use numbers that were counted, also rounded or in words', () => {
    for (const s of [
      'In Trading & End Products, 32.7% of the items had to be reworked, against 15.7% elsewhere.',
      'About 33% of the items there had to be reworked.',
      'Roughly one in three items there had to be reworked.',
      'It comes down to six vendors.',
      'vendorID_0197 changed 2,347 of 2,975 items.',
    ])
      expect(bad(s), s).toEqual([])
  })

  test('loses every sentence with a number of its own', () => {
    for (const s of ['Rework costs 1.2 million euros a year.', 'That is 47.3% of the items.', 'Eleven vendors are behind it.', 'It could save €50,000.', 'user_042 changed most of them.', 'vendorID_0999 is the worst.', 'vendorID_0316 has 2,975 items.', 'Half of all items are reworked.'])
      expect(bad(s), s).not.toEqual([])
  })

  test('comes apart into a first sentence, paragraphs and numbers that can be tapped', () => {
    const o = { ended: true, reply: 'explain', lang: 'en' } as const
    const w = read('It comes down to six vendors. Rework there is at 32.7%. It costs $5 million. I would talk to them first.', facts, question, o)
    expect(plain(w.lead)).toBe('It comes down to six vendors.')
    expect(plain(w.text[0])).toBe('Rework there is at 32.7%. I would talk to them first.')
    expect(w.text[0].some((x) => typeof x !== 'string' && x.text === '32.7%' && x.query)).toBe(true)
    expect(w).toMatchObject({ cut: 1, useless: false })
  })

  test('shows no half sentence while it arrives, and nothing when it is mostly wrong', () => {
    const o = { ended: false, reply: 'explain', lang: 'en' } as const
    expect(read('It comes down to six vendors. Rework there is at 3', facts, question, o)).toMatchObject({ text: [], cut: 0 })
    expect(read('Rework is at 71%.', facts, question, { ...o, ended: true }).useless).toBe(true)
  })

  test('reads German numbers, and keeps the lines of a poem', () => {
    const wish = 'Warum ist die Nacharbeit in Trading & End Products so hoch?'
    const de = factsFor(wish, 'de')
    expect(faults('Dort sind es 32,7 % der Positionen, bei vendorID_0197 sogar 2.347 von 2.975.', de, wish)).toEqual([])
    expect(faults('Dort sind es 37,2 % der Positionen.', de, wish)).not.toEqual([])
    const w = read('Subject: Nacharbeit\n\nErste Zeile,\nzweite Zeile.', de, wish, { ended: true, reply: 'text', lang: 'de' })
    expect(w.text.map(plain)).toEqual(['Betreff: Nacharbeit', 'Erste Zeile,\nzweite Zeile.'])
  })
})

test('without a model behind the server, no answer about the app claims one', () => {
  const said = () =>
    (['en', 'de'] as const).map((lang) => {
      const c = context(items, company.sketch, company.facts, lang)
      return Object.values(ABOUT).map((fact) => {
        const { headline, body = [] } = fact(c)
        return JSON.stringify([headline, body])
      }).join('\n')
    })
  for (const text of said()) expect(text).not.toMatch(/Gemma|Cloudflare|language model|Sprachmodell/)
  vi.stubGlobal('document', { querySelector: () => ({ getAttribute: () => 'on' }) })
  for (const text of said()) expect(text).toMatch(/Gemma 4.*Cloudflare/)
  vi.unstubAllGlobals()
})
