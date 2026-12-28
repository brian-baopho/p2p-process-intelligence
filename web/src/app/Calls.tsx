// Finds a vendor by its number, and leads back from its profile to the list.

import { useMemo, useState } from 'react'
import type { Ctx } from '../answer/types.ts'
import { groups } from '../engine/measure.ts'
import { named } from '../text/names.ts'
import { ui } from '../text/ui.ts'
import { useApp, useStore } from './store.ts'

export function Calls({ c }: { c: Ctx }) {
  const store = useStore()
  const { view } = useApp()
  const { items, lang, f } = c
  const [text, setText] = useState('')
  const open = view.vendor && items.dims.vendor.names.includes(view.vendor)
  const sizes = useMemo(() => {
    const g = groups(items, 'vendor')
    const n = new Uint32Array(g.names.length)
    for (let i = 0; i < items.n; i++) if (g.of[i] >= 0) n[g.of[i]]++
    return g.names.map((name, k) => ({ name, n: n[k] }))
  }, [items])
  const want = text.trim().toLowerCase().replace(/^(vendor|lieferant)(id)?[_ ]*/, '')
  const found = want ? sizes.filter((x) => x.n && x.name.toLowerCase().replace('vendorid_', '').includes(want)).sort((a, b) => b.n - a.n).slice(0, 6) : []
  if (open)
    return (
      <p className="back">
        <button type="button" className="plain" onClick={() => store.tap({ view: { vendor: '', draft: 'facts' } })}>
          {ui('allVendors', lang)}
        </button>
        <button type="button" className="plain" onClick={() => store.tap({ look: [{ by: 'vendor', is: [view.vendor] }], page: 'line' })}>
          {ui('onlyVendor', lang)}
        </button>
      </p>
    )
  return (
    <div className="find">
      <input type="search" value={text} placeholder={ui('lensFind', lang)} aria-label={ui('lensFind', lang)} onChange={(e) => setText(e.target.value)} />
      {want && (
        <ul>
          {found.map((x) => (
            <li key={x.name}>
              <button type="button" onClick={() => store.tap({ view: { vendor: x.name, draft: 'facts' } })}>
                <span>{named(x.name, lang)}</span> <small>{f.int(x.n)}</small>
              </button>
            </li>
          ))}
          {!found.length && <li>{ui('lensNobody', lang)}</li>}
        </ul>
      )}
    </div>
  )
}
