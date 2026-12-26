// The questions the app itself suggests. They are complete sentences that work on their own, and
// a test makes sure that the app understands every one of them without help.

import type { Measure } from '../engine/query.ts'
import type { Filter } from '../engine/select.ts'
import type { Lang } from '../text/format.ts'
import { inScope } from './phrases.ts'
import { cap, GROUP, say, theCases, type Pair } from './words.ts'

type Lead = 'problem' | 'changed' | 'early' | 'duties' | 'prepaid'
/** The check a measure belongs to, for questions about reasons and remedies. */
export const leadOf = (m: Measure): Lead =>
  m === 'changed' || m.startsWith('step:') ? 'changed' : m === 'early' || m === 'prepaid' ? m : m === 'duties' || m.startsWith('rule:') ? 'duties' : 'problem'

/** Suggestions name a vendor or a spend area; "among items without a problem" would only confuse. */
const at = (where: Filter, lang: Lang) => {
  const place = where.filter((x) => !('check' in x) && !('rule' in x) && !('paid' in x))
  return place.length ? ` ${inScope(place, lang)}` : ''
}

const WHY: Record<Lead, (at: string) => Pair> = {
  problem: (x) => [`Why are there so many problems${x}?`, `Warum gibt es${x} so viele Probleme?`],
  changed: (x) => [`Why is there so much rework${x}?`, `Warum gibt es${x} so viel Nacharbeit?`],
  early: (x) => [`Why do so many invoices come before the order${x}?`, `Warum kommen${x} so viele Rechnungen vor der Bestellung?`],
  duties: (x) => [`Why does one person do two jobs${x}?`, `Warum erledigt${x} eine Person zwei Aufgaben?`],
  prepaid: (x) => [`Why are items paid before the goods arrive${x}?`, `Warum wird${x} vor dem Wareneingang bezahlt?`],
}
const FIX: Record<Lead, (at: string) => Pair> = {
  problem: (x) => [`What if there were no problems${x}?`, `Was wäre, wenn es${x} keine Probleme gäbe?`],
  changed: (x) => [`What if there was no rework${x}?`, `Was wäre, wenn es${x} keine Nacharbeit gäbe?`],
  early: (x) => [`What if no invoice came before the order${x}?`, `Was wäre, wenn${x} keine Rechnung vor der Bestellung käme?`],
  duties: (x) => [`What if nobody did two jobs any more${x}?`, `Was wäre, wenn${x} niemand mehr zwei Aufgaben hätte?`],
  prepaid: (x) => [`What if nothing was paid before the goods arrived${x}?`, `Was wäre, wenn${x} nichts mehr vor dem Wareneingang bezahlt würde?`],
}

export const askWhy = (m: Measure, where: Filter, lang: Lang) => say(WHY[leadOf(m)](at(where, lang)), lang)
export const askFix = (m: Measure, where: Filter, lang: Lang) => say(FIX[leadOf(m)](at(where, lang)), lang)
export const askSlow = (where: Filter, lang: Lang) => say([`Why does it take so long${at(where, lang)}?`, `Warum dauert es${at(where, lang)} so lange?`], lang)
export const askAbout = (name: string, by: 'vendor' | 'area', lang: Lang) => say([`How is ${name} doing?`, `Wie läuft es ${by === 'vendor' ? 'bei' : 'in'} ${name}?`], lang)
export const askMail = (name: string, lang: Lang) => say([`Write an email to ${name}`, `Schreib eine E-Mail an ${name}`], lang)

const AVERAGE: Record<Lead, Pair> = {
  problem: ['Which spend areas have more problems than average?', 'Welche Warengruppen haben mehr Probleme als der Durchschnitt?'],
  changed: ['Which spend areas have more rework than average?', 'Welche Warengruppen haben mehr Nacharbeit als der Durchschnitt?'],
  early: ['Which spend areas get more invoices before the order than average?', 'In welchen Warengruppen kommen Rechnungen öfter vor der Bestellung als im Durchschnitt?'],
  duties: ['Which spend areas break segregation of duties more often than average?', 'In welchen Warengruppen fehlt die Funktionstrennung öfter als im Durchschnitt?'],
  prepaid: ['Which spend areas pay before the goods arrive more often than average?', 'In welchen Warengruppen wird öfter als im Durchschnitt vor dem Wareneingang bezahlt?'],
}
export const askAverage = (m: Measure, lang: Lang) => say(AVERAGE[leadOf(m)], lang)

/** "Which vendors have the most reworked items?" */
export const askMost = (m: Measure, by: 'vendor' | 'area', lang: Lang) => {
  return say([`Which ${GROUP[by].many[0]} have the most ${theCases(m, 'en')}?`, `Welche ${GROUP[by].many[1]} haben die meisten ${theCases(m, 'de')}?`], lang)
}
export const askHalf = (m: Measure, by: 'vendor' | 'area', lang: Lang) => {
  return say([`How many ${GROUP[by].many[0]} make up half of the ${theCases(m, 'en')}?`, `Auf wie viele ${GROUP[by].many[1]} entfällt die Hälfte der ${theCases(m, 'de')}?`], lang)
}

export const ASK = {
  biggest: ['What is the biggest problem?', 'Was ist das größte Problem?'],
  first: ['What should we fix first?', 'Was sollten wir zuerst angehen?'],
  who: ['Which vendors cause the most trouble?', 'Welche Lieferanten machen die meisten Probleme?'],
  slowest: ['Which spend area takes the longest?', 'Welche Warengruppe braucht am längsten?'],
  long: ['How long does it take from order to payment?', 'Wie lange dauert es von der Bestellung bis zur Zahlung?'],
  waiting: ['Does waiting longer mean more rework?', 'Führt längeres Warten zu mehr Nacharbeit?'],
  wait: ['Which vendors take the longest to deliver?', 'Welche Lieferanten brauchen am längsten bis zur Lieferung?'],
  trend: ['How did rework develop over the year?', 'Wie hat sich die Nacharbeit über das Jahr entwickelt?'],
  value: ['Which problems affect the most order value?', 'Welche Probleme betreffen den größten Teil des Bestellwerts?'],
  summary: ['Write a short summary for the CFO', 'Schreib eine kurze Zusammenfassung für die Geschäftsführung'],
  simple: ['Explain it so that a ten-year-old understands it', 'Erklär es so, dass es ein zehnjähriges Kind versteht'],
  who_made: ['Who built this?', 'Wer hat das gebaut?'],
  how_made: ['How was this app built?', 'Womit wurde die App gebaut?'],
  source: ['Where does the data come from?', 'Woher kommen die Daten?'],
  euros: ['Are the amounts in euros?', 'Sind die Beträge in Euro?'],
  numbers: ['Does the AI make up numbers?', 'Erfindet die KI Zahlen?'],
  privacy: ['What happens to my question?', 'Was passiert mit meiner Frage?'],
  own: ['How can I use my own data?', 'Wie nutze ich eigene Daten?'],
  upload: ['Is my file uploaded somewhere?', 'Wird meine Datei irgendwo hochgeladen?'],
  order: ['What is the difference between an order and an item?', 'Was ist der Unterschied zwischen Bestellung und Position?'],
  duties: ['What does segregation of duties mean?', 'Was bedeutet Funktionstrennung?'],
  kinds: ['What is changed most often?', 'Was wird am häufigsten geändert?'],
  path: ['Which path do most items take?', 'Welchen Weg nehmen die meisten Positionen?'],
  together: ['Which problems come together?', 'Welche Probleme treten zusammen auf?'],
  automatic: ['Which steps are automated?', 'Welche Schritte laufen automatisch?'],
  surprise: ['What stands out most in this data?', 'Was fällt in diesen Daten am meisten auf?'],
} satisfies Record<string, Pair>
export const asks = (lang: Lang, ...keys: (keyof typeof ASK)[]) => keys.map((k) => say(ASK[k] as Pair, lang))

/** Questions only the language model can answer. Another one shows up on every page. */
export const OPEN: Pair[] = [
  ['Would you trust this process?', 'Würden Sie diesem Prozess vertrauen?'],
  ['What would you ask the head of purchasing?', 'Was würden Sie die Einkaufsleitung fragen?'],
  ['Tell it like a football commentator', 'Erzähl das wie ein Fußballkommentator'],
]
export const openQuestion = (lang: Lang, page: string) => say(OPEN[[...page].reduce((n, ch) => n + ch.charCodeAt(0), 0) % OPEN.length], lang)

export { cap }
