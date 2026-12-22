// The optional small server: it serves the built app and, when a key is set, answers /api/ask.
//
// Visitors never see the key. They also cannot use it for anything else: model, rules, tools and
// answer length are fixed here, a question has a size limit, and there are limits per visitor
// and per day. Without a key it is a plain file server and the app hides the Claude switch.
//
//   ANTHROPIC_API_KEY  key of a workspace with its own spending limit
//   P2P_CLAUDE_MODEL   model id from the Anthropic model list
//   P2P_DAILY_LIMIT    requests per day for all visitors together (default 300, 0 turns it off)

import Anthropic from '@anthropic-ai/sdk'
import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRequest } from '../src/ask/request.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}
const MAX_BODY = 400_000
const MAX_MESSAGES = 60
const MAX_QUESTION = 600
const PER_MINUTE = 20 // one question takes a few requests

const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; connect-src 'self' https://api.anthropic.com; frame-ancestors 'self'; base-uri 'self'; form-action 'none'",
}

/** Only the shape this app itself sends: text questions, model turns, tool results. */
export function checkMessages(body: unknown): BetaMessageParam[] {
  const messages = (body as { messages?: unknown } | null)?.messages
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES) throw new Error('messages')
  messages.forEach((m: BetaMessageParam, i) => {
    if (m?.role !== (i % 2 ? 'assistant' : 'user')) throw new Error('role order')
    if (m.role === 'user' && typeof m.content === 'string') {
      if (!m.content.trim() || m.content.length > MAX_QUESTION) throw new Error('question length')
    } else if (!Array.isArray(m.content) || !m.content.length) throw new Error('content')
    else if (m.role === 'user' && !m.content.every((b) => b?.type === 'tool_result' && typeof b.content === 'string')) throw new Error('content type')
  })
  if (messages[messages.length - 1].role !== 'user') throw new Error('last turn')
  return messages as BetaMessageParam[]
}

/** Fixed windows are enough here; the workspace spending limit is the hard stop. */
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

interface Options {
  root: string
  client?: Pick<Anthropic, 'beta'>
  model?: string
  dailyLimit?: number
}

export function createApp({ root, client, model, dailyLimit = 300 }: Options): Server {
  const claude = model ? client : undefined
  const allow = limiter(PER_MINUTE, dailyLimit)
  const index = readFileSync(join(root, 'index.html'), 'utf8').replace(
    '<head>',
    claude ? '<head><meta name="p2p-claude" content="server">' : '<head>',
  )
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { ...HEADERS, 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }

  async function ask(req: IncomingMessage, res: ServerResponse) {
    if (!claude) return json(res, 404, { error: 'off' })
    if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] ?? '')) return json(res, 405, { error: 'post json' })
    // Cloud Run appends the address it saw; anything before it can be made up by the sender.
    const visitor = req.headers['x-forwarded-for']?.toString().split(',').pop()?.trim() || req.socket.remoteAddress || ''
    if (!allow.visitor(visitor)) return json(res, 429, { error: 'limit' })
    let messages: BetaMessageParam[]
    try {
      messages = checkMessages(JSON.parse(await readBody(req)))
    } catch {
      return json(res, 400, { error: 'request' })
    }
    if (!allow.budget()) return json(res, 429, { error: 'limit' })
    const gone = new AbortController()
    res.on('close', () => gone.abort())
    try {
      const { content, stop_reason } = await claude.beta.messages.create(buildRequest(model!, messages), { signal: gone.signal })
      return json(res, 200, { content, stop_reason })
    } catch (e) {
      if (gone.signal.aborted) return
      const status = e instanceof Anthropic.APIError ? e.status : undefined
      // The reason stays in the log; the visitor only learns that it did not work.
      console.error('ask failed', status ?? (e as Error).name)
      return json(res, status === 429 ? 429 : 502, { error: 'upstream' })
    }
  }

  return createServer((req, res) => {
    const path = decodeURIComponentSafe((req.url ?? '/').split('?')[0])
    if (path === '/api/ask') return void ask(req, res)
    if (path === '/healthz') return json(res, 200, { ok: true })
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' })
    const file = path === null ? '' : normalize(join(root, path))
    if (path !== '/' && path !== '/index.html' && file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile()) {
      const hashed = file.includes(`${sep}assets${sep}`)
      res.writeHead(200, {
        ...HEADERS,
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'content-length': statSync(file).size,
        'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      })
      if (req.method === 'HEAD') return void res.end()
      return void createReadStream(file).pipe(res)
    }
    const home = path === '/' || path === '/index.html'
    res.writeHead(home ? 200 : 404, { ...HEADERS, 'content-type': TYPES['.html'], 'cache-control': 'no-cache' })
    res.end(req.method === 'HEAD' ? undefined : index)
  })
}

function decodeURIComponentSafe(s: string): string | null {
  try {
    return decodeURIComponent(s)
  } catch {
    return null
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ANTHROPIC_API_KEY, P2P_CLAUDE_MODEL, P2P_DAILY_LIMIT, PORT = '8080' } = process.env
  const root = normalize(join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist'))
  const dailyLimit = P2P_DAILY_LIMIT ? Number(P2P_DAILY_LIMIT) : undefined
  if (Number.isNaN(dailyLimit)) throw new Error('P2P_DAILY_LIMIT must be a number')
  const on = Boolean(ANTHROPIC_API_KEY && P2P_CLAUDE_MODEL) && dailyLimit !== 0
  if (ANTHROPIC_API_KEY && !P2P_CLAUDE_MODEL) console.warn('P2P_CLAUDE_MODEL is not set, so the Claude mode stays off')
  createApp({
    root,
    client: on ? new Anthropic() : undefined,
    model: P2P_CLAUDE_MODEL,
    dailyLimit,
  }).listen(Number(PORT), () => console.log(`P2P Process Intelligence on port ${PORT}, Claude mode ${on ? 'on' : 'off'}`))
}
