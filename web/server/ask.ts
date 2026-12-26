// The one thing the server does besides handing out files: it passes a question on to the
// language model. The key stays here. What the model is told, how long it may answer and how
// often it may be asked are fixed here too, so nobody can use the key for anything else.
// Questions are passed on and forgotten: they are written to no log and no file.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { MODEL } from '../src/ai/model.ts'
import { MAX_FACTS, MAX_OWN, planMessages, schemaFor, STYLES, WHAT, writeMessages, type Earlier, type Style, type What } from '../src/ai/prompt.ts'
import type { Lang } from '../src/text/format.ts'

export const MAX_QUESTION = 600
const MAX_BODY = 20_000
/** One question takes one or two requests. */
const PER_MINUTE = 12
const PER_DAY = 900
const PATIENCE = { plan: 15_000, write: 30_000 }
/** After this long a second request starts; whichever answers first wins. */
const OVERTAKE = 4_500

export type Task =
  | { task: 'plan'; question: string; lang: Lang; before?: Earlier; heard: What[]; own?: string }
  | { task: 'write'; question: string; lang: Lang; facts: string[]; style: Style }

/** Only what the app itself sends gets through. */
export function checkTask(body: unknown): Task {
  const b = (body ?? {}) as Record<string, unknown>
  const text = (x: unknown, max: number): string => {
    if (typeof x !== 'string' || !x.trim() || x.length > max) throw new Error('text')
    return x.trim()
  }
  const question = text(b.question, MAX_QUESTION)
  const lang: Lang = b.lang === 'de' ? 'de' : 'en'
  if (b.task === 'plan') {
    const last = b.before as Partial<Earlier> | undefined
    const heard = Array.isArray(b.heard) ? WHAT.filter((w) => (b.heard as unknown[]).includes(w)) : []
    return { task: 'plan', question, lang, heard, ...(last ? { before: { question: text(last.question, MAX_QUESTION), reading: text(last.reading, 400) } } : {}), ...(b.own === undefined ? {} : { own: text(b.own, MAX_OWN) }) }
  }
  if (b.task !== 'write' || !Array.isArray(b.facts) || !b.facts.length || b.facts.length > 60) throw new Error('task')
  const facts = b.facts.map((x) => text(x, 2000))
  if (facts.join('').length > MAX_FACTS + 500) throw new Error('facts')
  return { task: 'write', question, lang, facts, style: STYLES.includes(b.style as Style) ? (b.style as Style) : 'explain' }
}

/** Fixed windows are enough here: the free allowance of the model's host is the hard stop. */
export function limiter(perMinute: number, perDay: number, now = () => Date.now()) {
  const minute = new Map<string, number>()
  let minuteOf = 0
  let day = 0
  let dayOf = 0
  return {
    /** Counts every request of a visitor, good or bad. */
    visitor(who: string): boolean {
      if (Math.floor(now() / 60_000) !== minuteOf) {
        minuteOf = Math.floor(now() / 60_000)
        minute.clear()
      }
      const used = (minute.get(who) ?? 0) + 1
      minute.set(who, used)
      return used <= perMinute
    },
    /** Counts only what really goes out, so that nonsense cannot use up the day. */
    budget(): boolean {
      if (Math.floor(now() / 86_400_000) !== dayOf) {
        dayOf = Math.floor(now() / 86_400_000)
        day = 0
      }
      return ++day <= perDay
    },
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new Error('too large'))
        req.destroy()
      } else parts.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')))
    req.on('error', reject)
  })
}

/** The words of a streamed reply, as they arrive ("data: {...}" lines). */
async function* words(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let rest = ''
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    rest += decoder.decode(chunk, { stream: true })
    const lines = rest.split('\n')
    rest = lines.pop()!
    for (const line of lines) {
      if (!line.startsWith('data: ') || line.includes('[DONE]')) continue
      const word = (JSON.parse(line.slice(6)) as { choices?: { delta?: { content?: string } }[] }).choices?.[0]?.delta?.content
      if (word) yield word
    }
  }
}

/** Most replies take two seconds, but now and then one waits for half a minute. */
async function firstOf(start: (signal: AbortSignal) => Promise<Response>, signal: AbortSignal, after: number): Promise<Response> {
  const [one, two] = [new AbortController(), new AbortController()]
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      start(AbortSignal.any([signal, one.signal])).then((r) => (two.abort(), r)),
      new Promise<Response>((resolve, reject) => {
        timer = setTimeout(() => start(AbortSignal.any([signal, two.signal])).then((r) => (one.abort(), resolve(r)), reject), after)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export interface AskOptions {
  account: string
  token: string
  perDay?: number
  /** For tests. */
  overtake?: number
  fetch?: typeof fetch
}

export type AskHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

export function createAsk({ account, token, perDay = PER_DAY, overtake = OVERTAKE, fetch: send = fetch }: AskOptions): AskHandler {
  const allow = limiter(PER_MINUTE, perDay)
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL.id}`

  const call = (t: Task, signal: AbortSignal) =>
    send(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({
        chat_template_kwargs: { enable_thinking: false },
        ...(t.task === 'plan'
          ? { messages: planMessages(t.question, t.lang, t.before, t.heard, t.own), max_tokens: 450, temperature: 0, response_format: { type: 'json_schema', json_schema: { name: 'plan', schema: schemaFor(!!t.own) } } }
          : { messages: writeMessages(t.question, t.lang, t.facts, t.style), max_tokens: 600, temperature: 0.3, stream: true }),
      }),
    })

  return async (req, res) => {
    const answer = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] ?? '')) return answer(405, { error: 'post json' })
    // Cloud Run appends the address it saw; anything before it can be made up by the sender.
    const visitor = req.headers['x-forwarded-for']?.toString().split(',').pop()?.trim() || req.socket.remoteAddress || ''
    if (!allow.visitor(visitor)) return answer(429, { error: 'limit' })
    let task: Task
    try {
      task = checkTask(JSON.parse(await readBody(req)))
    } catch {
      return answer(400, { error: 'request' })
    }
    if (!allow.budget()) return answer(429, { error: 'limit' })

    const gone = new AbortController()
    res.on('close', () => gone.abort())
    try {
      const signal = AbortSignal.any([gone.signal, AbortSignal.timeout(PATIENCE[task.task])])
      const once = () => firstOf((s) => call(task, s), signal, overtake)
      let reply = await once()
      // The model's host is busy for a moment now and then.
      if (reply.status >= 500) reply = await once()
      if (!reply.ok) {
        const text = await reply.text()
        // 4006: the free allowance of the day is used up. Neither text contains the question.
        console.error('ask failed', reply.status, text.match(/"code":\s*(\d+)/)?.[1] ?? '')
        return answer(reply.status === 429 || text.includes('4006') ? 429 : 502, { error: reply.status === 429 || text.includes('4006') ? 'limit' : 'upstream' })
      }
      if (task.task === 'plan') {
        const body = (await reply.json()) as { result?: { choices?: { message?: { content?: string } }[] } }
        return answer(200, { plan: JSON.parse(body.result?.choices?.[0]?.message?.content ?? 'null') as unknown })
      }
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
      for await (const word of words(reply.body!)) res.write(word)
      res.end()
    } catch (e) {
      if (gone.signal.aborted) return
      console.error('ask failed', (e as Error).name)
      if (res.headersSent) res.destroy()
      else answer(502, { error: 'upstream' })
    }
  }
}
