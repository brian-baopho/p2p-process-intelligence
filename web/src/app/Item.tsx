// One item out of a quarter of a million: a name tag under the magnifying glass, and the card
// with its real dates once a visitor picks it.

import { useEffect } from 'react'
import { dateOf, history } from '../answer/facts.ts'
import { checkLabel } from '../answer/kit.ts'
import { valueName } from '../answer/words.ts'
import { BIT, CHECKS, itemParts } from '../data/items.ts'
import { named } from '../text/names.ts'
import { useApp, useStore } from './store.ts'
import { ui } from '../text/ui.ts'

function useItem(i: number) {
  const store = useStore()
  const { have } = useApp()
  const c = store.whole()!
  const { items } = c
  const d = items.dims
  const { order, no } = have.has('steps') ? itemParts(items, i) : { order: '', no: '' }
  return {
    c,
    vendor: named(d.vendor.names[d.vendor.of[i]], c.lang),
    area: d.area.names.length > 1 ? valueName('area', d.area.names[d.area.of[i]], c.lang) : '',
    reasons: items.checks.filter((k) => items.bits[i] & BIT[k]),
    name: order && (c.lang === 'de' ? `Bestellung ${order}${no && `, Position ${no}`}` : `Order ${order}${no && `, item ${no}`}`),
  }
}

export function ItemHint({ i, x, y, width }: { i: number; x: number; y: number; width: number }) {
  const { c, vendor, area, reasons } = useItem(i)
  return (
    <p className="hint" style={{ left: Math.min(x, width - 270), top: y + 22 }}>
      <b>{vendor}</b>
      {area && <>, {area}</>}
      <br />
      {reasons.length ? c.f.list(reasons.map((k) => checkLabel(k, c))) : c.lang === 'de' ? 'in der Reihe' : 'in line'}
    </p>
  )
}

/** Everything that happened to one item, day by day. */
export function Steps({ i }: { i: number }) {
  const c = useStore().whole()!
  const de = c.lang === 'de'
  const list = history(c.items, i, c.lang)
  return (
    <ol className="steps">
      {list.map((e, k) => (
        <li key={k} data-changes={e.changes || undefined}>
          {k && list[k - 1].day === e.day ? <small>{de ? 'am selben Tag' : 'same day'}</small> : <time>{c.f.dateShort(dateOf(c.items, e.day))}</time>}
          <span>
            {e.what}
            {e.times > 1 && <small> {de ? `${e.times}-mal in Folge` : `${e.times} times in a row`}</small>}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** `spot` is where the dot stands; the card opens on the other side. */
export function ItemCard({ i, spot }: { i: number; spot: { x: number; y: number } | null }) {
  const store = useStore()
  const { have, lang } = useApp()
  const { c, vendor, area, reasons, name } = useItem(i)
  const de = lang === 'de'
  useEffect(() => {
    void store.need(['paths', 'times', 'steps'])
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && store.set({ marked: -1 })
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [store])
  const list = have.has('steps') && have.has('paths') ? history(c.items, i, lang) : []
  // Consignment stock is never invoiced here, so nothing is missing without a payment.
  const open = list.length > 0 && !list.some((e) => e.name === 'Clear Invoice') && c.items.dims.flow.names[c.items.dims.flow.of[i]] !== 'Consignment'
  return (
    <section className="item" aria-label={name} data-place={!spot ? undefined : innerWidth < 760 ? (spot.y > 0.42 * innerHeight ? 'top' : undefined) : spot.x > innerWidth - 450 ? 'left' : undefined}>
      <header>
        <h2>{name || '…'}</h2>
        <button type="button" className="plain" onClick={() => store.set({ marked: -1 })}>
          {ui('close', lang)}
        </button>
      </header>
      <p>
        {vendor}
        {area && <>, {area}</>}
        <br />
        <strong>
          {reasons.length
            ? c.f.list(reasons.map((k) => checkLabel(k, c)))
            : c.items.checks.length === CHECKS.length
              ? open
                ? de
                  ? 'Bisher ohne Problem, noch nicht bezahlt'
                  : 'No problem so far, not paid yet'
                : de
                  ? 'Ohne Problem durchgelaufen'
                  : 'Went through without a problem'
              : de
                ? 'Kein Problem, soweit die Datei das zeigt'
                : 'No problem, as far as the file shows'}
        </strong>
      </p>
      {list.length > 0 && <Steps i={i} />}
    </section>
  )
}
