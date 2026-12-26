// Films the app for the README and for posts. The page runs on a clock that only moves when a
// frame has been taken, so every frame shows the whole crowd, however slow the machine is.
//
//   npm run build && node scripts/clip.ts ../docs/img/app.webp
//   node scripts/clip.ts clip.mp4 --lang de --window 1600x900 --width 1920 --fps 30 --pace 1.3
//
// Needs ffmpeg. The end of the file name decides the format.

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium, type Page } from '@playwright/test'
import { createApp } from '../server/index.ts'

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    lang: { type: 'string', default: 'en' },
    theme: { type: 'string', default: 'light' },
    window: { type: 'string', default: '1360x850' },
    width: { type: 'string', default: '1088' },
    fps: { type: 'string', default: '12' },
    /** How much longer every picture stays; the movements keep their speed. */
    pace: { type: 'string', default: '1' },
    quality: { type: 'string', default: '60' },
  },
})
const [out = 'clip.webp'] = positionals
const [width, height] = o.window.split('x').map(Number)
const [fps, pace, wide] = [Number(o.fps), Number(o.pace), Number(o.width)]
const QUESTION = o.lang === 'de' ? 'Welche Lieferanten machen die meisten Probleme?' : 'Which vendors cause the most trouble?'
const web = fileURLToPath(new URL('..', import.meta.url))
const frames = mkdtempSync(join(tmpdir(), 'clip-'))

/** Style sheet animations have a clock of their own; here they follow the one of the film. */
const follow = (page: Page, now: number) =>
  page.evaluate((now) => {
    const w = window as unknown as { born?: Map<Animation, number> }
    w.born ??= new Map()
    for (const a of document.getAnimations()) {
      if (!w.born.has(a)) {
        w.born.set(a, now)
        a.pause()
      }
      const end = Number(a.effect?.getComputedTiming().endTime ?? 0)
      const at = now - w.born.get(a)!
      if (at >= end) a.finish()
      else a.currentTime = at
    }
  }, now)

const server = createApp({ root: `${web}dist` }).listen(0)
const site = `http://localhost:${(server.address() as AddressInfo).port}/`
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Math.max(1, wide / width), colorScheme: o.theme as 'light' | 'dark' })
  const page = await context.newPage()
  await page.clock.install({ time: 0 })
  await page.clock.pauseAt(1000)
  await page.goto(`${site}?lang=${o.lang}&render=gpu`)
  await page.waitForLoadState('networkidle')

  let now = 0
  let n = 0
  /** Lets time pass in small steps, because the app draws fewer dots when frames take too long. */
  const run = async (ms: number) => {
    const steps = Math.ceil(ms / 34)
    for (let k = 0; k < steps; k++) await page.clock.fastForward(ms / steps)
    now += ms
    await follow(page, now)
  }
  const shoot = async (seconds: number) => {
    for (let k = 0; k < seconds * fps; k++) {
      await run(1000 / fps)
      await page.screenshot({ path: join(frames, `${String(n++).padStart(5, '0')}.png`) })
    }
  }
  /** What a viewer would only wait for is not filmed. */
  const until = async (scene: string) => {
    while ((await page.locator('.app').getAttribute('data-scene')) !== scene) await run(200)
  }

  // The app tells its story by itself; every scene is cut as soon as it has been seen.
  await shoot(4 * pace)
  await until('where')
  await shoot(2.6 * pace)
  await until('why')
  await shoot(2.6 * pace)
  await until('fix')
  // Its three switches turn on by themselves, one after the other.
  await shoot(1.2)
  await run(900)
  await shoot(1.5)
  await run(900)
  await shoot(1.5)
  await run(900)
  await shoot(1.7 * pace)
  // Then somebody asks a question.
  let due = 0
  for (const letter of QUESTION) {
    await page.locator('#ask').pressSequentially(letter)
    for (due += fps / 24; due >= 1; due--) await shoot(1 / fps)
  }
  await page.keyboard.press('Enter')
  await shoot(3 * pace)
  await page.locator('.story a[href="#author"]').click()
  await shoot(3 * pace)

  mkdirSync(resolve(out, '..'), { recursive: true })
  const input = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(frames, '%05d.png'), '-vf', `scale=${wide}:-2:flags=lanczos`]
  const format = out.endsWith('.webp')
    ? ['-c:v', 'libwebp_anim', '-quality', o.quality, '-compression_level', '6', '-loop', '0']
    : ['-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
  execFileSync('ffmpeg', [...input, ...format, out], { stdio: 'inherit' })
  console.log(`${out}: ${n} frames, ${(n / fps).toFixed(1)} seconds`)
} finally {
  await browser.close()
  server.close()
  if (process.env.KEEP) console.log(frames)
  else rmSync(frames, { recursive: true })
}
