// Guess which column and which activity plays which part, so a visitor only has to confirm.
// English and German names are known; content decides when the names say nothing.

import type { Stage } from '../core/types.ts'
import type { Table } from './read.ts'

export const FIELDS = ['case', 'activity', 'time', 'resource', 'vendor', 'area', 'flow', 'value', 'order'] as const
export type Field = (typeof FIELDS)[number]
export const REQUIRED: Field[] = ['case', 'activity', 'time']
/** Column index per field; -1 when the log has no such column. */
export type Columns = Record<Field, number>

export const ROLES = ['order', 'approve', 'receipt', 'vendor_invoice', 'invoice', 'release', 'pay'] as const
export type Role = (typeof ROLES)[number]
/** Activity name per milestone; '' when the log has none. */
export type Roles = Record<Role, string>

const EXACT: Record<Field, string[]> = {
  case: ['case:concept:name', 'case id', 'caseid', 'case', 'case_id', 'fall', 'fall-id', 'fallid', 'vorgang', 'vorgangsnummer', 'trace', 'trace id', 'po item', 'bestellposition', 'belegposition', 'position', 'order item', 'item', 'item id'],
  activity: ['concept:name', 'activity', 'activity name', 'aktivität', 'aktivitaet', 'event', 'event name', 'ereignis', 'task', 'step', 'schritt', 'vorgangsschritt', 'tätigkeit'],
  time: ['time:timestamp', 'timestamp', 'time', 'zeitstempel', 'complete timestamp', 'start timestamp', 'event time', 'datetime', 'datum', 'date', 'zeit', 'zeitpunkt', 'eventtime'],
  resource: ['org:resource', 'resource', 'user', 'benutzer', 'user name', 'username', 'bearbeiter', 'employee', 'mitarbeiter', 'ressource', 'nutzer', 'performer'],
  vendor: ['case:vendor', 'vendor', 'vendor id', 'supplier', 'supplier id', 'lieferant', 'lieferanten-id', 'lieferantennummer', 'kreditor', 'case:supplier'],
  area: ['case:spend area text', 'spend area', 'spend area text', 'category', 'warengruppe', 'material group', 'purchasing group', 'einkäufergruppe', 'einkaufsbereich', 'department', 'abteilung', 'kategorie', 'case:department'],
  flow: ['case:item category', 'item category', 'match type', 'flow', 'positionstyp', 'item type', 'prüfart', 'document type', 'belegart', 'case:item type'],
  value: ['cumulative net worth (eur)', 'net value', 'value', 'amount', 'nettowert', 'betrag', 'wert', 'bestellwert', 'order value', 'net worth', 'case:amount', 'price'],
  order: ['case:purchasing document', 'purchasing document', 'purchase order', 'po number', 'po', 'bestellnummer', 'bestellung', 'einkaufsbeleg', 'order id'],
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[_\s]+/g, ' ')
    .replace(/^\(case\) /, 'case:')
    .trim()

export function guessColumns(t: Table): Columns {
  const names = t.columns.map(norm)
  const taken = new Set<number>()
  const out = Object.fromEntries(FIELDS.map((f) => [f, -1])) as Columns
  const claim = (f: Field, i: number) => {
    if (i >= 0 && !taken.has(i) && out[f] < 0) {
      out[f] = i
      taken.add(i)
    }
  }
  for (const f of FIELDS) {
    for (const wanted of EXACT[f]) claim(f, names.findIndex((n, i) => n === norm(wanted) && !taken.has(i)))
  }
  // A name that contains the word, e.g. "SAP Lieferant Nr."
  for (const f of FIELDS) {
    for (const wanted of EXACT[f].filter((w) => w.length > 3)) {
      claim(f, names.findIndex((n, i) => !taken.has(i) && n.includes(norm(wanted))))
    }
  }
  const sample = t.rows.slice(0, 300)
  if (out.time < 0) {
    claim('time', names.findIndex((_, i) => !taken.has(i) && sample.every((r) => looksLikeDate(r[i] ?? ''))))
  }
  if (out.activity < 0) {
    // Few different values, repeated often, not numbers.
    claim(
      'activity',
      names.findIndex((_, i) => {
        if (taken.has(i)) return false
        const values = new Set(sample.map((r) => r[i]))
        return values.size > 2 && values.size < sample.length / 3 && sample.every((r) => /[a-zäöü]{3}/i.test(r[i] ?? ''))
      }),
    )
  }
  return out
}

const looksLikeDate = (s: string) => /^\d{4}-\d\d-\d\d|^\d{1,2}[./]\d{1,2}[./]\d{2,4}/.test(s)

const REQ = /requisition|banf|bestellanforderung|srm|shopping cart|einkaufswagen/i
const ORDER = /purchase order|\bpo\b|bestell|\border\b|auftrag/i
const RECEIPT = /goods receipt|\bgr\b|wareneingang|\bwe\b|service entry|leistungserfassung|receive goods|goods received|delivery/i
const INVOICE = /invoice|rechnung|\bbill\b|debit memo|gutschrift|credit memo/i
const PAY = /pay|zahl|clear|ausgleich|ausgeglichen|remit|überweis/i
const CREATE = /creat|anleg|angelegt|erstell|erfass|enter|place|issue|raise|record|buch|post/i
const REWORK = /change|cancel|delet|revers|correct|storn|änder|aender|gelösch|lösch|korrig|reject|ablehn|return|retour|reactivat|fail|dispute|debit memo|gutschrift/i
const BLOCK = /block|sperr/i
const APPROVE = /approv|releas|freigeb|freigabe|freigegeben|genehm|sign/i
const LIFT = /remov|lift|releas|aufheb|aufgehoben|entfern|gelöst|freigeb|freigegeben|unblock|clear/i

const BPI: Roles = {
  order: 'Create Purchase Order Item',
  approve: 'Release Purchase Order',
  receipt: 'Record Goods Receipt',
  vendor_invoice: 'Vendor creates invoice',
  invoice: 'Record Invoice Receipt',
  release: 'Remove Payment Block',
  pay: 'Clear Invoice',
}

/** The most frequent activity that fits each milestone. `counts` is activity -> events. */
export function guessRoles(counts: Map<string, number>): Roles {
  const byCount = [...counts].sort((a, b) => b[1] - a[1]).map(([a]) => a)
  const pick = (role: Role, fits: (a: string) => boolean) => (counts.has(BPI[role]) ? BPI[role] : (byCount.find(fits) ?? ''))
  const clean = (a: string) => !REWORK.test(a)
  const payment = (a: string) => clean(a) && !BLOCK.test(a) && PAY.test(a) && !/term|request|bedingung/i.test(a)
  const roles: Roles = {
    order: pick('order', (a) => clean(a) && !REQ.test(a) && ORDER.test(a) && CREATE.test(a) && !APPROVE.test(a) && !INVOICE.test(a) && !RECEIPT.test(a)),
    approve: pick('approve', (a) => clean(a) && !REQ.test(a) && ORDER.test(a) && APPROVE.test(a) && !INVOICE.test(a)),
    receipt: pick('receipt', (a) => clean(a) && RECEIPT.test(a) && !INVOICE.test(a)),
    vendor_invoice: pick('vendor_invoice', (a) => clean(a) && INVOICE.test(a) && /vendor|supplier|lieferant|kreditor|invoice date|rechnungsdatum/i.test(a) && !PAY.test(a)),
    invoice: '',
    release: pick('release', (a) => BLOCK.test(a) && LIFT.test(a)),
    pay: pick('pay', payment),
  }
  roles.invoice = pick(
    'invoice',
    (a) => clean(a) && INVOICE.test(a) && a !== roles.vendor_invoice && a !== roles.pay && !BLOCK.test(a) && !APPROVE.test(a) && !payment(a),
  )
  if (roles.pay && roles.pay === roles.invoice) roles.invoice = ''
  return roles
}

export type Catalog = Record<string, { stage: Stage; rework: boolean }>

/** Stage and rework flag for each activity: known names from the dbt seed, others by wording. */
export function classify(activities: Iterable<string>, known: Catalog, roles: Roles): Catalog {
  const out: Catalog = {}
  const roleStage: Record<Role, Stage> = {
    order: 'order',
    approve: 'order',
    receipt: 'receipt',
    vendor_invoice: 'invoice',
    invoice: 'invoice',
    release: 'payment',
    pay: 'payment',
  }
  for (const a of activities) {
    const role = ROLES.find((r) => roles[r] === a)
    if (known[a]) out[a] = known[a]
    else if (role) out[a] = { stage: roleStage[role], rework: false }
    else {
      const stage: Stage = REQ.test(a)
        ? 'requisition'
        : RECEIPT.test(a)
          ? 'receipt'
          : PAY.test(a) || BLOCK.test(a)
            ? 'payment'
            : INVOICE.test(a)
              ? 'invoice'
              : 'order'
      out[a] = { stage, rework: REWORK.test(a) }
    }
  }
  return out
}
