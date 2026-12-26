// Switches for changes. Every one recounts all items: a dot only returns to the line when none of
// its problems is left, so two changes together can do more than their sum. The headline is the
// result, and it follows the switches.

import { useEffect, useMemo, useRef, useState } from 'react'
import { fixName, planLine } from '../answer/causes.ts'
import { linePicture } from '../answer/kit.ts'
import type { Ctx, PictureSpec } from '../answer/types.ts'
import { measureWords, say, valueName } from '../answer/words.ts'
import type { Check } from '../data/items.ts'
import { groups, share, shareBy } from '../engine/measure.ts'
import type { Filter } from '../engine/select.ts'
import { whatIf, type Fix } from '../engine/whatif.ts'
import type { Rich } from '../text/rich.ts'
import { named } from '../text/names.ts'
import { ui } from '../text/ui.ts'
import { RichText } from './Rich.tsx'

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

export function WhatIf({ c, fixes, title: Heading, headline, tour, still, onPicture }: {
  c: Ctx
  fixes: Fix[]
  title: 'h1' | 'h2'
  /** The answer to a question; it stands there until the visitor moves a switch. */
  headline?: Rich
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
  const [moved, setMoved] = useState(false)
  const touched = useRef(false)
  const touch = () => {
    touched.current = true
    setMoved(true)
  }

  useEffect(() => {
    if (!tour) return
    const timers = fixes.map((_, k) => window.setTimeout(() => !touched.current && setOff((o) => new Set([...o].filter((x) => x !== k))), 2200 + 2400 * k))
    return () => timers.forEach(clearTimeout)
  }, [tour, fixes])
  // Whoever stops the story sees the whole plan.
  useEffect(() => {
    if (!tour && !touched.current) setOff((o) => (o.size ? new Set() : o))
  }, [tour])

  const on = useMemo(() => all.filter((_, k) => !off.has(k)), [all, off])
  const outcome = useMemo(() => whatIf(items, on), [items, on])
  const alone = useMemo(() => all.map((x) => whatIf(items, [x]).back), [items, all])
  // The answer itself shows what happens with all of them switched on; from then on the switches decide.
  const sent = useRef(false)
  useEffect(() => {
    if (!sent.current && on.length === fixes.length && !own.length) return
    sent.current = true
    onPicture(linePicture(c, { bits: outcome.items.bits }))
  }, [c, outcome, onPicture]) // eslint-disable-line

  const toggle = (k: number) => {
    touch()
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
    const mine: Fix = { check, where, part: part === 1 ? undefined : part }
    touch()
    // The same change twice would only stand there twice.
    const same = all.findIndex((x) => JSON.stringify([x.check, x.where, x.part ?? 1]) === JSON.stringify([check, where, part]))
    if (same < 0) setOwn((o) => [...o, mine])
    else setOff((o) => new Set([...o].filter((x) => x !== same)))
  }

  const total = share(items, 'problem').hit
  const together = outcome.back - all.reduce((s, _, k) => s + (off.has(k) ? 0 : alone[k]), 0)
  const [before, after] = planLine(c, on, outcome.back)
  const number = on.length > 0
  return (
    <div className="whatif">
      {headline && !moved ? (
        <Heading>
          <RichText text={headline} />
        </Heading>
      ) : (
        <Heading className="plan">
          {before}
          {number && (
            <>
              <span aria-hidden="true">
                <Count value={outcome.back} show={f.int} still={still} />
              </span>
              <span className="unseen">{f.int(outcome.back)}</span>
            </>
          )}
          {after}
        </Heading>
      )}
      <p className="left" role="status">
        <i aria-hidden="true">
          <i style={{ width: `${(100 * outcome.back) / Math.max(1, total)}%` }} />
        </i>
        {number ? `${f.int(outcome.after)} ${de ? 'von' : 'of'} ${f.int(total)} ${ui('stillOut', lang)}.` : `${f.int(total)} ${ui('out', lang)}`}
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
                  <small>{named(small, lang, false)}</small>
                </span>
                <b>+{f.int(alone[k])}</b>
              </button>
            </li>
          )
        })}
      </ul>
      {together > 0 && (
        <p className="more">
          {de
            ? `Eine Position ist erst zurück in der Reihe, wenn keines ihrer Probleme bleibt. Zusammen sind es deshalb ${f.int(together)} mehr als einzeln.`
            : `An item is only back in line when none of its problems is left. That is why together they bring back ${f.int(together)} more than one by one.`}
        </p>
      )}
      <details className="own" onToggle={(e) => e.currentTarget.open && e.currentTarget.scrollIntoView({ block: 'nearest', behavior: still ? 'instant' : 'smooth' })}>
        <summary>{ui('addFix', lang)}</summary>
        <p>
          <select value={check} onChange={(e) => setCheck(e.target.value as Check)} aria-label="Problem">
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
                        {named(valueName(by, x.name, lang), lang)}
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
