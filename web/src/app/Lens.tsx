// Which part of the company the page is about. Every tap counts everything again at once, so the
// panel lies beside the picture and never in front of all of it.

import { useEffect, useMemo, useRef, useState } from 'react'
import { facet, facetChecks, flowName, problemName, toggled, toggledName, type Facet } from '../answer/lens.ts'
import { valueName } from '../answer/words.ts'
import { BIT, CHECKS, type DimensionId } from '../data/items.ts'
import type { Filter } from '../engine/select.ts'
import { named } from '../text/names.ts'
import { ui } from '../text/ui.ts'
import { inkVar } from './Stage.tsx'
import { useApp, useStore } from './store.ts'

const isIn = (lens: Filter, by: DimensionId, name: string) => lens.some((c) => 'by' in c && c.by === by && c.is.includes(name))

function Names({ by, list, title, most = 7 }: { by: DimensionId; list: Facet[]; title: string; most?: number }) {
  const store = useStore()
  const { lang, lens } = useApp()
  const f = store.whole()!.f
  const [all, setAll] = useState(false)
  const rows = list.filter((x) => x.n || isIn(lens, by, x.name)).sort((a, b) => b.n - a.n)
  if (rows.length < 2) return null
  const top = Math.max(1, ...rows.map((x) => x.n))
  const shown = all ? rows : rows.filter((x, k) => k < most || isIn(lens, by, x.name))
  return (
    <fieldset>
      <legend>{title}</legend>
      <ul>
        {shown.map((x) => (
          <li key={x.name}>
            <button type="button" aria-pressed={isIn(lens, by, x.name)} onClick={() => store.look(toggledName(lens, by, x.name))}>
              <i style={{ width: `${(100 * x.n) / top}%` }} />
              <span>{by === 'flow' ? flowName(x.name, lang) : named(valueName(by, x.name, lang), lang)}</span>
              <small>{f.int(x.n)}</small>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > shown.length && (
        <button type="button" className="plain" onClick={() => setAll(true)}>
          {ui('lensMore', lang).replace('#', f.int(rows.length - shown.length))}
        </button>
      )}
    </fieldset>
  )
}

/** Bars one can tap: the first tap takes a month, the next one everything up to there. */
function Months({ list }: { list: Facet[] }) {
  const store = useStore()
  const { lang, lens } = useApp()
  const f = store.whole()!.f
  const now = lens.find((c) => 'ordered' in c) as { ordered: [string, string] } | undefined
  const top = Math.max(1, ...list.map((x) => x.n))
  if (list.length < 2) return null
  const tap = (m: string) => {
    const rest = lens.filter((c) => !('ordered' in c))
    if (!now) return store.look([...rest, { ordered: [m, m] }])
    const [a, b] = now.ordered
    if (a === b && m === a) return store.look(rest)
    store.look([...rest, { ordered: a === b ? (m < a ? [m, a] : [a, m]) : [m, m] }])
  }
  return (
    <fieldset>
      <legend>{ui('lensMonths', lang)}</legend>
      <div className="monthbars">
        {list.map((x) => (
          <button key={x.name} type="button" aria-label={`${f.month(x.name)}: ${f.int(x.n)}`} title={`${f.month(x.name)}: ${f.int(x.n)}`} aria-pressed={!!now && x.name >= now.ordered[0] && x.name <= now.ordered[1]} onClick={() => tap(x.name)}>
            <i style={{ height: `${Math.max(2, (100 * x.n) / top)}%` }} />
            <small>{f.monthShort(x.name)}</small>
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function Vendors({ list }: { list: Facet[] }) {
  const store = useStore()
  const { lang, lens } = useApp()
  const f = store.whole()!.f
  const [text, setText] = useState('')
  const want = text.trim().toLowerCase().replace(/^(vendor|lieferant)(id)?[_ ]*/, '')
  const found = want ? list.filter((x) => x.n && x.name.toLowerCase().replace('vendorid_', '').includes(want)).sort((a, b) => b.n - a.n).slice(0, 5) : []
  const on = list.filter((x) => isIn(lens, 'vendor', x.name))
  if (list.length < 2) return null
  return (
    <fieldset>
      <legend>{ui('lensVendor', lang)}</legend>
      <input type="search" value={text} placeholder={ui('lensFind', lang)} aria-label={ui('lensFind', lang)} onChange={(e) => setText(e.target.value)} />
      <ul>
        {[...on, ...found.filter((x) => !on.includes(x))].map((x) => (
          <li key={x.name}>
            <button type="button" aria-pressed={on.includes(x)} onClick={() => (store.look(toggledName(lens, 'vendor', x.name)), setText(''))}>
              <span>{named(x.name, lang)}</span>
              <small>{f.int(x.n)}</small>
            </button>
          </li>
        ))}
        {want && !found.length && <li className="none">{ui('lensNobody', lang)}</li>}
      </ul>
    </fieldset>
  )
}

export function LensPanel({ close }: { close(): void }) {
  const store = useStore()
  const { lang, lens, have } = useApp()
  const c = store.whole()!
  const { items } = c
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => void store.need(['times', 'paths']), [store])
  const dims = useMemo(() => ({ area: facet(items, 'area', lens), flow: facet(items, 'flow', lens), vendor: facet(items, 'vendor', lens), months: items.times ? facet(items, 'month', lens) : [], checks: facetChecks(items, lens) }), [items, lens, have])
  useEffect(() => {
    box.current?.focus()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    const away = (e: PointerEvent) => {
      // A tap on the picture or a page changes that, not the panel.
      if (e.target instanceof Element && !e.target.closest('.lens, .lenspanel, dialog')) close()
    }
    addEventListener('keydown', key)
    addEventListener('pointerdown', away)
    return () => {
      removeEventListener('keydown', key)
      removeEventListener('pointerdown', away)
    }
  }, []) // eslint-disable-line
  const checks = [...CHECKS.filter((k) => items.checks.includes(k)), 'none' as const].filter((k) => dims.checks[k])
  return (
    <div className="lenspanel" ref={box} tabIndex={-1} role="dialog" aria-label={ui('lensTitle', lang)}>
      <header>
        <b>{ui('lensTitle', lang)}</b>
        <span>
          {lens.length > 0 && (
            <button type="button" className="plain" onClick={() => store.look([])}>
              {ui('lensAll', lang)}
            </button>
          )}
          <button type="button" className="plain" onClick={close}>
            {ui('close', lang)}
          </button>
        </span>
      </header>
      <Names by="area" list={dims.area} title={ui('lensArea', lang)} />
      <Months list={dims.months} />
      <Vendors list={dims.vendor} />
      <Names by="flow" list={dims.flow} title={ui('lensFlow', lang)} />
      {checks.length > 1 && (
        <fieldset>
          <legend>{ui('lensProblem', lang)}</legend>
          <div className="checks">
            {checks.map((k) => {
              const it = k === 'none' ? { check: 'any' as const, not: true } : { check: k }
              return (
                <button key={k} type="button" aria-pressed={lens.some((x) => JSON.stringify(x) === JSON.stringify(it))} onClick={() => store.look(toggled(lens, it))}>
                  <i className="ink" style={{ background: inkVar(k === 'none' ? 0 : BIT[k]) }} />
                  {problemName(k, lang)} <small>{c.f.int(dims.checks[k])}</small>
                </button>
              )
            })}
          </div>
        </fieldset>
      )}
    </div>
  )
}
