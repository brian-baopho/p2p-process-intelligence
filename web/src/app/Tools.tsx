// What a visitor can set on a view: a few words to choose from, or a slider. Both answer at once.

import { useEffect, useState } from 'react'
import type { Tool } from '../answer/types.ts'
import type { ViewState } from '../story/pages.ts'
import { inkVar } from './Stage.tsx'
import { useStore } from './store.ts'

function Range({ t }: { t: Extract<Tool, { kind: 'range' }> }) {
  const store = useStore()
  const [now, setNow] = useState(t.now)
  useEffect(() => setNow(t.now), [t.now])
  return (
    <label className="range">
      <span>{t.says}</span>
      <input
        type="range"
        aria-label={t.name}
        aria-valuetext={t.says}
        min={t.min}
        max={t.max}
        value={now}
        style={{ '--done': `${(100 * (now - t.min)) / Math.max(1, t.max - t.min)}%` } as object}
        onChange={(e) => {
          setNow(+e.target.value)
          store.turn({ [t.id]: +e.target.value } as Partial<ViewState>)
        }}
      />
    </label>
  )
}

export function Tools({ tools }: { tools: Tool[] }) {
  const store = useStore()
  return (
    <div className="tools">
      {tools.map((t) =>
        t.kind === 'range' ? (
          <Range key={t.id} t={t} />
        ) : (
          <div key={t.id} className="choice" role="group" aria-label={t.name}>
            {t.options.map((o) => (
              <button key={o.value} type="button" aria-pressed={o.value === t.now} onClick={() => store.turn({ [t.id]: o.value } as Partial<ViewState>)}>
                {o.ink !== undefined && <i className="ink" style={{ background: inkVar(o.ink) }} />}
                {o.text}
              </button>
            ))}
          </div>
        ),
      )}
    </div>
  )
}
