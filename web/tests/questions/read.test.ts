// How the app reads each of the tested questions is on file in golden.txt, so a new rule cannot
// quietly break an old one.

import { expect, test } from 'vitest'
import { context } from '../../src/answer/answer.ts'
import { company } from '../data.ts'
import { readAll } from './list.ts'

test('every question is still read the way it was', async () => {
  const c = context(company.items, company.sketch, company.facts, 'en')
  const out = [...readAll(company.items, c)].map(({ question, follows, u }) => [`${follows ? '> ' : ''}${question}${u.sure ? '' : '   (not sure)'}`, ...u.plan.steps.map((s) => `    ${JSON.stringify(s)}`)].join('\n'))
  await expect(out.join('\n') + '\n').toMatchFileSnapshot('./golden.txt')
}, 60_000)
