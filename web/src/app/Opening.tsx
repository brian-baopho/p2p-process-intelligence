// The two sentences of the first screen. The build puts them into the page as well, so they can be
// read before any code has arrived.

import { opening } from '../story/opening.ts'
import type { Lang } from '../text/format.ts'
import { ui } from '../text/ui.ts'
import { useStore } from './store.ts'

/** The first sentence stays grey like the dots in line; the second one steps out with the crowd. */
export function Opening({ lang, n, problems, file, checked, gaps, out }: {
  lang: Lang
  n: number
  problems: number
  file?: string
  /** False for a file in which nothing can be checked. */
  checked: boolean
  gaps: string
  out: boolean
}) {
  const store = useStore()
  const o = opening(lang, n, problems, file, checked)
  const [before, verb, after] = o.reality.split(/\b(steps|step|tanzt|tanzen)\b/)
  return (
    <div className="head" data-out={out || undefined}>
      <h1 className="opening">
        <span>{o.plan}</span>{' '}
        <span className="reality">
          {before}
          {verb && <span className="hop">{verb}</span>}
          {after}
        </span>
      </h1>
      <p className="key">
        {o.key}
        {file && (
          <>
            {gaps && ` ${gaps}`}{' '}
            <button type="button" className="plain" onClick={() => store.open({ kind: 'file' })}>
              {ui('howRead', lang)}
            </button>
          </>
        )}
      </p>
    </div>
  )
}
