// The last step of the build. It writes the first screen into the page, once in English
// (index.html) and once in German (de.html), so that it can be read before any code has arrived.
// Then it packs every file once and for all, so the server only has to hand them out.
//
//   node scripts/pages.ts        after `vite build`

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'
import { createServer } from 'vite'
import { AUTHOR } from '../src/author.ts'

/** Where the app lives. Link previews need a full address; GitHub Pages gives its own. */
const SITE = process.env.P2P_SITE ?? 'https://p2p-intelligence.cloud.run/'

const web = fileURLToPath(new URL('..', import.meta.url))
const dist = join(web, 'dist')

const HEAD = {
  en: {
    title: `P2P Process Intelligence, by ${AUTHOR.name}`,
    image: 'A quarter of a million dots run in a straight line from order to payment. One in five gets out of line, in colour.',
  },
  de: {
    title: `P2P Process Intelligence, von ${AUTHOR.name}`,
    image: 'Eine Viertelmillion Punkte läuft in gerader Linie von der Bestellung zur Zahlung. Jeder fünfte tanzt aus der Reihe, in Farbe.',
  },
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

async function writePages() {
  const vite = await createServer({ root: web, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } })
  try {
    const { body, words } = (await vite.ssrLoadModule('/src/page.tsx')) as typeof import('../src/page.tsx')
    const empty = readFileSync(join(dist, 'index.html'), 'utf8')
    const assets = readdirSync(join(dist, 'assets'))
    const named = (start: string) => `./assets/${assets.find((f) => f.startsWith(start))}`
    for (const lang of ['en', 'de'] as const) {
      const { title, image } = HEAD[lang]
      const { plan, reality, key } = words(lang)
      const description = `${plan} ${reality} ${key}`
      const url = lang === 'en' ? SITE : `${SITE}?lang=de`
      const head = [
        `<meta name="description" content="${escape(description)}" />`,
        `<meta name="author" content="${AUTHOR.name}" />`,
        `<link rel="canonical" href="${url}" />`,
        `<link rel="alternate" hreflang="en" href="${SITE}?lang=en" />`,
        `<link rel="alternate" hreflang="de" href="${SITE}?lang=de" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:site_name" content="P2P Process Intelligence" />`,
        `<meta property="og:locale" content="${lang === 'de' ? 'de_DE' : 'en_GB'}" />`,
        `<meta property="og:url" content="${url}" />`,
        `<meta property="og:title" content="${escape(title)}" />`,
        `<meta property="og:description" content="${escape(description)}" />`,
        `<meta property="og:image" content="${SITE}preview-${lang}.png" />`,
        `<meta property="og:image:width" content="1200" />`,
        `<meta property="og:image:height" content="630" />`,
        `<meta property="og:image:alt" content="${escape(image)}" />`,
        `<meta name="twitter:card" content="summary_large_image" />`,
        `<link rel="preload" href="${named('schibsted-grotesk')}" as="font" type="font/woff2" crossorigin />`,
        `<link rel="preload" href="${named('core')}" as="fetch" crossorigin />`,
      ]
      const page = empty
        .replace('<html lang="en">', `<html lang="${lang}">`)
        .replace(/<title>.*<\/title>/, () => `<title>${escape(title)}</title>\n    ${head.join('\n    ')}`)
        .replace('<div id="root"></div>', () => `<div id="root">${body(lang)}</div>`)
      writeFileSync(join(dist, lang === 'en' ? 'index.html' : 'de.html'), page)
    }
  } finally {
    await vite.close()
  }
}

const TEXT = new Set(['.html', '.js', '.css', '.svg', '.csv', '.json', '.txt'])
const [br, gz] = [promisify(brotliCompress), promisify(gzip)]

/** Fonts, pictures and workbooks are packed already. Old browsers without Brotli get gzip for the texts. */
async function pack() {
  const files = (readdirSync(dist, { recursive: true }) as string[]).filter((f) => statSync(join(dist, f)).isFile())
  await Promise.all(
    files.map(async (f) => {
      const text = TEXT.has(extname(f))
      if (!text && extname(f) !== '.bin') return
      const raw = readFileSync(join(dist, f))
      writeFileSync(join(dist, `${f}.br`), await br(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }))
      writeFileSync(join(dist, `${f}.gz`), await gz(raw, { level: text ? 9 : 6 }))
    }),
  )
}

await writePages()
await pack()
const size = (f: string) => Math.round(statSync(join(dist, f)).size / 1000)
console.log(`First screen in the page: ${size('index.html.br')} kB (index.html), ${size('de.html.br')} kB (de.html)`)
