// The real server, with a function in the place of the language model. What it answers depends on
// a word in the question, so the tests need no key and use up nothing.

import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createAsk } from '../server/ask.ts'
import { createApp } from '../server/index.ts'

interface Sent {
  stream?: boolean
  messages: { content: string }[]
}
const plan = (steps: object[], reading: string, reply = 'numbers', fits = false) => Response.json({ result: { choices: [{ message: { content: JSON.stringify({ reading, fits, steps, reply }) } }] } })
/** Three sentences about the facts of the first line; the number in the second one is made up. */
const TEXT = 'Most items stay in line. A full 93.7% of them are perfect. That is a good start, but one area needs a closer look.'

const model: typeof fetch = async (_, init) => {
  const { stream, messages } = JSON.parse(String(init?.body)) as Sent
  const question = messages.at(-1)!.content.match(/(?:Question|Order): "([^"]*)"/)?.[1] ?? ''
  const has = (word: string) => question.toLowerCase().includes(word)
  if (has('empty purse')) return Response.json({ errors: [{ code: 4006 }] }, { status: 429 })
  if (has('silence')) return new Response('busy', { status: 503 })
  if (has('patience')) await sleep(9000, undefined, { signal: init?.signal ?? undefined })
  if (stream) {
    const lines = TEXT.split(/(?<= )/).map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`)
    return new Response(`${lines.join('')}data: [DONE]\n\n`)
  }
  if (has('in the end')) return plan([], 'Reworked items in Packaging and Sales', 'numbers', true)
  if (has('gibberish')) return plan([{ do: 'dance' }], '?')
  if (has('gut feeling')) return plan([{ do: 'count', what: 'any_problem' }, { do: 'why', what: 'any_problem' }], 'Items with a problem, and where they are', 'explain')
  return plan([{ do: 'rank', what: 'any_problem', by: 'area', as: 'share' }], 'Share of items with a problem in each spend area')
}

createApp({ root: fileURLToPath(new URL('../dist', import.meta.url)), ask: createAsk({ account: 'test', token: 'test', fetch: model }) }).listen(Number(process.env.PORT))
