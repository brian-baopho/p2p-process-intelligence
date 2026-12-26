// Which questions the app answers without help, and what it says about the others.

import { describe, expect, test } from 'vitest'
import { readingOf } from '../../src/answer/reading.ts'
import { isKnown } from '../../src/question/known.ts'
import { understand } from '../../src/question/understand.ts'
import { company } from '../data.ts'
import { readAll } from './list.ts'
import { context } from '../../src/answer/answer.ts'
import { OPEN } from '../../src/answer/questions.ts'

const { items, sketch, facts } = company
const known = (question: string) => {
  const u = understand(question, items)
  return u.sure && isKnown(question, u.plan, items)
}

describe('a question is familiar', () => {
  test('when it says what a tested one says, about any vendor, area or month', () => {
    for (const q of ['Which vendors cause the most trouble?', 'Why is rework so high in Packaging?', 'How is vendorID_0104 doing?', 'Wie lange dauert es von der Bestellung bis zur Zahlung?', 'Was sollten wir zuerst angehen?']) expect(known(q), q).toBe(true)
  })

  test('when it names a single item or a vendor that does not exist', () => {
    for (const q of ['What on earth happened to item 4507007917_00060 back then?', 'Please tell me all about good old vendorID_9999']) expect(known(q), q).toBe(true)
  })

  test('not when it only shares some words with one', () => {
    for (const q of ['Which corner of this whole zoo should keep me awake at night?', 'Is the trouble with vendors a matter of taste?', 'What would my grandmother say about rework in Packaging?', 'Would a new coffee machine help the vendors to deliver sooner?']) expect(known(q), q).toBe(false)
  })

  test('not when it is one the app suggests for the language model', () => {
    for (const q of OPEN.flat()) expect(known(q), q).toBe(false)
  })

  test('when it is one of the tested ones', () => {
    const c = context(items, sketch, facts, 'en')
    const lost = [...readAll(items, c)].filter(({ question, follows, u }) => u.sure && !isKnown(question, u.plan, items, follows)).map((x) => x.question)
    expect(lost).toEqual([])
  }, 60_000)
})

test('the app can say how it read a question', () => {
  const says = (question: string, lang: 'en' | 'de') => readingOf(understand(question, items).plan, lang)
  expect(says('Which vendors cause the most rework in Packaging?', 'en')).toBe('vendors compared: rework in Packaging')
  expect(says('Welche Lieferanten verursachen die meiste Nacharbeit in Packaging?', 'de')).toBe('Lieferanten im Vergleich: Nacharbeit in Packaging')
  expect(says('How long does it take from order to payment?', 'en')).toBe('time from order to payment')
  // An answer in words says for itself what was understood.
  expect(says('What salary does the author want?', 'en')).toBe('')
})
