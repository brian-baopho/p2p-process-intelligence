// The two sentences of the first screen. The build puts them into the page as well, so they can be
// read before any code has arrived.

import type { Filter } from '../engine/select.ts'
import { opening } from '../story/opening.ts'
import type { Lang } from '../text/format.ts'
import { ui } from '../text/ui.ts'
import { Source } from './Rich.tsx'
import { useStore } from './store.ts'

/** The first sentence stays grey like the dots in line; the second one steps out with the crowd. */
export function Opening({ lang, n, problems, file, checked, gaps, lens, out }: {
  lang: Lang
  n: number
  problems: number
  file?: string
  /** False for a file in which nothing can be checked. */
  checked: boolean
  gaps: string
  lens: Filter
  out: boolean
}) {
  const store = useStore()
  const o = opening(lang, n, problems, file, checked, lens)
  const [before, phrase, after] = o.reality.split(/(out of line\.?|aus der Reihe\.?)/)
  return (
    <div className="head" data-out={out || undefined}>
      <h1 className="opening">
        <span>{o.plan}</span>{' '}
        <span className="reality">
          {before}
          {phrase && <span className="hop">{phrase}</span>}
          {after}
        </span>
      </h1>
      <p className="key">
        {o.key}
        {!file && <span className="mouse"> {ui('clickDot', lang)}</span>} <Source />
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
