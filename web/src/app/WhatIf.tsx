// Switches for measures. Every change recounts all items: a dot only returns to the line when
// none of its problems is left, so two measures together can do more than their sum.

import { useEffect, useMemo, useRef, useState } from 'react'
import { fixName } from '../answer/causes.ts'
import { linePicture } from '../answer/kit.ts'
import type { Ctx, PictureSpec } from '../answer/types.ts'
import { measureWords, say, valueName } from '../answer/words.ts'
import type { Check } from '../data/items.ts'
import { groups, share, shareBy } from '../engine/measure.ts'
import type { Filter } from '../engine/select.ts'
import { whatIf, type Fix } from '../engine/whatif.ts'
import { ui } from '../text/ui.ts'

/** Runs from the old number to the new one, so that a visitor sees which way it went. */
function Count({ value, show, still }: { value: number; show: (n: number) => string; still: boolean }) {
  const [now, setNow] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    if (still) {
      setNow(value)
      from.current = value
      return
    }
    const start = from.current
    let raf = 0
    let t0 = 0
    const tick = (t: number) => {
      t0 ||= t
      const k = Math.min(1, (t - t0) / 1100)
      const v = start + (value - start) * (1 - (1 - k) ** 3)
      from.current = v
      setNow(v)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, still])
  return <>{show(now)}</>
}

const PARTS = [1, 0.5, 0.25] as const

export function WhatIf({ c, fixes, tour, still, onPicture }: {
  c: Ctx
  fixes: Fix[]
  /** Part of the story: the switches turn on one after the other. */
  tour: boolean
  still: boolean
  onPicture(p: PictureSpec): void
}) {
  const { items, lang, f } = c
  const de = lang === 'de'
  const [own, setOwn] = useState<Fix[]>([])
  const all = useMemo(() => [...fixes, ...own], [fixes, own])
  const [off, setOff] = useState<ReadonlySet<number>>(() => new Set(tour ? fixes.map((_, k) => k) : []))
  const touched = useRef(false)

  useEffect(() => {
    if (!tour) return
    const timers = fixes.map((_, k) => window.setTimeout(() => !touched.current && setOff((o) => new Set([...o].filter((x) => x !== k))), 1900 + 1700 * k))
    return () => timers.forEach(clearTimeout)
  }, [tour, fixes])
  // Whoever stops the story sees the whole plan.
  useEffect(() => {
    if (!tour && !touched.current) setOff(new Set())
  }, [tour])

  const outcome = useMemo(() => whatIf(items, all.filter((_, k) => !off.has(k))), [items, all, off])
  const alone = useMemo(() => all.map((x) => whatIf(items, [x]).back), [items, all])
  useEffect(() => onPicture(linePicture(c, { bits: outcome.items.bits })), [c, outcome, onPicture])

  const toggle = (k: number) => {
    touched.current = true
    setOff((o) => (o.has(k) ? new Set([...o].filter((x) => x !== k)) : new Set([...o, k])))
  }

  // A measure of the visitor's own, read like a sentence.
  const [check, setCheck] = useState<Check>(items.checks[0])
  const [place, setPlace] = useState('')
  const [part, setPart] = useState<number>(1)
  const places = useMemo(() => {
    const top = (by: 'area' | 'vendor', most: number) =>
      items.dims[by].names.length > 1
        ? shareBy(items, 'problem', groups(items, by))
            .filter((x) => x.hit && x.name)
            .sort((a, b) => b.hit - a.hit)
            .slice(0, most)
        : []
    return { area: top('area', 21), vendor: top('vendor', 40) }
  }, [items])
  const add = () => {
    const [by, ...name] = place.split(':')
    const where: Filter = place ? [{ by: by as 'area' | 'vendor', is: [name.join(':')] }] : []
    touched.current = true
    setOwn((o) => [...o, { check, where, part: part === 1 ? undefined : part }])
  }

  const total = share(items, 'problem').hit
  const together = outcome.back - all.reduce((s, _, k) => s + (off.has(k) ? 0 : alone[k]), 0)
  return (
    <div className="whatif">
      <p className="left" aria-live="polite">
        <b>
          <Count value={outcome.after} show={f.int} still={still} />
        </b>{' '}
        {de ? `von ${f.int(total)} Positionen ${ui('out', lang)}` : `of ${f.int(total)} items ${ui('out', lang)}`}
      </p>
      <ul aria-label={ui('whatIf', lang)}>
        {all.map((x, k) => {
          const { title, small } = fixName(c, x)
          return (
            <li key={k}>
              <button type="button" role="switch" aria-checked={!off.has(k)} onClick={() => toggle(k)}>
                <i aria-hidden="true" />
                <span>
                  {title}
                  <small>{small}</small>
                </span>
                <b>{f.int(alone[k])}</b>
              </button>
            </li>
          )
        })}
      </ul>
      {together > 0 && (
        <p className="more">
          {de
            ? `Zusammen ${f.int(together)} mehr als einzeln: Manche Positionen haben zwei Probleme und sind erst frei, wenn beide weg sind.`
            : `Together ${f.int(together)} more than one by one: some items have two problems and are only free when both are gone.`}
        </p>
      )}
      <details className="own">
        <summary>{ui('addFix', lang)}</summary>
        <p>
          <select value={check} onChange={(e) => setCheck(e.target.value as Check)} aria-label={de ? 'Problem' : 'Problem'}>
            {items.checks.map((k) => (
              <option key={k} value={k}>
                {say(measureWords(k).title, lang)}
              </option>
            ))}
          </select>{' '}
          <select value={place} onChange={(e) => setPlace(e.target.value)} aria-label={de ? 'Bereich' : 'Where'}>
            <option value="">{de ? 'im ganzen Unternehmen' : 'in the whole company'}</option>
            {(['area', 'vendor'] as const).map(
              (by) =>
                places[by].length > 0 && (
                  <optgroup key={by} label={by === 'area' ? (de ? 'Warengruppen' : 'Spend areas') : de ? 'Lieferanten' : 'Vendors'}>
                    {places[by].map((x) => (
                      <option key={x.key} value={`${by}:${x.name}`}>
                        {valueName(by, x.name, lang)}
                      </option>
                    ))}
                  </optgroup>
                ),
            )}
          </select>{' '}
          <select value={part} onChange={(e) => setPart(+e.target.value)} aria-label={de ? 'Wie viel' : 'How much'}>
            {PARTS.map((p) => (
              <option key={p} value={p}>
                {p === 1 ? (de ? 'kommt nicht mehr vor' : 'no longer happens') : de ? `um ${f.pct(p, 0)} senken` : `down by ${f.pct(p, 0)}`}
              </option>
            ))}
          </select>{' '}
          <button type="button" className="solid" onClick={add}>
            {de ? 'Nachzählen' : 'Count it'}
          </button>
        </p>
      </details>
    </div>
  )
}
