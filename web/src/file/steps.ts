// Knows what the steps of a log mean. The names of the public log come from dbt/seeds/activity_catalog.csv
// (a test compares the two); any other wording, English or German, is understood by its words.

import { plain } from './names.ts'

type Stage = 'requisition' | 'order' | 'receipt' | 'invoice' | 'payment'
/** This is the part a step plays in the four checks. */
export type Role =
  | 'order'
  | 'approve'
  | 'goods'
  | 'service' // counts as goods when the file has no goods receipts
  | 'bill' // the date on the vendor's invoice
  | 'created' // an invoice was "created": by the vendor if another step books it
  | 'arrived' // the invoice came in: booked if no other step says so
  | 'booked'
  | 'unblock'
  | 'paid'

export interface Step {
  name: string
  stage: Stage
  /** The step changes or reverses something already done (ADR 0003). */
  changes: boolean
  role: Role | null
}

const KNOWN: [Stage, changes: boolean, names: string][] = [
  ['requisition', false, 'Create Purchase Requisition Item|Release Purchase Requisition|SRM: Created|SRM: Complete|SRM: Awaiting Approval|SRM: Held|SRM: Incomplete|SRM: Document Completed|SRM: In Transfer to Execution Syst.|SRM: Ordered|SRM: Change was Transmitted|SRM: Transaction Completed'],
  ['requisition', true, 'SRM: Transfer Failed (E.Sys.)|SRM: Deleted'],
  ['order', false, 'Create Purchase Order Item|Release Purchase Order|Receive Order Confirmation|Change Approval for Purchase Order'],
  ['order', true, 'Update Order Confirmation|Change Quantity|Change Price|Change Delivery Indicator|Change Storage Location|Change Currency|Change Vendor|Change payment term|Change Final Invoice Indicator|Change Rejection Indicator|Block Purchase Order Item|Reactivate Purchase Order Item|Delete Purchase Order Item'],
  ['receipt', false, 'Record Goods Receipt|Record Service Entry Sheet'],
  ['receipt', true, 'Cancel Goods Receipt'],
  ['invoice', false, 'Vendor creates invoice|Record Invoice Receipt|Record Subsequent Invoice'],
  ['invoice', true, 'Vendor creates debit memo|Cancel Invoice Receipt|Cancel Subsequent Invoice'],
  ['payment', false, 'Set Payment Block|Remove Payment Block|Clear Invoice'],
]

/** The rest of the app knows these names; they are also used for steps that are made from date columns. */
export const NAMES = {
  order: 'Create Purchase Order Item',
  approve: 'Release Purchase Order',
  goods: 'Record Goods Receipt',
  service: 'Record Service Entry Sheet',
  bill: 'Vendor creates invoice',
  booked: 'Record Invoice Receipt',
  unblock: 'Remove Payment Block',
  paid: 'Clear Invoice',
} as const satisfies Partial<Record<Role, string>>

export const CATALOG = new Map<string, Step>(
  KNOWN.flatMap(([stage, changes, names]) =>
    names.split('|').map((name): [string, Step] => {
      const role = (Object.keys(NAMES) as (keyof typeof NAMES)[]).find((r) => NAMES[r] === name) ?? null
      return [name, { name, stage, changes, role }]
    }),
  ),
)

/** These steps are for files without step names of their own; the public log has nothing like them. */
export const CHANGED: Step = { name: 'Change Purchase Order Item', stage: 'order', changes: true, role: null }
export const DOWN: Step = { name: 'Down Payment', stage: 'payment', changes: false, role: 'paid' }
/** SAP's history does not tell a credit memo from a cancelled invoice. */
export const CREDITED: Step = { name: 'Credit Memo or Cancelled Invoice', stage: 'invoice', changes: true, role: null }

/** Some logs only say which SAP transaction was used. */
const TRANSACTIONS: [RegExp, Stage, Role | null, changes?: true][] = [
  [/^me21n?\b/, 'order', 'order'],
  [/^me22n?\b/, 'order', null, true],
  [/^me(28|29n)\b/, 'order', 'approve'],
  [/^me(51n?|54n?|55)\b/, 'requisition', null],
  [/^me(52n?)\b/, 'requisition', null, true],
  [/^(migo( gr)?|mb01|mb31)\b/, 'receipt', 'goods'],
  [/^(mbst|mbrl)\b/, 'receipt', null, true],
  [/^ml81n?\b/, 'receipt', 'service'],
  [/^(miro|mira|mir7|mr01|fb60)\b/, 'invoice', 'booked'],
  [/^mr8m\b/, 'invoice', null, true],
  [/^mrbr\b/, 'payment', 'unblock'],
  [/^f ?(110|53|58|44|07)\b/, 'payment', 'paid'],
]

const REQUEST = /requisition|\bbanf|bestellanforderung|\bsrm\b|shopping cart|einkaufswagen|warenkorb|bedarf|purchase request|\bpr\b/
const ORDER = /purchase order|\bpo\b|\border|bestell|auftrag/
const GOODS = /\bgoods\b|\bgr\b|\bwe\b|\bwaren?\b|wareneing|warenempf|warenannahm|deliver|liefer(?!ant)|\breceipt\b|service|leistung/
const INVOICE = /invoice|rechnung|\bbill|\binv\b|\bir\b|faktura|(credit|debit) (memo|note)|gutschrift/
const PAY = /\bpay|\bpaid\b|zahl|\bclear|ausgleich|ausgeglichen|remit|ueberwies|ueberweis|settle|beglichen/
const BLOCK = /block|sperr|\bhold\b/
const LIFT = /remov|lift|releas|unblock|entsperr|aufheb|aufgehob|entfern|geloest|freig|clear/
const APPROVE = /approv|releas|freig|genehm|\bsign|unterschr/
const CHANGE =
  /chang|cancel|delet|remov|revers|correct|storn|aender|loesch|entfern|korrig|korrektur|berichtig|reject|ablehn|abgelehnt|return|retour|rueck|zurueck|reactivat|reaktiv|reopen|wiedereroeff|fail|fehl|disput|reklam|(credit|debit) (memo|note)|gutschrift|updat|aktualis|adjust|anpass|angepasst|amend|modif|revok|widerruf|withdr|undo|\bvoid|rework|ueberarb|nacharb/

/** These words mean that a payment was asked for, planned or agreed, but not made. */
const NOT_PAID = /term|bedingung|request|anforder|proposal|vorschlag|\bdue|faellig|remind|erinner|mahn|advice|avis|approv|freig|genehm|method|ziel|plan/
const NOT_RECEIVED = /avis|advice|notif|announc|angekuend|termin|schedul|plan|ship|versand|versend|dispatch|request|anforder|pruef|inspect|bestaetig|delay|verspaet/
const NOT_ORDERED = /confirm|bestaetig|sent|send|versand|verschick|print|druck|transmi|uebermittel|check|pruef/
const DONE = /creat|anleg|angelegt|erstell|erfass|enter|plac|issu|rais|record|buch|post|book|ausgeloest|aufgegeben|erteilt|bestellt|ordered|\bnew\b|\bneu/
const RECEIVED = /receipt|receiv|eingang|eingeg|eingetroff|erhalten|empfang|angenommen|annahme|arriv|geliefert|delivered|\bgr\b|\bwe\b/
const VENDOR = /vendor|supplier|lieferant|kreditor/
const ISSUED = /issued|dated|invoice date|rechnungsdatum|gestellt|ausgestellt|geschrieben/
const BOOKED = /post|book|buch|record|enter|erfass|regist|park/
const CHECKED = /approv|releas|freig|genehm|check|pruef|verif|match|abgleich|valid/

export function understand(name: string): Step {
  const known = CATALOG.get(name)
  if (known) return known
  const p = plain(name)
  const t = TRANSACTIONS.find(([code]) => code.test(p))
  if (t) return { name, stage: t[1], role: t[2], changes: t[3] ?? false }
  const [request, order, goods, invoice, pay, block] = [REQUEST, ORDER, GOODS, INVOICE, PAY, BLOCK].map((x) => x.test(p))
  const about = invoice || pay || (block && !order)
  const step = (stage: Stage, role: Role | null = null, changes = false): Step => ({ name, stage, role, changes })

  // Setting and lifting a payment block is a control that works, not a change (ADR 0003).
  if (block && about) return step('payment', LIFT.test(p) ? 'unblock' : null)
  if (request) return step('requisition', null, CHANGE.test(p))
  const stage: Stage = pay && !NOT_PAID.test(p) ? 'payment' : invoice ? 'invoice' : pay ? 'payment' : goods ? 'receipt' : 'order'
  // A changed approval is the normal way to release framework orders (ADR 0003).
  const approval = APPROVE.test(p) && /chang|aender/.test(p) && !/reject|ablehn|revok|widerruf|rueck/.test(p)
  if (approval) return step(stage)
  if (CHANGE.test(p) || (block && order)) return step(stage, null, true)
  if (pay) return step(stage, NOT_PAID.test(p) ? null : 'paid')
  if (invoice) {
    if (CHECKED.test(p) || NOT_PAID.test(p)) return step(stage)
    if (BOOKED.test(p)) return step(stage, 'booked')
    if (RECEIVED.test(p) || /scan|digital|upload/.test(p)) return step(stage, 'arrived')
    if (VENDOR.test(p) || ISSUED.test(p)) return step(stage, 'bill')
    return step(stage, DONE.test(p) ? 'created' : 'booked')
  }
  const service = /service|leistung/.test(p)
  if (goods && (RECEIVED.test(p) || BOOKED.test(p) || (service && DONE.test(p))) && !NOT_RECEIVED.test(p)) return step(stage, service ? 'service' : 'goods')
  if (order && !goods) {
    if (APPROVE.test(p)) return step(stage, 'approve')
    if (DONE.test(p) && !NOT_ORDERED.test(p)) return step(stage, 'order')
  }
  return step(stage)
}

/** Says where a step usually stands, for events of the same day without a time. */
export function place({ stage, role }: Step): number {
  if (role) return { order: 2, approve: 3, goods: 5, service: 5, bill: 6, created: 6, arrived: 6, booked: 7, unblock: 8, paid: 9 }[role]
  return { requisition: 1, order: 4, receipt: 5, invoice: 7, payment: 8 }[stage]
}

/** Settles roles that depend on which other steps the file has. */
export function settle(steps: Step[]): Step[] {
  const has = (role: Role) => steps.some((s) => s.role === role)
  const booked = has('booked')
  const bill = has('bill')
  const goods = has('goods')
  return steps.map((s) => {
    let role = s.role
    if (role === 'service' && !goods) role = 'goods'
    if (role === 'arrived') role = booked ? (bill ? null : 'bill') : 'booked'
    if (role === 'created') role = booked && !bill ? 'bill' : booked ? null : 'booked'
    // The public log's own name for a role wins over other wordings in the same file.
    const own = role && role in NAMES ? NAMES[role as keyof typeof NAMES] : undefined
    if (own && s.name !== own && steps.some((x) => x.name === own)) role = null
    return role === s.role ? s : { ...s, role }
  })
}
