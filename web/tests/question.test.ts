// Questions in plain words. questions.txt holds a few hundred of them, short and long, clean and
// misspelled, English and German; a line starting with ">" follows up on the one before. How the
// app reads each of them is on file in golden/questions.txt, so a new rule cannot quietly break
// an old one.

import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { context, tell } from '../src/answer/answer.ts'
import { ASK, askAbout, askAverage, askFix, askHalf, askMail, askMost, askSlow, askWhy } from '../src/answer/questions.ts'
import type { Answer } from '../src/answer/types.ts'
import type { Filter } from '../src/engine/select.ts'
import { languageOf } from '../src/question/language.ts'
import { normal } from '../src/question/normal.ts'
import { understand, type Before } from '../src/question/understand.ts'
import type { Lang } from '../src/text/format.ts'
import { plain } from '../src/text/rich.ts'
import { company } from './data.ts'

const { items, sketch, facts } = company
const LANGS: Lang[] = ['en', 'de']
const ctx = { en: context(items, sketch, facts, 'en'), de: context(items, sketch, facts, 'de') }
const lines = readFileSync(new URL('./questions.txt', import.meta.url), 'utf8').split('\n').filter(Boolean)

const textOf = (a: Answer) =>
  [a.headline, ...a.body, a.guess ?? [], a.note ?? [], ...(a.letter ?? []), ...(a.table?.rows.flat() ?? [])]
    .map(plain)
    .filter(Boolean)

test('every question is still read the way it was', async () => {
  let before: Before | undefined
  const out = lines.map((line, k) => {
    const question = line.replace('>', '')
    const u = understand(question, items, line.startsWith('>') ? before : undefined)
    // Only a question that is followed up needs its answer here.
    before = { plan: u.plan, winner: lines[k + 1]?.startsWith('>') ? tell(ctx.en, question, u.plan).winner : undefined }
    return [`${line}${u.sure ? '' : '   (not sure)'}`, ...u.plan.steps.map((s) => `    ${JSON.stringify(s)}`)].join('\n')
  })
  await expect(out.join('\n') + '\n').toMatchFileSnapshot('./golden/questions.txt')
}, 60_000)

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

test('answers have no gaps and no wrong endings', () => {
  // A preposition followed by "14 Tage" must be "14 Tagen" in German.
  const dative = /\b(?:nach|bei|mit|von|seit|statt|gegenüber|aus|zu|außer) [\d.,]+ Tage\b/
  const broken = /undefined|NaN|Infinity|\[object|\s[.,;:]|\(\)|\s{2,}|\*|—/
  let before: Before | undefined
  for (const line of lines) {
    const question = line.replace('>', '')
    const { plan } = understand(question, items, line.startsWith('>') ? before : undefined)
    for (const lang of LANGS) {
      const told = tell(ctx[lang], question, plan)
      before = { plan, winner: told.winner }
      for (const part of told.parts)
        for (const text of textOf(part)) {
          expect(text, `${lang}: ${question}`).not.toMatch(broken)
          if (lang === 'de') expect(text, question).not.toMatch(dative)
        }
      // A question the app suggests must lead somewhere, so each one is a full sentence.
      for (const q of told.parts.flatMap((x) => x.next)) expect(q, question).toMatch(/^[A-ZÄÖÜ„"].{8,}/)
    }
  }
}, 120_000)
