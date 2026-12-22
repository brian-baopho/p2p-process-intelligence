import { useEffect, useRef } from 'react'
import type { Page } from '../ask/answer.ts'
import { type Issue, NO_FILTERS } from '../core/types.ts'
import { useApp } from '../state.tsx'

const STEPS: { page: Page; show: string; issue?: Issue }[] = [
  { page: 'briefing', show: '.hero' },
  { page: 'briefing', show: '#findings' },
  { page: 'process', show: '#map' },
  { page: 'vendors', show: '#watchlist' },
  { page: 'plan', show: '#levers' },
]

/** A short guided walk: one bar at the bottom, the real pages above it. */
export function Story() {
  const { story, setStory, go, t, f, d } = useApp()
  const u = t.ui.story
  const bar = useRef<HTMLElement>(null)
  const step = story === null ? null : STEPS[story]

  useEffect(() => {
    if (!step) return
    go({ page: step.page, filters: NO_FILTERS, vendor: null })
    let el: Element | null = null
    const timer = setTimeout(() => {
      el = document.querySelector(step.show)
      el?.classList.add('spot')
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
      if (step.show === '.hero') scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
      else el?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
      bar.current?.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true })
    }, 60)
    return () => {
      clearTimeout(timer)
      el?.classList.remove('spot')
    }
    // Only a new step moves the page; everything else may change while reading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story])

  if (story === null) return null
  const m = d.metrics
  const words = u.steps(m, f)[story]
  return (
    <aside className="story" ref={bar} aria-label={u.label}>
      <div className="wrap">
        <div aria-live="polite">
          <h2>{words[0]}</h2>
          <p>{words[1]}</p>
        </div>
        <div className="row">
          <span className="story-count">{u.count(story + 1, STEPS.length)}</span>
          {story > 0 && (
            <button type="button" className="button" onClick={() => setStory(story - 1)}>
              {u.back}
            </button>
          )}
          <button type="button" className="button primary" onClick={() => setStory(story < STEPS.length - 1 ? story + 1 : null)}>
            {story < STEPS.length - 1 ? u.next : u.done}
          </button>
          {story < STEPS.length - 1 && (
            <button type="button" className="quiet" onClick={() => setStory(null)}>
              {u.leave}
            </button>
          )}
        </div>
      </div>
    </aside>
  )
}
