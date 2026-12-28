import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { createAsk } from './server/ask.ts'

/** `npm run dev` answers questions like the real server, if it has a key. */
function model(): Plugin {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env
  return {
    name: 'p2p-model',
    apply: 'serve',
    configureServer(server) {
      if (account && token) server.middlewares.use('/api/ask', createAsk({ account, token }))
    },
    transformIndexHtml: () => (account && token ? [{ tag: 'meta', attrs: { name: 'p2p-ai', content: 'on' }, injectTo: 'head' }] : []),
  }
}

export default defineConfig({
  // Relative paths, so the build runs from any folder: Cloud Run, GitHub Pages, a USB stick.
  base: './',
  plugins: [react(), model()],
  build: {
    target: 'es2022',
    // The second part, everything that can wait until the first picture stands, is the largest.
    chunkSizeWarningLimit: 700,
  },
  worker: { format: 'es' },
  // A slow computer that runs several parts at once should not fail a test that only takes its time.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 20_000 },
})
