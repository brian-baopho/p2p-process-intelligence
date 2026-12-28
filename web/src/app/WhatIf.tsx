// Switches for changes. Every one recounts all items: a dot only returns to the line when none of
// its problems is left, so two changes together can do more than their sum. The headline is the
// result. It follows the switches as soon as the visitor moves one; before that it stands still.

import { useEffect, useMemo, useRef, useState } from 'react'
import { fixName, planLine } from '../answer/causes.ts'
import { ALL_ON, type Doing } from '../story/pages.ts'
import { useApp, useStore } from './store.ts'
import { linePicture } from '../answer/kit.ts'
import type { Ctx, PictureSpec } from '../answer/types.ts'
import { measureWords, say, valueName } from '../answer/words.ts'
import type { Check } from '../data/items.ts'
import { groups, share, shareBy } from '../engine/measure.ts'
import type { Filter } from '../engine/select.ts'
import { partly, whatIf, type Fix } from '../engine/whatif.ts'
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
  /** The answer to a question; it stands there until the visitor moves a switch. Without one, this is the page of the story. */
  headline?: Rich
  /** Part of the story: the switches turn on one after the other. */
  tour: boolean
  still: boolean
  onPicture(p: PictureSpec): void
}) {
  const { items, lang, f } = c
  const de = lang === 'de'
  const store = useStore()
  // The page of the story shares its switches with the action plan; an answer has its own.
  const { view } = useApp()
  const [mine, setMine] = useState(ALL_ON)
  const doing = headline ? mine : view.doing
  const { own, reach } = doing
  const asked = useMemo(() => [...fixes, ...own], [fixes, own])
  const all = useMemo(() => asked.map((x) => partly(items, x, reach / 10)), [items, asked, reach])
  const id = (k: number) => (k >= fixes.length ? `own${k - fixes.length}` : headline ? String(k) : fixes[k].check)
  const set = doing.off.length > 0 || own.length > 0 || reach < 10
  const [touched, setTouched] = useState(false)
  const moved = touched || set
  /** The story switches the changes on one after the other. Whoever stops it sees the whole plan. */
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (!tour || moved) return
    const timers = fixes.map((_, k) => window.setTimeout(() => setTurn(k + 1), 2200 + 2400 * k))
    return () => timers.forEach(clearTimeout)
  }, [tour, fixes, moved])
  const off = useMemo(
    () => new Set(asked.flatMap((_, k) => ((tour && !moved ? k >= turn : doing.off.includes(id(k))) ? [k] : []))),
    [asked, doing, tour, moved, turn], // eslint-disable-line
  )
  const change = (part: Partial<Doing>) => {
    setTouched(true)
    const next = { ...doing, off: [...off].map(id), ...part }
    if (headline) setMine(next)
    else store.turn({ doing: next })
  }

  const on = useMemo(() => all.filter((_, k) => !off.has(k)), [all, off])
  const outcome = useMemo(() => whatIf(items, on), [items, on])
  const alone = useMemo(() => all.map((x) => whatIf(items, [x]).back), [items, all])
  // The answer itself shows what happens with all of them switched on; from then on the switches decide.
  const sent = useRef(false)
  useEffect(() => {
    if (!sent.current && !moved && on.length === fixes.length) return
    sent.current = true
    onPicture(linePicture(c, { after: outcome }))
  }, [c, outcome, onPicture]) // eslint-disable-line

  const toggle = (k: number) => change({ off: (off.has(k) ? [...off].filter((x) => x !== k) : [...off, k]).map(id) })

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
    // The same change twice would only stand there twice.
    const same = asked.findIndex((x) => JSON.stringify([x.check, x.where, x.part ?? 1]) === JSON.stringify([check, where, part]))
    if (same < 0) change({ own: [...own, { check, where, ...(part === 1 ? {} : { part }) }] })
    else change({ off: [...off].filter((x) => x !== same).map(id) })
  }

  const total = share(items, 'problem').hit
  // While the story switches one change on after the other, the headline already says where it leads.
  const told = moved ? on : all
  const whole = useMemo(() => (moved ? outcome : whatIf(items, all)), [moved, outcome, items, all])
  const together = whole.back - told.reduce((s, x) => s + alone[all.indexOf(x)], 0)
  const [before, after] = planLine(c, told, whole.back)
  const number = on.length > 0
  const trace = (fixes: Fix[], n: number) => store.open({ kind: 'recount', text: f.int(n), fixes })
  return (
    <div className="whatif">
      {headline && !moved ? (
        <Heading>
          <RichText text={headline} />
        </Heading>
      ) : (
        <Heading className="plan">
          {before}
          {told.length > 0 && (
            <button type="button" className="num" aria-haspopup="dialog" onClick={() => trace(told, whole.back)}>
              <span aria-hidden="true">
                <Count value={whole.back} show={f.int} still={still} />
              </span>
              <span className="unseen">{f.int(whole.back)}</span>
            </button>
          )}
          {after}
        </Heading>
      )}
      <p className="left" role="status">
        <i aria-hidden="true">
          <i style={{ width: `${(100 * outcome.back) / Math.max(1, total)}%` }} />
        </i>
        {number || !moved ? `${f.int(outcome.after)} ${de ? 'von' : 'of'} ${f.int(total)} ${ui('stillOut', lang)}.` : `${f.int(total)} ${ui('out', lang)}`}
      </p>
      <p className="gain" aria-hidden="true">
        {ui('gain', lang)}
      </p>
      <ul aria-label={ui('whatIf', lang)}>
        {all.map((x, k) => {
          const { title, small } = fixName(c, asked[k], k >= fixes.length)
          return (
            <li key={k}>
              <button type="button" role="switch" aria-checked={!off.has(k)} onClick={() => toggle(k)}>
                <i aria-hidden="true" />
                <span>
                  {named(title, lang)}
                  <small>{named(small, lang, false)}</small>
                </span>
              </button>
              <button type="button" className="num" aria-haspopup="dialog" aria-label={`${f.int(alone[k])} ${ui('gain', lang)}`} onClick={() => trace([x], alone[k])}>
                +{f.int(alone[k])}
              </button>
            </li>
          )
        })}
      </ul>
      {told.length > 0 && (
        <p className="more">
          {reach < 10
            ? de
              ? `Angenommen, ${told.length === 1 ? 'die Änderung' : 'jede Änderung'} wirkt in ${f.pct(reach / 10, 0)} der Fälle, die sie erreicht.`
              : `Assuming that ${told.length === 1 ? 'the change' : 'every change'} works in ${f.pct(reach / 10, 0)} of the cases it reaches.`
            : told.length === 1
            ? de
              ? 'Angenommen, die Änderung wirkt in jedem dieser Fälle.'
              : 'Assuming that the change works in every one of these cases.'
            : de
              ? 'Angenommen, jede Änderung wirkt in jedem dieser Fälle.'
              : 'Assuming that every change works in every one of these cases.'}
          {together > 0 &&
            (de
              ? ` Zusammen bringen sie ${f.int(together)} mehr als einzeln: Eine Position ist erst zurück in der Reihe, wenn keines ihrer Probleme bleibt.`
              : ` Together they bring back ${f.int(together)} more than one by one: an item is only back in line when none of its problems is left.`)}
        </p>
      )}
      <label className="range reach">
        <span>{ui('reach', lang).replace('#', f.pct(reach / 10, 0))}</span>
        <input
          type="range"
          min={1}
          max={10}
          value={reach}
          aria-valuetext={f.pct(reach / 10, 0)}
          style={{ '--done': `${(100 * (reach - 1)) / 9}%` } as object}
          onChange={(e) => change({ reach: +e.target.value })}
        />
      </label>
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
            <option value="">{c.lens?.length ? (de ? 'in der ganzen Auswahl' : 'in the whole selection') : de ? 'im ganzen Unternehmen' : 'in the whole company'}</option>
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
            {de ? 'Durchrechnen' : 'Work it out'}
          </button>
        </p>
      </details>
    </div>
  )
}
