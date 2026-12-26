// The words of "your own file": what each column means, what a file cannot show, and what went
// wrong with it.

import type { Field, FileError, FileKind, Note, Question } from '../file/contract.ts'
import { format, type Lang } from './format.ts'

type Pair = [string, string]
const pick = (p: Pair, lang: Lang) => p[lang === 'de' ? 1 : 0]

const FIELDS: Record<Field, Pair> = {
  order: ['order number', 'Bestellnummer'],
  item: ['item number', 'Positionsnummer'],
  vendor: ['vendor', 'Lieferant'],
  area: ['spend area', 'Warengruppe'],
  flow: ['type of invoice check', 'Art der Rechnungsprüfung'],
  type: ['item type', 'Positionstyp'],
  value: ['order value', 'Bestellwert'],
  activity: ['step', 'Schritt'],
  time: ['time of the step', 'Zeitpunkt des Schritts'],
  user: ['person who did the step', 'Person hinter dem Schritt'],
  ordered: ['order date', 'Bestelldatum'],
  goods: ['goods receipt', 'Wareneingang'],
  bill: ['date on the invoice', 'Datum auf der Rechnung'],
  booked: ['day the invoice was booked', 'Buchungstag der Rechnung'],
  paid: ['payment date', 'Zahlungsdatum'],
  changes: ['changes to the order', 'Änderungen an der Bestellung'],
  orderedBy: ['person who ordered', 'bestellt von'],
  approvedBy: ['person who approved', 'freigegeben von'],
  receivedBy: ['person who took the goods', 'Ware angenommen von'],
  bookedBy: ['person who booked the invoice', 'Rechnung gebucht von'],
  paidBy: ['person who cleared the invoice', 'Rechnung ausgeglichen von'],
  category: ['kind of booking', 'Vorgangsart'],
  movement: ['movement type', 'Bewegungsart'],
  sign: ['debit or credit', 'Soll oder Haben'],
  posted: ['posting date', 'Buchungsdatum'],
  document: ['document date', 'Belegdatum'],
  entered: ['entry date', 'Erfassungsdatum'],
}
export const fieldName = (f: string, lang: Lang): string => (f in FIELDS ? pick(FIELDS[f as Field], lang) : f)

export const KINDS: Record<FileKind, { title: Pair; row: Pair }> = {
  log: { title: ['Event log', 'Ereignisprotokoll'], row: ['one step of an item', 'ein Schritt einer Position'] },
  items: { title: ['Order list', 'Bestellliste'], row: ['one order item with its dates', 'eine Bestellposition mit ihren Datumsangaben'] },
  history: { title: ['SAP order history (EKBE)', 'SAP-Bestellentwicklung (EKBE)'], row: ['one booking: goods receipt, invoice, credit', 'eine Buchung: Wareneingang, Rechnung, Gutschrift'] },
}
export const kindName = (k: FileKind, lang: Lang) => pick(KINDS[k].title, lang)

/** The question itself and what each answer stands for. */
export function askColumn(q: Question, lang: Lang): { ask: string; options: { value: string; label: string; small: string }[] } {
  const de = lang === 'de'
  const f = format[lang]
  if (q.about === 'dateOrder') {
    return {
      ask: de ? `Welcher Tag ist mit ${q.options[0].samples[0]} gemeint?` : `Which day does ${q.options[0].samples[0]} stand for?`,
      options: q.options.map((o) => ({ value: o.value, label: f.date(Date.parse(o.label)), small: '' })),
    }
  }
  if (q.about === 'kind') {
    return {
      ask: de ? 'Was steht in einer Zeile?' : 'What is in one row?',
      options: q.options.map((o) => ({ value: o.value, label: pick(KINDS[o.value as FileKind].row, lang), small: '' })),
    }
  }
  const name = pick(FIELDS[q.about], lang)
  return {
    ask: de ? `Welche Spalte steht für: ${name}?` : `Which column is the ${name}?`,
    options: q.options.map((o) => ({ value: o.value, label: o.value === '' ? (de ? 'Steht nicht in der Datei' : 'Not in this file') : o.label, small: o.samples.join(', ') })),
  }
}

/** One sentence per note; what the file cannot show comes with the place to find it. */
export function noteText(n: Note, checks: readonly string[], lang: Lang): string {
  const de = lang === 'de'
  const f = format[lang]
  const some = n.n !== undefined && n.total !== undefined && n.n < n.total
  const of = some ? (de ? `${f.int(n.n!)} von ${f.int(n.total!)} Positionen` : `${f.int(n.n!)} of ${f.int(n.total!)} items`) : ''
  const at = n.table ? (de ? ` In SAP steht das in der Tabelle ${n.table}.` : ` In SAP this is in table ${n.table}.`) : ''
  switch (n.code) {
    case 'noOrderDate':
      return (some ? (de ? `Bei ${of} fehlt das Bestelldatum.` : `${of} have no order date.`) : de ? 'Ohne Bestelldatum lässt sich nicht sagen, ob eine Rechnung vor der Bestellung kam und wie lange alles dauert.' : 'Without order dates nobody can say whether an invoice came before the order, or how long things take.') + at
    case 'noGoods':
      return (de ? 'Ohne Wareneingang lässt sich nicht prüfen, ob vor der Lieferung bezahlt wurde.' : 'Without goods receipts the app cannot check whether something was paid before it arrived.') + at
    case 'noInvoiceDate':
      return (n.detail === 'booked' ? (de ? 'Das Datum auf der Rechnung fehlt. An seine Stelle tritt der Tag, an dem sie gebucht wurde; Rechnungen vor der Bestellung werden so eher übersehen.' : 'The date on the invoice is missing. The day it was booked stands in for it, so invoices before the order are more likely to be missed than invented.') : de ? 'Ohne Rechnungsdatum lässt sich nicht sagen, ob eine Rechnung vor der Bestellung kam.' : 'Without invoice dates nobody can say whether an invoice came before the order.') + at
    case 'noPayment':
      return (de ? 'Zahlungen stehen nicht in der Datei. Zahlungen vor dem Wareneingang und die Zeit bis zur Zahlung fehlen deshalb.' : 'The file has no payments, so early payments and the time until payment are missing.') + at
    case 'noUsers':
      return (de ? 'Wer die Schritte erledigt hat, steht nicht in der Datei. Die Funktionstrennung lässt sich deshalb nicht prüfen.' : 'The file does not say who did the steps, so segregation of duties cannot be checked.') + at
    case 'noChanges':
      return (
        (checks.includes('changed')
          ? de
            ? 'Änderungen an Bestellungen stehen nicht in der Datei. Als Nacharbeit zählen deshalb nur stornierte Wareneingänge und Rechnungen.'
            : 'Changes to orders are not in the file. Only cancelled receipts and invoices count as rework.'
          : de
            ? 'Änderungen an Bestellungen stehen nicht in der Datei. Nacharbeit ist deshalb nicht zu erkennen.'
            : 'Changes to orders are not in the file, so rework cannot be seen.') + at
      )
    case 'noVendor':
      return de ? 'Es gibt keine Spalte mit Lieferanten.' : 'There is no column with vendors.'
    case 'noArea':
      return de ? 'Es gibt keine Spalte mit Warengruppen.' : 'There is no column with spend areas.'
    case 'badRows':
      return de ? `${f.int(n.n ?? 0)} von ${f.int(n.total ?? 0)} Zeilen haben keine Nummer oder kein lesbares Datum und zählen nicht mit.` : `${f.int(n.n ?? 0)} of ${f.int(n.total ?? 0)} rows have no number or no readable date and do not count.`
    case 'oddDates':
      return de ? `${f.int(n.n ?? 0)} von ${f.int(n.total ?? 0)} Positionen haben Datumsangaben weit außerhalb aller anderen und zählen nicht mit.` : `${f.int(n.n ?? 0)} of ${f.int(n.total ?? 0)} items have dates far away from all others and do not count.`
    case 'sampled':
      return de ? `Die Datei ist sehr groß. Gelesen wurden die ersten ${f.int(n.n ?? 0)} Zeilen.` : `The file is very large. The first ${f.int(n.n ?? 0)} rows were read.`
    case 'joined':
      return de ? `${f.int(n.n ?? 0)} von ${f.int(n.total ?? 0)} Tabellen wurden zusammengeführt.` : `${f.int(n.n ?? 0)} of ${f.int(n.total ?? 0)} tables were put together.`
  }
}

const FORMATS: Record<string, Pair> = {
  pdf: ['This is a PDF. The app needs the table itself, as Excel (.xlsx) or CSV.', 'Das ist ein PDF. Die App braucht die Tabelle selbst, als Excel (.xlsx) oder CSV.'],
  xls: ['This is the old Excel format. Please save the file as .xlsx or CSV and try again.', 'Das ist das alte Excel-Format. Bitte speichern Sie die Datei als .xlsx oder CSV und versuchen Sie es noch einmal.'],
  locked: ['The file is protected with a password. Please save a copy without one.', 'Die Datei ist mit einem Passwort geschützt. Bitte speichern Sie eine Kopie ohne Passwort.'],
  broken: ['The file is damaged and cannot be read. Please export it again.', 'Die Datei ist beschädigt und lässt sich nicht lesen. Bitte exportieren Sie sie noch einmal.'],
}

/** noChecks: the file was read, but nothing in it can be checked with the columns the app found. */
export type Trouble = { code: FileError['code'] | 'noChecks' | 'unknown'; detail: string }

export function errorText(e: Trouble, lang: Lang): string {
  const text: Record<string, Pair> = {
    empty: ['The file is empty.', 'Die Datei ist leer.'],
    tooLarge: ['The file is too large for a browser. Please export fewer months or fewer columns.', 'Die Datei ist zu groß für den Browser. Bitte exportieren Sie weniger Monate oder weniger Spalten.'],
    noTable: ['There is no table in this file. The first row should hold the column titles.', 'In dieser Datei ist keine Tabelle zu finden. In der ersten Zeile sollten die Spaltentitel stehen.'],
    noDates: ['No column holds dates, and without dates there is no process to follow.', 'Keine Spalte enthält Datumsangaben, und ohne Datum gibt es keinen Ablauf, dem man folgen könnte.'],
    noItems: ['No order items could be found with these columns.', 'Mit diesen Spalten ließen sich keine Bestellpositionen finden.'],
    noChecks: ['The app cannot tell which columns hold the goods receipt, the invoice and the payment. Please choose them here.', 'Die App erkennt nicht, in welchen Spalten Wareneingang, Rechnung und Zahlung stehen. Bitte wählen Sie sie hier aus.'],
    unknown: ['The file could not be read. Excel (.xlsx) and CSV work best.', 'Die Datei konnte nicht gelesen werden. Am besten klappt es mit Excel (.xlsx) oder CSV.'],
  }
  if (e.code === 'format') return pick(FORMATS[e.detail] ?? ['This kind of file does not work here. Please save the table as Excel (.xlsx) or CSV.', 'Diese Art von Datei funktioniert hier nicht. Bitte speichern Sie die Tabelle als Excel (.xlsx) oder CSV.'], lang)
  return pick(text[e.code] ?? text.unknown, lang)
}

/** Cut out of the public log by src/p2p/samples.py. */
export const SAMPLES: { file: string; kind: FileKind; text: Pair }[] = [
  { file: 'bestellungen.xlsx', kind: 'items', text: ['One row per item, with its dates. The sample is an Excel file with German titles.', 'Eine Zeile pro Position, mit ihren Datumsangaben. Das Beispiel ist eine Excel-Datei.'] },
  { file: 'event-log.csv', kind: 'log', text: ['One row per step: what happened to which item, and when. The sample is a CSV file.', 'Eine Zeile pro Schritt: was mit welcher Position wann passiert ist. Das Beispiel ist eine CSV-Datei mit englischen Titeln.'] },
  { file: 'sap-ekbe.xlsx', kind: 'history', text: ['Goods receipts and invoices as SAP lists them, alone or together with EKKO and EKPO.', 'Wareneingänge und Rechnungen, wie SAP sie auflistet, allein oder zusammen mit EKKO und EKPO.'] },
]

/** Which columns matter for which kind of file, in the order a person would look for them. */
export const COLUMNS: Record<FileKind, Field[]> = {
  log: ['order', 'item', 'activity', 'time', 'user', 'vendor', 'area', 'flow', 'value'],
  items: ['order', 'item', 'ordered', 'goods', 'bill', 'booked', 'paid', 'changes', 'vendor', 'area', 'flow', 'type', 'value', 'orderedBy', 'approvedBy', 'receivedBy', 'bookedBy', 'paidBy'],
  history: ['order', 'item', 'category', 'movement', 'sign', 'posted', 'document', 'entered', 'user', 'ordered', 'orderedBy', 'vendor', 'area', 'value'],
}

/** What the file leaves out, for one short sentence under the headline. */
export function gapsText(notes: Note[], lang: Lang): string {
  const de = lang === 'de'
  const names: Partial<Record<Note['code'], Pair>> = {
    noOrderDate: ['order dates', 'Bestelldatum'],
    noGoods: ['goods receipts', 'Wareneingänge'],
    noInvoiceDate: ['invoice dates', 'Rechnungsdatum'],
    noPayment: ['payments', 'Zahlungen'],
    noUsers: ['who did what', 'Angaben, wer was erledigt hat'],
    noChanges: ['changes to orders', 'Änderungen an Bestellungen'],
  }
  const missing = notes.filter((n) => names[n.code] && n.n === undefined && n.detail !== 'booked').map((n) => pick(names[n.code]!, lang))
  if (!missing.length) return ''
  return de ? `Nicht in der Datei: ${format.de.list(missing)}.` : `Not in the file: ${format.en.list(missing)}.`
}
