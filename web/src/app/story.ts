// The app tells its story on its own, scene by scene, slowly enough to be read. The first touch,
// key or scroll stops it for good; from then on the visitor turns the pages.

import { useEffect } from 'react'
import { plain, type Rich } from '../text/rich.ts'
import { isScene } from '../story/pages.ts'
import { useApp, useStore, type Told } from './store.ts'

/** Long enough to look at the picture and to read the text once without hurry. */
export function readingTime(told: Told): number {
  const text = told.parts.flatMap((a) => [a.headline, ...a.body] as Rich[]).map(plain).join(' ')
  const switches = told.parts.reduce((n, a) => n + (a.fixes?.length ?? 0), 0)
  return Math.min(30_000, Math.max(9_000, 4_000 + 300 * text.split(/\s+/).length + 4_000 * switches))
}

/** Turns the page when the time of the current scene is over. Returns that time in milliseconds. */
export function useStory(told: Told | null): number {
  const store = useStore()
  const { playing, show, have } = useApp()
  const id = show.kind === 'scene' && isScene(show.id) ? show.id : null
  const order = store.scenes()
  const next = id ? order[order.indexOf(id) + 1] : undefined
  /** The next scene may still be loading; `have` starts this again when it is there. */
  const ready = !!next && !!store.told({ kind: 'scene', id: next })
  const ms = told ? readingTime(told) : 0

  useEffect(() => {
    if (!playing || !id || !ms || (next && !ready)) return
    const timer = window.setTimeout(() => (next ? store.go(next, 'replace') : store.set({ playing: false })), ms)
    return () => clearTimeout(timer)
  }, [playing, id, ms, next, ready, have]) // eslint-disable-line

  // A visitor who does anything takes over.
  useEffect(() => {
    if (!playing) return
    const stop = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[data-player]')) return
      if (e instanceof KeyboardEvent && (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Shift')) return
      store.set({ playing: false })
    }
    const kinds = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const
    for (const k of kinds) addEventListener(k, stop, { passive: true })
    return () => {
      for (const k of kinds) removeEventListener(k, stop)
    }
  }, [playing, store])

  return ms
}
