// Films the app for the README and for posts. The page runs on a clock that only moves when a
// frame has been taken, so every frame shows the whole crowd, however slow the machine is.
//
//   npm run build && node scripts/clip.ts ../docs/img/film-light.avif
//   node scripts/clip.ts ../docs/img/film-dark.avif --theme dark
//   node scripts/clip.ts clip.mp4 --lang de --window 1600x900 --width 1920 --pace 1.3
//
// Needs ffmpeg. The end of a file name decides its format; several files can come from the same pictures.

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
    window: { type: 'string', default: '1200x750' },
    width: { type: 'string', default: '1600' },
    fps: { type: 'string', default: '30' },
    /** How much longer every picture stays; the movements keep their speed. */
    pace: { type: 'string', default: '1' },
  },
})
const outs = positionals.length ? positionals : ['clip.avif']
const [width, height] = o.window.split('x').map(Number)
const [fps, pace, wide] = [Number(o.fps), Number(o.pace), Number(o.width)]
const QUESTION = o.lang === 'de' ? 'Welche Lieferanten machen die meisten Probleme?' : 'Which vendors cause the most trouble?'
const web = fileURLToPath(new URL('..', import.meta.url))
const frames = mkdtempSync(join(tmpdir(), 'clip-'))

/** How long a scene stays in the film, in milliseconds. In the app there is time to read it twice. */
const STAY: Record<string, number> = { line: 5000, where: 4300, why: 4300, fix: 7900 }

/** Shortens the waits of the story, so that nothing has to be cut out and every movement is seen whole. */
const hurry = ([stay, pace]: [Record<string, number>, number]) => {
  const later = window.setTimeout.bind(window)
  const w = window as unknown as { faster?: number }
  window.setTimeout = ((run: () => void, ms = 0, ...rest: unknown[]) => {
    const scene = document.querySelector('.app')?.getAttribute('data-scene') ?? ''
    // The page turns after nine seconds or more; the switches of the plan follow each other every 2.4 seconds.
    if (ms >= 9000 && stay[scene]) {
      w.faster = ms / (stay[scene] * pace)
      return later(run, stay[scene] * pace, ...rest)
    }
    return later(run, scene === 'fix' && ms >= 2200 ? 1500 + (ms - 2200) * 0.7 : ms, ...rest)
  }) as typeof window.setTimeout
}

/** Style sheet animations have a clock of their own; here they follow the one of the film. */
const follow = (page: Page, now: number) =>
  page.evaluate((now) => {
    const w = window as unknown as { born?: Map<Animation, number>; faster?: number }
    w.born ??= new Map()
    for (const a of document.getAnimations()) {
      if (!w.born.has(a)) {
        w.born.set(a, now)
        a.pause()
      }
      const end = Number(a.effect?.getComputedTiming().endTime ?? 0)
      const bar = (a as CSSAnimation).animationName === 'fill'
      const at = (now - w.born.get(a)!) * (bar ? (w.faster ?? 1) : 1)
      if (at >= end) a.finish()
      else a.currentTime = at
    }
  }, now)

/** AVIF is a video that a page shows like a picture: sharp and small. Other browsers get a still picture, see pictures.ts. */
const FORMATS: Record<string, string[]> = {
  avif: ['-vf', `scale=${wide}:-2:flags=lanczos:out_color_matrix=bt709`, '-c:v', 'libsvtav1', '-crf', '54', '-preset', '7', '-g', '300', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-loop', '0'],
  mp4: ['-vf', `scale=${wide}:-2:flags=lanczos`, '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
}

const server = createApp({ root: `${web}dist` }).listen(0)
const site = `http://localhost:${(server.address() as AddressInfo).port}/`
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Math.max(1, wide / width), colorScheme: o.theme as 'light' | 'dark' })
  const page = await context.newPage()
  await page.clock.install({ time: 0 })
  await page.clock.pauseAt(1000)
  await page.addInitScript(hurry, [STAY, pace] as [Record<string, number>, number])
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
  /** Films until the story has turned to this scene. */
  const until = async (scene: string) => {
    while ((await page.locator('.app').getAttribute('data-scene')) !== scene) await shoot(1 / fps)
  }

  // The app tells its story by itself, and the three switches of the plan turn on one after the other.
  await until('fix')
  await shoot(7.4 * pace)
  // Then somebody asks a question.
  let due = 0
  for (const letter of QUESTION) {
    await page.locator('#ask').pressSequentially(letter)
    for (due += fps / 24; due >= 1; due--) await shoot(1 / fps)
  }
  await page.keyboard.press('Enter')
  await shoot(3.6 * pace)
  // Then the views behind the story: the process map and the dashboard.
  for (const [view, seconds] of [['map', 3.4], ['board', 3.4]] as const) {
    await page.evaluate((id) => (location.hash = id), view)
    await shoot(seconds * pace)
  }
  await page.evaluate(() => (location.hash = 'author'))
  await shoot(3.6 * pace)

  for (const out of outs) {
    mkdirSync(resolve(out, '..'), { recursive: true })
    const input = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(frames, '%05d.png')]
    execFileSync('ffmpeg', [...input, ...FORMATS[out.split('.').pop()!], out], { stdio: 'inherit' })
  }
  console.log(`${outs.join(', ')}: ${n} pictures, ${(n / fps).toFixed(1)} seconds`)
} finally {
  await browser.close()
  server.close()
  if (process.env.KEEP) console.log(frames)
  else rmSync(frames, { recursive: true })
}
