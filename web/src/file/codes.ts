// Explains the codes SAP writes instead of words: what was posted, in which direction, and which matching
// rule an item follows. Exports show the code, its short text on screen or the full name.

import { plain } from './names.ts'

type Posting = 'goods' | 'service' | 'return' | 'invoice' | 'subsequent' | 'down' | 'payment' | 'other'

/** VGABE is the best field to tell a receipt from an invoice. */
const EVENTS: Record<string, Posting> = {
  1: 'goods',
  2: 'invoice',
  3: 'subsequent',
  4: 'down',
  5: 'payment',
  6: 'other', // goods issue for a stock transfer
  7: 'other', // consumption by a subcontractor
  8: 'other', // delivery of a stock transfer
  9: 'service',
  a: 'other', // down payment requested
  c: 'other', // down payment settled
  p: 'other', // invoice parked, not posted
  r: 'return',
  s: 'service', // S/4HANA
  v: 'other',
}
/** BEWTP says it in letters. A company can add its own; D is the service entry sheet, R the old invoice posting. */
const CATEGORIES: Record<string, Posting> = { e: 'goods', d: 'service', q: 'invoice', r: 'invoice', n: 'subsequent' }

const WORDS: [RegExp, Posting][] = [
  [/^(bz ?we|bz ?re|wa|lief|dlvn)\b|bezugsneben|delivery cost|warenausgang|goods issue|vorerfasst|park|anforderung|request|verrechnung/, 'other'],
  [/ruecklief|retour|\breturn/, 'return'],
  [/leistung|service|^lerf|^ses\b/, 'service'],
  [/^(we|gr)\b|wareneingang|goods receipt/, 'goods'],
  [/^(nb|sd)\b|nachtraeg|nachbelast|subsequent/, 'subsequent'],
  [/^(re|ir)\b|rechnung|invoice/, 'invoice'],
  [/anzahlung|down ?payment|prepayment/, 'down'],
  [/zahlung|payment/, 'payment'],
]

/** Tells what a history row is. `all` are the column's values: the letter R means different things in VGABE and BEWTP. */
export function postingOf(text: string, all: string[]): Posting | undefined {
  // The cell holds "1", or the code with its text: "1 Wareneingang".
  const code = /^([a-z0-9])(?=$|[^a-z0-9])/i.exec(text.trim())?.[1].toLowerCase()
  if (code) return (all.some((t) => /^[1-9]($|\W)/.test(t.trim())) ? EVENTS : CATEGORIES)[code] ?? (/^[a-z0-9]$/i.test(text.trim()) ? 'other' : undefined)
  const p = plain(text)
  return WORDS.find(([word]) => word.test(p))?.[1]
}

/** Returns 1 for debit (S, Soll), -1 for credit (H, Haben) and 0 for anything else. */
export function signOf(text: string): 1 | -1 | 0 {
  if (/^(s|soll|d|dr|debit|\+)$/i.test(text)) return 1
  return /^(h|haben|c|cr|credit|-)$/i.test(text) ? -1 : 0
}

/** These BWART codes are a reversal (102, 106), a return to the vendor (122, 124, 161) or the reversal of one. */
export const TAKEN_BACK = new Set(['102', '104', '106', '108', '110', '122', '123', '124', '125', '161', '162'])
export const RECEIVED = new Set(['101', '103', '105', '107', '109'])

/** Returns the short names of dbt/models/staging/stg_items.sql, or '' when the text is no matching rule. */
export function flowName(text: string): string {
  const p = plain(text)
  if (/consign|konsign/.test(p)) return 'Consignment'
  const ways = /\b(3|three|drei|2|two|zwei) ?(way|weg|fach|stufig|punkt|point)/.exec(p)?.[1]
  if (!ways) return ''
  if (/2|two|zwei/.test(ways)) return '2-way'
  if (/(after|nach) (dem )?(gr|goods|we|waren)|\bgr based|\bwe bezogen/.test(p)) return '3-way, invoice after GR'
  return /(before|vor) (dem )?(gr|goods|we|waren)/.test(p) ? '3-way, invoice before GR' : '3-way'
}
