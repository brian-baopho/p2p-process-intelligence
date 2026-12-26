// The app tells its story on its own: it shows a scene, types the next question into the
// question field as a visitor would, and sends it. The first touch, key or scroll stops it for good.

import { useEffect, useState } from 'react'
import { plain, type Rich } from '../text/rich.ts'
import { useApp, useStore, type Told } from './store.ts'

const TYPING = 36
const PAUSE = 520

/** Long enough to read the text once without hurry. */
export function readingTime(told: Told): number {
  const text = told.parts.flatMap((a) => [a.headline, ...a.body] as Rich[]).map(plain).join(' ')
  const switches = told.parts.reduce((n, a) => n + (a.fixes?.length ?? 0), 0)
  return Math.min(13_000, Math.max(6_500, 2_200 + 235 * text.split(/\s+/).length + 1_900 * switches))
}

/** What is being typed right now, and how long the current scene lasts. */
export function useStory(told: Told | null): { typed: string; ms: number } {
  const store = useStore()
  const { playing, show, have, lang } = useApp()
  const [typed, setTyped] = useState('')
  const id = show.kind === 'scene' ? show.id : null
  const order = store.scenes()
  const next = id ? order[order.indexOf(id) + 1] : undefined
  const question = next && store.told({ kind: 'scene', id: next })?.question
  const hold = told ? readingTime(told) : 0

  useEffect(() => {
    if (!playing || !told || !id) return
    let timer = 0
    if (!next) {
      timer = window.setTimeout(() => store.set({ playing: false }), hold)
      return () => clearTimeout(timer)
    }
    // The next scene is still loading; `have` starts this again when it is there.
    if (!question) return
    const type = (k: number) => {
      setTyped(question.slice(0, k))
      timer = window.setTimeout(() => (k < question.length ? type(k + 1) : (setTyped(''), store.go(next, 'replace'))), k < question.length ? TYPING : PAUSE)
    }
    timer = window.setTimeout(() => type(1), hold)
    return () => {
      clearTimeout(timer)
      setTyped('')
    }
  }, [playing, id, question, hold, lang, have]) // eslint-disable-line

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

  return { typed: playing ? typed : '', ms: hold + (question ? question.length * TYPING + PAUSE : 0) }
}
