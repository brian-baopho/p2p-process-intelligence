// The app's side of the conversation with the language model. It sends the question, and for
// texts the facts it has counted, to its own server, which knows the key.

import type { Lang } from '../text/format.ts'
import type { Earlier, Style, What } from './prompt.ts'

export interface ToRead {
  question: string
  lang: Lang
  /** The question before this one. */
  before?: Earlier
  /** What the app recognised in the words. */
  heard: What[]
  /** The app's own answer, to be checked. */
  own?: string
}

/** limit: too many questions or the free allowance is used up; away: no answer. */
export type Trouble = 'limit' | 'away'

export class Unanswered extends Error {
  readonly why: Trouble
  constructor(why: Trouble) {
    super(why)
    this.why = why
  }
}

async function send(body: object, signal: AbortSignal): Promise<Response> {
  let res: Response
  try {
    res = await fetch('./api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
  } catch (e) {
    if (signal.aborted) throw e
    throw new Unanswered('away')
  }
  if (!res.ok) throw new Unanswered(res.status === 429 ? 'limit' : 'away')
  return res
}

/** Whether this copy of the app has a server with a model behind it. The server says so in the page. */
export const modelThere = () => typeof document !== 'undefined' && document.querySelector('meta[name="p2p-ai"]')?.getAttribute('content') === 'on'

/** How the model reads a question. The result is unchecked; see plan.ts. */
export async function askPlan(what: ToRead, signal: AbortSignal): Promise<unknown> {
  const res = await send({ task: 'plan', ...what }, signal)
  try {
    return ((await res.json()) as { plan: unknown }).plan
  } catch (e) {
    if (signal.aborted) throw e
    throw new Unanswered('away')
  }
}

/** A text from the model. `onText` gets all of it so far, again and again; it is unchecked, see write.ts. */
export async function askText(question: string, lang: Lang, facts: string[], style: Style, signal: AbortSignal, onText: (text: string) => void): Promise<string> {
  const res = await send({ task: 'write', question, lang, facts, style }, signal)
  let text = ''
  try {
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      text += value
      onText(text)
    }
  } catch (e) {
    if (signal.aborted) throw e
    throw new Unanswered('away')
  }
  if (!text.trim()) throw new Unanswered('away')
  return text
}
