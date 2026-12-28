// The server of the app. It needs nothing but Node: it hands out the built files, compressed
// once at build time, and passes questions on to the language model when it knows a key.
//
//   CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN   turn the language model on
//   P2P_DAILY_LIMIT                               questions per day for all visitors together
//   PORT                                          8080 if not set

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { extname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAsk, type AskHandler } from './ask.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.csv': 'text/csv; charset=utf-8',
  '.zip': 'application/zip',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
}
/** The page may only talk to this server, so a visitor's file cannot go anywhere else. */
const policy = (scripts: string) =>
  `default-src 'self'; script-src 'self'${scripts}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'none'; object-src 'none'`

interface Entry {
  body: Buffer
  br?: Buffer
  gzip?: Buffer
  tag: string
}

/** Files are read once and stay in memory; all of them together are a few megabytes. */
function library(root: string) {
  const files = new Set((readdirSync(root, { recursive: true }) as string[]).filter((f) => statSync(join(root, f)).isFile()).map((f) => f.split(sep).join('/')))
  const read = new Map<string, Entry>()
  return (name: string): Entry | null => {
    if (!files.has(name) || /\.(?:br|gz)$/.test(name)) return null
    let entry = read.get(name)
    if (!entry) {
      const get = (f: string) => (files.has(f) ? readFileSync(join(root, f)) : undefined)
      const body = get(name)!
      entry = { body, br: get(`${name}.br`), gzip: get(`${name}.gz`), tag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"` }
      read.set(name, entry)
    }
    return entry
  }
}

interface Options {
  root: string
  ask?: AskHandler
}

export function createApp({ root, ask }: Options): Server {
  const file = library(root)
  const page = (name: string) => {
    const entry = file(name)
    if (!entry) return null
    const html = entry.body.toString('utf8')
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => ` 'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)
    // The page itself says whether there is a language model, so a plain web space needs no switch.
    const body = Buffer.from(ask ? html.replace('<head>', '<head><meta name="p2p-ai" content="on">') : html)
    const plain: Entry = ask ? { body, tag: entry.tag.replace(/"$/, 'a"') } : entry
    return { entry: plain, policy: policy(scripts.join('')) }
  }
  const pages = { en: page('index.html')!, de: page('de.html') ?? page('index.html')! }

  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://app')
    const say = (status: number, text: string, more: Record<string, string> = {}) => {
      res.writeHead(status, { ...HEADERS, 'content-type': 'text/plain; charset=utf-8', ...more })
      res.end(text)
    }
    if (url.pathname === '/api/ask') return ask ? void ask(req, res) : say(404, 'off')
    if (url.pathname === '/health') return say(200, 'ok')
    if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, 'method')

    const give = (entry: Entry, headers: Record<string, string>) => {
      const all = { ...HEADERS, ...headers, etag: entry.tag, vary: `Accept-Encoding${headers.vary ? `, ${headers.vary}` : ''}` }
      if (req.headers['if-none-match'] === entry.tag) {
        res.writeHead(304, all)
        return void res.end()
      }
      const takes = String(req.headers['accept-encoding'] ?? '')
      const packed = /\bbr\b/.test(takes) && entry.br ? (['br', entry.br] as const) : /\bgzip\b/.test(takes) && entry.gzip ? (['gzip', entry.gzip] as const) : null
      const body = packed ? packed[1] : entry.body
      res.writeHead(200, { ...all, ...(packed ? { 'content-encoding': packed[0] } : {}), 'content-length': body.length })
      res.end(req.method === 'HEAD' ? undefined : body)
    }

    if (url.pathname === '/' || url.pathname === '/index.html') {
      // Without ?lang= the browser's language decides, as it does in the app itself.
      const wish = url.searchParams.get('lang') ?? String(req.headers['accept-language'] ?? '')
      const { entry, policy: csp } = pages[/^de/i.test(wish) ? 'de' : 'en']
      return give(entry, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache', 'content-security-policy': csp, vary: 'Accept-Language' })
    }
    let name = ''
    try {
      name = decodeURIComponent(url.pathname).slice(1)
    } catch {
      return say(400, 'path')
    }
    const entry = extname(name) !== '.html' ? file(name) : null
    // Names in assets/ carry a fingerprint of the content, so they never go stale.
    if (entry) return give(entry, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'cache-control': name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600' })
    if (extname(name)) return say(404, 'not found')
    say(302, '', { location: `/${url.search}` })
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, P2P_DAILY_LIMIT, PORT = '8080' } = process.env
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist')
  if (!existsSync(join(root, 'index.html'))) throw new Error(`Build the app first (npm run build): nothing in ${relative(process.cwd(), root)}`)
  const perDay = P2P_DAILY_LIMIT ? Number(P2P_DAILY_LIMIT) : undefined
  if (Number.isNaN(perDay)) throw new Error('P2P_DAILY_LIMIT must be a number')
  const ask = CLOUDFLARE_ACCOUNT_ID && CLOUDFLARE_API_TOKEN && perDay !== 0 ? createAsk({ account: CLOUDFLARE_ACCOUNT_ID, token: CLOUDFLARE_API_TOKEN, perDay }) : undefined
  createApp({ root, ask }).listen(Number(PORT), () => console.log(`P2P Process Intelligence on port ${PORT}, language model ${ask ? 'on' : 'off'}`))
}
