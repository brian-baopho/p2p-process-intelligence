// The views behind "What to do": which vendors to call and what to ask them, and the action plan.

import { fixName, levers } from '../answer/causes.ts'
import { profile } from '../answer/counts.ts'
import { barsPicture, isVendor, linePicture, shown } from '../answer/kit.ts'
import { chip, problemName } from '../answer/lens.ts'
import { write } from '../answer/letters.ts'
import { inScope } from '../answer/phrases.ts'
import type { Ctx, Tap, Tool } from '../answer/types.ts'
import { cap, say } from '../answer/words.ts'
import { ANY_CHECK, BIT, type Check, type Items } from '../data/items.ts'
import { groups, rate, share, shareBy } from '../engine/measure.ts'
import { select, type Filter } from '../engine/select.ts'
import { cured, partly, whatIf, type Fix } from '../engine/whatif.ts'
import { outliers, type Outlier } from '../engine/why.ts'
import { named } from '../text/names.ts'
import { r, recount, type Rich } from '../text/rich.ts'
import type { Scene } from './opening.ts'
import type { Doing, ViewState } from './pages.ts'

/** The items without the one problem a vendor has no part in: who does which step on our side. */
const theirs = (items: Items): Items => (items.checks.some((k) => k !== 'duties') ? { ...items, bits: items.bits.map((b) => b & ~BIT.duties), checks: items.checks.filter((k) => k !== 'duties') } : items)

/** The vendors with the most problem items beyond what their size explains, and the problem that adds most of them. */
export function callList(c: Ctx): (Outlier & { main: Check | null })[] {
  const items = theirs(c.items)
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
  const all = share(theirs(items), 'problem').hit
  const { bits } = theirs(items)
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
    (i) => (bits[i] & ANY_CHECK ? (at.get(g.of[i]) ?? -1) : -1),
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
        ? r`Bei ${three.length === 1 ? 'diesem Lieferanten' : `diesen ${n}`} gibt es ${f.int(gain)} Problemfälle mehr, als ihre Größe erwarten lässt. Insgesamt sind es ${f.int(all)}. Ein Klick auf einen Lieferanten zeigt, was bei ihm auffällt, welche Fragen sich lohnen, und schreibt den Entwurf einer E-Mail.`
        : r`${three.length === 1 ? 'This vendor has' : `These ${n} have`} ${f.int(gain)} more problem items than their size would explain. In total there are ${f.int(all)}. Click a vendor to see what stands out there, which questions are worth asking, and a draft for an email.`,
    ],
    note: [
      de
        ? 'Nicht mitgezählt ist, wenn auf unserer Seite eine Person zwei Aufgaben erledigt hat: Das klärt kein Lieferant. Sortiert danach, wie viele Fälle über dem Durchschnitt liegen, nicht nach dem höchsten Anteil: Sonst stünden winzige Lieferanten oben. Ob der Lieferant die Ursache ist, zeigt erst das Gespräch.'
        : 'Cases where one person on our side did two jobs are not counted: no vendor can settle that. Ordered by how many cases lie above the average, not by the highest share: otherwise tiny vendors would lead. Whether the vendor is the cause only the conversation will show.',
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
const DO: Record<Check, { who: [string, string]; first: [string, string]; good: [string, string]; now: (share: Rich, usual: string) => [Rich, Rich] }> = {
  duties: {
    who: ['ERP team with internal audit', 'ERP-Team mit der Revision'],
    first: ['Check the roles: who may order, book goods receipts, book invoices and release payments?', 'Rollen prüfen: Wer darf bestellen, Wareneingänge buchen, Rechnungen buchen und Zahlungen freigeben?'],
    good: ['no new cases', 'keine neuen Fälle'],
    now: (x) => [r`today it is ${x} of the items`, r`heute sind es ${x} der Positionen`],
  },
  changed: {
    who: ['Purchasing', 'Einkauf'],
    first: ['Talk to these vendors and update the prices and quantities in the info records.', 'Mit diesen Lieferanten sprechen und Preise und Mengen in den Infosätzen aktualisieren.'],
    good: ['no more rework than average', 'nicht mehr Nacharbeit als im Durchschnitt'],
    now: (x, usual) => [r`today ${x} of the items are corrected, the average is ${usual}`, r`heute werden dort ${x} der Positionen korrigiert, im Durchschnitt ${usual}`],
  },
  early: {
    who: ['Purchasing with the ordering department', 'Einkauf mit dem Fachbereich'],
    first: ['Agree on a framework contract with call-off orders, and that no invoice is accepted without an order number.', 'Rahmenvertrag mit Abrufen vereinbaren und Rechnungen ohne Bestellnummer zurückweisen.'],
    good: ['no invoice before its order', 'keine Rechnung vor der Bestellung'],
    now: (x) => [r`today ${x} of them come too early`, r`heute kommen ${x} zu früh`],
  },
  prepaid: {
    who: ['Accounts payable', 'Kreditorenbuchhaltung'],
    first: ['Release the payment only once the goods receipt is booked; write down agreed prepayments.', 'Zahlung erst nach gebuchtem Wareneingang freigeben; vereinbarte Anzahlungen festhalten.'],
    good: ['no payment before the goods receipt', 'keine Zahlung vor dem Wareneingang'],
    now: (x) => [r`today ${x} of them leave too early`, r`heute gehen ${x} zu früh raus`],
  },
}

/** The changes a visitor has left switched on, each as strong as they set it. */
export function chosen(items: Items, { off, own, reach }: Doing): Fix[] {
  const all = [...levers(items).map((x) => ({ x, id: x.check as string })), ...own.map((x, k) => ({ x, id: `own${k}` }))]
  return all.filter(({ id }) => !off.includes(id)).map(({ x }) => partly(items, x, reach / 10))
}

export function actions(c: Ctx, { doing }: ViewState): Scene | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  if (!levers(items).length && !doing.own.length) return null
  const found = chosen(items, doing)
  const question = de ? 'Wie sieht der Maßnahmenplan aus?' : 'What does the action plan look like?'
  if (!found.length)
    return {
      id: 'actions',
      layout: 'split',
      question,
      headline: [de ? 'Der Plan ist leer.' : 'The plan is empty.'],
      body: [[de ? 'Unter „Was helfen würde“ sind alle Maßnahmen ausgeschaltet. Was dort eingeschaltet ist, steht hier.' : 'Every change is switched off under “What would help”. What is switched on there stands here.']],
      picture: linePicture(c, {}),
      next: [],
    }
  const own = new Set(doing.own.map((x) => JSON.stringify([x.check, x.where])))
  const name = (x: Fix) => fixName(c, x, own.has(JSON.stringify([x.check, x.where]))).title
  const one = found.map((x) => whatIf(items, [x]).back)
  const order = found.map((_, k) => k).sort((a, b) => one[b] - one[a])
  const fixes = order.map((k) => found[k])
  const alone = order.map((k) => one[k])
  const o = whatIf(items, fixes)
  const at = (x: Fix): string => {
    const vendors = x.where.flatMap((w) => (isVendor(w) && !w.not ? w.is : []))
    return vendors.length ? f.list(vendors) : c.lens?.length && !x.where.length ? (de ? 'in dieser Auswahl' : 'in this selection') : inScope(x.where, lang)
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
  const rows = fixes.map((x, k) => ({ id: `plan:${k}`, name: `${k + 1}. ${name(x)}`, value: alone[k], text: [recount(f.int(alone[k]), [x])] as Rich, small: [de ? 'Positionen' : 'items'] as Rich }))
  if (o.together > 0) rows.push({ id: 'plan:both', name: de ? 'Erst durch mehrere zusammen' : 'Only by several together', value: o.together, text: [`+${f.int(o.together)}`], small: [de ? 'Positionen' : 'items'] })
  const title = lang === 'de' ? `Maßnahmenplan ${items.source === 'file' ? '' : 'Einkauf'}`.trim() : `Action plan${items.source === 'file' ? '' : ' for purchasing'}`
  const n = de && fixes.length === 1 ? 'eine' : f.word(fixes.length)
  const usual = f.pct(rate(share(items, 'changed')))
  const goal = (x: Fix): Rich => DO[x.check].now(today(x), usual)[de ? 1 : 0]
  const part = c.lens?.length ? f.list(c.lens.map((x) => chip(x, lang))) : ''
  const letter: Rich[] = [
    [`${de ? 'Betreff' : 'Subject'}: ${title}${part && `, ${part}`}`],
    ...(part ? [[de ? `Er gilt nur für diese Auswahl: ${part}, ${f.int(items.n)} Positionen.` : `It covers only this selection: ${part}, ${f.int(items.n)} items.`]] : []),
    de
      ? r`${fixes.length === 1 ? 'Eine Maßnahme bringt' : `${cap(n)} Maßnahmen bringen zusammen`} ${recount(f.int(o.back), fixes)} von ${shown(c, 'problem', 'count')} Problemfällen in Ordnung (${f.pct(o.back / Math.max(1, o.before), 0)}).`
      : r`${fixes.length === 1 ? 'One change puts' : `${cap(n)} changes together put`} ${recount(f.int(o.back), fixes)} of ${shown(c, 'problem', 'count')} problem items right (${f.pct(o.back / Math.max(1, o.before), 0)}).`,
    ...fixes.map((x, k): Rich => {
      const d = DO[x.check]
      return de
        ? r`${k + 1}. ${name(x)} (${at(x)}). Zuständig: ${say(d.who, lang)}. Erster Schritt: ${say(d.first, lang)} Wirkung: ${recount(f.int(alone[k]), [x])} Positionen. Ziel: ${say(d.good, lang)}; ${goal(x)}.`
        : r`${k + 1}. ${name(x)} (${at(x)}). Owner: ${say(d.who, lang)}. First step: ${say(d.first, lang)} Effect: ${recount(f.int(alone[k]), [x])} items. Goal: ${say(d.good, lang)}; ${goal(x)}.`
    }),
    [
      de
        ? `Gezählt an den vorhandenen Bestellungen, unter der Annahme, dass jede Maßnahme ${doing.reach < 10 ? `in ${f.pct(doing.reach / 10, 0)} der Fälle` : 'in jedem Fall'} wirkt. Keine Prognose und kein Geldbetrag.`
        : `Counted on the existing orders, assuming that every change works in ${doing.reach < 10 ? `${f.pct(doing.reach / 10, 0)} of the cases` : 'every case'}. Not a forecast and not an amount of money.`,
    ],
  ]
  return {
    id: 'actions',
    layout: 'split',
    reads: { steps: [{ kind: 'first' }] },
    question,
    headline: de
      ? r`Der Plan: ${n} ${fixes.length === 1 ? 'Maßnahme' : 'Maßnahmen'}, ${f.pct(o.back / Math.max(1, o.before), 0)} weniger Problemfälle.`
      : r`The plan: ${n} ${fixes.length === 1 ? 'change' : 'changes'}, ${f.pct(o.back / Math.max(1, o.before), 0)} fewer problem items.`,
    body: [],
    letter,
    extra: 'plan',
    note: [de ? 'Der Plan folgt den Schaltern unter „Was helfen würde“. Die Zuständigen sind ein Vorschlag. Was die Maßnahmen kosten, steht nicht in den Daten.' : 'The plan follows the switches under “What would help”. The owners are a suggestion. What the changes cost is not in the data.'],
    picture: barsPicture(c, rows, (i) => slot[i], 'problem'),
    table: {
      file: 'action-plan',
      head: [de ? 'Maßnahme' : 'Change', de ? 'Wo' : 'Where', de ? 'Zuständig' : 'Owner', de ? 'Erster Schritt' : 'First step', de ? 'Positionen' : 'Items', de ? 'Heute' : 'Today', de ? 'Ziel' : 'Goal'],
      rows: fixes.map((x, k) => [[`${k + 1}. ${name(x)}`], [cap(at(x))], [say(DO[x.check].who, lang)], [say(DO[x.check].first, lang)], [f.int(alone[k])], [f.pct(rate(share(items, x.check, select(items, x.where))))], [say(DO[x.check].good, lang)]]),
    },
    next: [],
  }
}
