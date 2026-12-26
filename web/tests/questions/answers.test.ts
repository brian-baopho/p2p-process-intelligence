// Every tested question gets an answer in both languages, in whole sentences, and every question
// the app suggests by itself is one that it understands.

import { describe, expect, test } from 'vitest'
import { context, tell } from '../../src/answer/answer.ts'
import { ASK, askAbout, askAverage, askFix, askHalf, askMail, askMost, askSlow, askWhy } from '../../src/answer/questions.ts'
import type { Answer } from '../../src/answer/types.ts'
import type { Filter } from '../../src/engine/select.ts'
import { languageOf } from '../../src/question/language.ts'
import { normal } from '../../src/question/normal.ts'
import { understand } from '../../src/question/understand.ts'
import type { Lang } from '../../src/text/format.ts'
import { plain } from '../../src/text/rich.ts'
import { company } from '../data.ts'
import { readAll } from './list.ts'

const { items, sketch, facts } = company
const LANGS: Lang[] = ['en', 'de']
const ctx = { en: context(items, sketch, facts, 'en'), de: context(items, sketch, facts, 'de') }

const textOf = (a: Answer) =>
  [a.headline, ...a.body, a.guess ?? [], a.note ?? [], ...(a.letter ?? []), ...(a.table?.rows.flat() ?? [])]
    .map(plain)
    .filter(Boolean)

test('the app understands every question it suggests, in the language it is written in', () => {
  const places: Filter[] = [
    [],
    [{ by: 'vendor', is: ['vendorID_0197'] }],
    [{ by: 'area', is: ['Trading & End Products'] }],
    [{ by: 'type', is: ['Subcontracting'] }],
    [{ by: 'document', is: ['Framework order'] }],
    [{ ordered: ['2018-03', '2018-03'] }],
  ]
  const measures = ['problem', 'changed', 'early', 'duties', 'prepaid', 'step:Change Price', 'rule:1'] as const
  for (const lang of LANGS) {
    const asked = new Set<string>([
      ...Object.values(ASK).map((x) => x[lang === 'de' ? 1 : 0]),
      ...places.flatMap((where) => [askSlow(where, lang), ...measures.flatMap((m) => [askWhy(m, where, lang), askFix(m, where, lang)])]),
      ...measures.flatMap((m) => [askAverage(m, lang), ...(['vendor', 'area'] as const).flatMap((by) => [askMost(m, by, lang), askHalf(m, by, lang)])]),
      askMost('items', 'vendor', lang),
      askAbout('vendorID_0197', 'vendor', lang),
      askAbout('Packaging', 'area', lang),
      askMail('vendorID_0197', lang),
    ])
    const misread = [...asked].filter((q) => {
      const u = understand(q, items)
      return !u.sure || JSON.stringify(u.plan).includes('"unknown"') || (languageOf(normal(q)) ?? lang) !== lang
    })
    expect(misread).toEqual([])
  }
})

describe('answers have no gaps and no wrong endings', () => {
  // A preposition followed by "14 Tage" must be "14 Tagen" in German.
  const dative = /\b(?:nach|bei|mit|von|seit|statt|gegenüber|aus|zu|außer) [\d.,]+ Tage\b/
  const broken = /undefined|NaN|Infinity|\[object|\s[.,;:]|\(\)|\s{2,}|\*|—/
  test.concurrent.each(LANGS)('%s', (lang) => {
    // Many questions ask for the same thing in other words, and their answers are the same.
    const seen = new Set<string>()
    for (const { question, u } of readAll(items, ctx[lang])) {
      const key = JSON.stringify(u.plan)
      if (seen.has(key)) continue
      seen.add(key)
      const { parts } = tell(ctx[lang], question, u.plan)
      for (const text of parts.flatMap(textOf)) {
        expect(text, `${lang}: ${question}`).not.toMatch(broken)
        if (lang === 'de') expect(text, question).not.toMatch(dative)
      }
      // A question the app suggests must lead somewhere, so each one is a full sentence.
      for (const q of parts.flatMap((x) => x.next)) expect(q, question).toMatch(/^[A-ZÄÖÜ„"].{8,}/)
    }
  }, 120_000)
})
