// The views behind "What to do": which vendors to call and what to ask them, and the action plan.

import { fixName, levers } from '../answer/causes.ts'
import { profile } from '../answer/counts.ts'
import { barsPicture, isVendor, shown } from '../answer/kit.ts'
import { problemName } from '../answer/lens.ts'
import { write } from '../answer/letters.ts'
import { inScope } from '../answer/phrases.ts'
import type { Ctx, Tap, Tool } from '../answer/types.ts'
import { cap, say } from '../answer/words.ts'
import { ANY_CHECK, BIT, type Check } from '../data/items.ts'
import { groups, rate, share, shareBy } from '../engine/measure.ts'
import { select, type Filter } from '../engine/select.ts'
import { cured, whatIf, type Fix } from '../engine/whatif.ts'
import { outliers, type Outlier } from '../engine/why.ts'
import { named } from '../text/names.ts'
import { r, recount, type Rich } from '../text/rich.ts'
import type { Scene } from './opening.ts'
import type { ViewState } from './pages.ts'

/** The vendors with the most problem items beyond what their size explains, and the problem that adds most of them. */
export function callList(c: Ctx): (Outlier & { main: Check | null })[] {
  const { items } = c
  const g = groups(items, 'vendor')
  const every = outliers(items, 'problem', g, undefined, rate(share(items, 'problem')))
  const main = new Map<number, { k: Check; extra: number }>()
  for (const k of items.checks) {
    const usual = rate(share(items, k))
    for (const x of shareBy(items, k, g)) {
      const extra = x.hit - usual * x.base
      if (x.hit && extra > (main.get(x.key)?.extra ?? 0)) main.set(x.key, { k, extra })
    }
  }
  return every.map((x) => ({ ...x, main: main.get(x.key)?.k ?? null }))
}

const open = (name: string): Tap => ({ view: { vendor: name } })
/** So many calls fit on one picture, and into one week. */
const CALLS = 8

export function calls(c: Ctx, view: ViewState): Scene | null {
  const { items, lang, f } = c
  if (items.dims.vendor.names.length < 1) return null
  if (view.vendor && items.dims.vendor.names.includes(view.vendor)) return about(c, view)
  const de = lang === 'de'
  const every = callList(c)
  const list = every.filter((x) => x.extra > 0)
  const top = list.slice(0, CALLS)
  if (!top.length || every.length < 2) return null
  const three = top.slice(0, 3)
  const gain = three.reduce((s, x) => s + x.extra, 0)
  const all = share(items, 'problem').hit
  const g = groups(items, 'vendor')
  const at = new Map(top.map((x, k) => [x.key, k]))
  const names = f.list(three.map((x) => x.name))
  const n = f.word(three.length)
  const base = barsPicture(
    c,
    top.map((x) => ({
      id: `vendor:${x.name}`,
      name: x.name,
      value: x.hit,
      text: [f.pct(rate(x), 0)],
      small: [de ? `von ${f.int(x.base)}` : `of ${f.int(x.base)}`],
    })),
    (i) => (items.bits[i] & ANY_CHECK ? (at.get(g.of[i]) ?? -1) : -1),
    'problem',
  )
  for (const x of top) base.labels[`vendor:${x.name}`] = { ...base.labels[`vendor:${x.name}`], tap: open(x.name) }
  return {
    id: 'calls',
    layout: 'wide',
    question: de ? 'Welche Lieferanten sollten wir zuerst anrufen?' : 'Which vendors should we call first?',
    reads: { steps: [{ kind: 'rank', by: 'vendor', measure: 'problem', stat: 'count', where: [] }], winner: { by: 'vendor', name: top[0].name } },
    headline: de ? r`${three.length === 1 ? 'Ein Anruf lohnt' : `${cap(n)} Anrufe lohnen`} sich zuerst: ${names}.` : r`${three.length === 1 ? 'One call pays' : `${cap(n)} calls pay`} off first: ${names}.`,
    body: [
      de
        ? r`Bei ${three.length === 1 ? 'diesem Lieferanten' : `diesen ${n}`} gibt es ${f.int(gain)} Problemfälle mehr, als ihre Größe erwarten lässt. Insgesamt sind es ${shown(c, 'problem', 'count', [], all)}. Ein Klick auf einen Lieferanten zeigt, was bei ihm auffällt, welche Fragen sich lohnen, und schreibt den Entwurf einer E-Mail.`
        : r`${three.length === 1 ? 'This vendor has' : `These ${n} have`} ${f.int(gain)} more problem items than their size would explain. In total there are ${shown(c, 'problem', 'count', [], all)}. Click a vendor to see what stands out there, which questions are worth asking, and a draft for an email.`,
    ],
    note: [
      de
        ? 'Sortiert danach, wie viele Fälle über dem Durchschnitt liegen, nicht nach dem höchsten Anteil: Sonst stünden winzige Lieferanten oben. Ob der Lieferant die Ursache ist, zeigt erst das Gespräch.'
        : 'Ordered by how many cases lie above the average, not by the highest share: otherwise tiny vendors would lead. Whether the vendor is the cause only the conversation will show.',
    ],
    extra: 'calls',
    picture: base,
    table: {
      file: 'vendors-to-call',
      head: [de ? 'Lieferant' : 'Vendor', de ? 'Fällt auf durch' : 'Stands out for', de ? 'Problemfälle' : 'Problem items', de ? 'Positionen' : 'Items', de ? 'Anteil' : 'Share', de ? 'Mehr als üblich' : 'More than usual'],
      rows: every.map((x) => [[x.name], [x.main && x.extra > 0 ? problemName(x.main, lang) : ''], [f.int(x.hit)], [f.int(x.base)], [f.pct(rate(x))], [`${x.extra > 0 ? '+' : ''}${f.int(x.extra)}`]]),
      taps: every.map((x) => open(x.name)),
    },
    next: [],
  }
}

/** One vendor: what stands out, what to ask, and the email. */
function about(c: Ctx, view: ViewState): Scene {
  const { items, lang } = c
  const de = lang === 'de'
  const name = view.vendor
  const where: Filter = [{ by: 'vendor', is: [name] }]
  const a = profile(c, { kind: 'profile', where })
  const said = view.draft === 'facts' ? null : write(c, { kind: 'write', what: view.draft === 'mail' ? 'mail' : 'questions', where })
  const tool: Tool = {
    kind: 'choice',
    id: 'draft',
    name: de ? 'Was Sie brauchen' : 'What you need',
    now: view.draft,
    options: [
      { value: 'facts', text: de ? 'Was auffällt' : 'What stands out' },
      { value: 'questions', text: de ? 'Fragen fürs Gespräch' : 'Questions to ask' },
      { value: 'mail', text: de ? 'E-Mail' : 'Email' },
    ],
  }
  return {
    id: 'calls',
    layout: 'split',
    question: de ? `Was ist bei ${name} los?` : `What is going on at ${name}?`,
    reads: { steps: [{ kind: 'profile', where }] },
    headline: a.headline,
    body: said ? [] : a.body,
    letter: said?.letter,
    // Every item of the only vendor in view: a comparison with the rest would have no rest.
    note: said ? said.note : items.dims.vendor.names.length < 2 ? undefined : a.note,
    tools: [tool],
    extra: 'calls',
    picture: a.picture,
    table: said ? undefined : a.table && { ...a.table, file: named(name, 'en', false).replaceAll(' ', '-') },
    next: [],
  }
}

/** Who usually takes this on, what the first step is, and how to tell that it worked. */
const DO: Record<Check, { who: [string, string]; first: [string, string]; good: [string, string] }> = {
  duties: {
    who: ['ERP team with internal audit', 'ERP-Team mit der Revision'],
    first: ['Check the roles: who may order, book goods receipts, book invoices and release payments?', 'Rollen prüfen: Wer darf bestellen, Wareneingänge buchen, Rechnungen buchen und Zahlungen freigeben?'],
    good: ['no new cases', 'keine neuen Fälle'],
  },
  changed: {
    who: ['Purchasing', 'Einkauf'],
    first: ['Talk to these vendors and update the prices and quantities in the info records.', 'Mit diesen Lieferanten sprechen und Preise und Mengen in den Infosätzen aktualisieren.'],
    good: ['no more rework than average', 'nicht mehr Nacharbeit als im Durchschnitt'],
  },
  early: {
    who: ['Purchasing with the ordering department', 'Einkauf mit dem Fachbereich'],
    first: ['Agree on a framework contract with call-off orders, and that no invoice is accepted without an order number.', 'Rahmenvertrag mit Abrufen vereinbaren, und dass keine Rechnung ohne Bestellnummer angenommen wird.'],
    good: ['every invoice dated after its order', 'jede Rechnung jünger als ihre Bestellung'],
  },
  prepaid: {
    who: ['Accounts payable', 'Kreditorenbuchhaltung'],
    first: ['Release the payment only once the goods receipt is booked; write down agreed prepayments.', 'Zahlung erst nach gebuchtem Wareneingang freigeben; vereinbarte Anzahlungen festhalten.'],
    good: ['no payment before the goods receipt', 'keine Zahlung vor dem Wareneingang'],
  },
}

export function actions(c: Ctx, _: ViewState): Scene | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  const found = levers(items)
  if (!found.length) return null
  const one = found.map((x) => whatIf(items, [x]).back)
  const order = found.map((_, k) => k).sort((a, b) => one[b] - one[a])
  const fixes = order.map((k) => found[k])
  const alone = order.map((k) => one[k])
  const o = whatIf(items, fixes)
  const at = (x: Fix): string => {
    const vendors = x.where.flatMap((w) => (isVendor(w) && !w.not ? w.is : []))
    return vendors.length ? f.list(vendors) : inScope(x.where, lang)
  }
  const today = (x: Fix): Rich => r`${shown(c, x.check, 'share', x.where)}`
  // Every item stands with the change that brings it back on its own; the rest needs several.
  const slot = new Int8Array(items.n).fill(-1)
  const by = fixes.map((x) => cured(items, x))
  for (let i = 0; i < items.n; i++) {
    if (!o.moved[i]) continue
    slot[i] = fixes.length
    for (let k = 0; k < fixes.length; k++) if (by[k][i] && (items.bits[i] & ANY_CHECK) === BIT[fixes[k].check]) slot[i] = k
  }
  const rows = fixes.map((x, k) => ({ id: `plan:${k}`, name: `${k + 1}. ${fixName(c, x).title}`, value: alone[k], text: [recount(f.int(alone[k]), [x])] as Rich, small: [de ? 'Positionen' : 'items'] as Rich }))
  if (o.together > 0) rows.push({ id: 'plan:both', name: de ? 'Erst durch mehrere zusammen' : 'Only by several together', value: o.together, text: [`+${f.int(o.together)}`], small: [de ? 'Positionen' : 'items'] })
  const title = lang === 'de' ? `Maßnahmenplan ${items.source === 'file' ? '' : 'Einkauf'}`.trim() : `Action plan${items.source === 'file' ? '' : ' for purchasing'}`
  const n = f.word(fixes.length)
  const letter: Rich[] = [
    [`${de ? 'Betreff' : 'Subject'}: ${title}`],
    de
      ? r`${fixes.length === 1 ? 'Eine Maßnahme bringt' : `${cap(n)} Maßnahmen bringen`} zusammen ${recount(f.int(o.back), fixes)} von ${shown(c, 'problem', 'count')} Problemfällen in Ordnung (${f.pct(o.back / Math.max(1, o.before), 0)}).`
      : r`${fixes.length === 1 ? 'One change puts' : `${cap(n)} changes together put`} ${recount(f.int(o.back), fixes)} of ${shown(c, 'problem', 'count')} problem items right (${f.pct(o.back / Math.max(1, o.before), 0)}).`,
    ...fixes.map((x, k): Rich => {
      const d = DO[x.check]
      return de
        ? r`${k + 1}. ${fixName(c, x).title} (${at(x)}). Zuständig: ${say(d.who, lang)}. Erster Schritt: ${say(d.first, lang)} Wirkung: ${recount(f.int(alone[k]), [x])} Positionen. Woran man es merkt: ${say(d.good, lang)}, heute ${today(x)}.`
        : r`${k + 1}. ${fixName(c, x).title} (${at(x)}). Owner: ${say(d.who, lang)}. First step: ${say(d.first, lang)} Effect: ${recount(f.int(alone[k]), [x])} items. How to tell: ${say(d.good, lang)}, today ${today(x)}.`
    }),
    [de ? 'Gezählt an den vorhandenen Bestellungen, unter der Annahme, dass jede Maßnahme in jedem Fall wirkt. Keine Prognose und kein Geldbetrag.' : 'Counted on the existing orders, assuming that every change works in every case. Not a forecast and not an amount of money.'],
  ]
  return {
    id: 'actions',
    layout: 'split',
    reads: { steps: [{ kind: 'first' }] },
    question: de ? 'Wie sieht der Maßnahmenplan aus?' : 'What does the action plan look like?',
    headline: de
      ? r`Der Plan: ${n} ${fixes.length === 1 ? 'Maßnahme' : 'Maßnahmen'}, ${f.pct(o.back / Math.max(1, o.before), 0)} weniger Problemfälle.`
      : r`The plan: ${n} ${fixes.length === 1 ? 'change' : 'changes'}, ${f.pct(o.back / Math.max(1, o.before), 0)} fewer problem items.`,
    body: [],
    letter,
    extra: 'plan',
    note: [de ? 'Die Zuständigen sind ein Vorschlag. Was die Maßnahmen kosten, steht nicht in den Daten.' : 'The owners are a suggestion. What the changes cost is not in the data.'],
    picture: barsPicture(c, rows, (i) => slot[i], 'problem'),
    table: {
      file: 'action-plan',
      head: [de ? 'Maßnahme' : 'Change', de ? 'Wo' : 'Where', de ? 'Zuständig' : 'Owner', de ? 'Erster Schritt' : 'First step', de ? 'Positionen' : 'Items', de ? 'Heute' : 'Today', de ? 'Ziel' : 'Goal'],
      rows: fixes.map((x, k) => [[`${k + 1}. ${fixName(c, x).title}`], [cap(at(x))], [say(DO[x.check].who, lang)], [say(DO[x.check].first, lang)], [f.int(alone[k])], [f.pct(rate(share(items, x.check, select(items, x.where))))], [say(DO[x.check].good, lang)]]),
    },
    next: [],
  }
}
