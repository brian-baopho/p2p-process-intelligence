// What things are called, in both languages. The data keeps its original names; this file adds
// the words a buyer would use for them.

import type { DimensionId } from '../data/items.ts'
import type { GroupId, SpanId } from '../engine/measure.ts'
import type { Measure } from '../engine/query.ts'
import type { Lang } from '../text/format.ts'

/** [English, German] */
export type Pair = [string, string]
export const say = (p: Pair, lang: Lang) => p[lang === 'de' ? 1 : 0]

// ---- Steps in the log

interface StepWords {
  /** What happened, for one item's history. */
  event: Pair
  /** "a price change" */
  one: Pair
  /** "price changes" */
  many: Pair
}

const step = (e1: string, e2: string, o1: string, o2: string, m1: string, m2: string): StepWords => ({ event: [e1, e2], one: [o1, o2], many: [m1, m2] })

export const STEPS: Record<string, StepWords> = {
  'Create Purchase Requisition Item': step('Need reported', 'Bedarf gemeldet', 'a purchase requisition', 'eine Bestellanforderung', 'purchase requisitions', 'Bestellanforderungen'),
  'Release Purchase Requisition': step('Need approved', 'Bedarf freigegeben', 'an approved requisition', 'eine freigegebene Bestellanforderung', 'approved requisitions', 'freigegebene Bestellanforderungen'),
  'SRM: Created': step('Shopping cart created', 'Einkaufswagen angelegt', 'a shopping cart', 'einen Einkaufswagen', 'shopping carts', 'Einkaufswagen'),
  'SRM: Complete': step('Shopping cart completed', 'Einkaufswagen abgeschlossen', 'a completed cart', 'einen abgeschlossenen Einkaufswagen', 'completed carts', 'abgeschlossene Einkaufswagen'),
  'SRM: Awaiting Approval': step('Shopping cart waits for approval', 'Einkaufswagen wartet auf Freigabe', 'a cart waiting for approval', 'einen Einkaufswagen in Freigabe', 'carts waiting for approval', 'Einkaufswagen in Freigabe'),
  'SRM: Held': step('Shopping cart put on hold', 'Einkaufswagen angehalten', 'a cart on hold', 'einen angehaltenen Einkaufswagen', 'carts on hold', 'angehaltene Einkaufswagen'),
  'SRM: Incomplete': step('Shopping cart incomplete', 'Einkaufswagen unvollständig', 'an incomplete cart', 'einen unvollständigen Einkaufswagen', 'incomplete carts', 'unvollständige Einkaufswagen'),
  'SRM: Document Completed': step('Cart document completed', 'Beleg zum Einkaufswagen fertig', 'a completed cart document', 'einen fertigen Einkaufswagen-Beleg', 'completed cart documents', 'fertige Einkaufswagen-Belege'),
  'SRM: In Transfer to Execution Syst.': step('Cart sent to the ordering system', 'Einkaufswagen an das Bestellsystem übergeben', 'a cart in transfer', 'einen Einkaufswagen in Übertragung', 'carts in transfer', 'Einkaufswagen in Übertragung'),
  'SRM: Ordered': step('Cart turned into an order', 'Aus dem Einkaufswagen wird eine Bestellung', 'an ordered cart', 'einen bestellten Einkaufswagen', 'ordered carts', 'bestellte Einkaufswagen'),
  'SRM: Change was Transmitted': step('Cart change sent on', 'Änderung am Einkaufswagen übertragen', 'a cart change', 'eine Änderung am Einkaufswagen', 'cart changes', 'Änderungen am Einkaufswagen'),
  'SRM: Transaction Completed': step('Cart transaction completed', 'Vorgang zum Einkaufswagen beendet', 'a completed cart transaction', 'einen beendeten Einkaufswagen-Vorgang', 'completed cart transactions', 'beendete Einkaufswagen-Vorgänge'),
  'SRM: Transfer Failed (E.Sys.)': step('Cart transfer failed', 'Übertragung des Einkaufswagens fehlgeschlagen', 'a failed cart transfer', 'eine fehlgeschlagene Übertragung', 'failed cart transfers', 'fehlgeschlagene Übertragungen'),
  'SRM: Deleted': step('Shopping cart deleted', 'Einkaufswagen gelöscht', 'a deleted cart', 'einen gelöschten Einkaufswagen', 'deleted carts', 'gelöschte Einkaufswagen'),
  'Create Purchase Order Item': step('Ordered', 'Bestellt', 'an order', 'eine Bestellung', 'orders', 'Bestellungen'),
  'Release Purchase Order': step('Order approved', 'Bestellung freigegeben', 'an approval', 'eine Freigabe', 'order approvals', 'Bestellfreigaben'),
  'Receive Order Confirmation': step('Vendor confirmed the order', 'Bestellung vom Lieferanten bestätigt', 'an order confirmation', 'eine Auftragsbestätigung', 'order confirmations', 'Auftragsbestätigungen'),
  'Update Order Confirmation': step('Order confirmation changed', 'Auftragsbestätigung geändert', 'a changed confirmation', 'eine geänderte Auftragsbestätigung', 'changed confirmations', 'geänderte Auftragsbestätigungen'),
  'Change Quantity': step('Quantity changed', 'Menge geändert', 'a quantity change', 'eine Mengenänderung', 'quantity changes', 'Mengenänderungen'),
  'Change Price': step('Price changed', 'Preis geändert', 'a price change', 'eine Preisänderung', 'price changes', 'Preisänderungen'),
  'Change Approval for Purchase Order': step('Order approval changed', 'Freigabe der Bestellung geändert', 'a changed approval', 'eine geänderte Freigabe', 'changed approvals', 'geänderte Freigaben'),
  'Change Delivery Indicator': step('Delivery flag changed', 'Endlieferungskennzeichen geändert', 'a changed delivery flag', 'ein geändertes Endlieferungskennzeichen', 'changed delivery flags', 'geänderte Endlieferungskennzeichen'),
  'Change Storage Location': step('Storage location changed', 'Lagerort geändert', 'a new storage location', 'einen geänderten Lagerort', 'storage location changes', 'Lagerortänderungen'),
  'Change Currency': step('Currency changed', 'Währung geändert', 'a currency change', 'eine Währungsänderung', 'currency changes', 'Währungsänderungen'),
  'Change Vendor': step('Vendor changed', 'Lieferant geändert', 'a vendor change', 'einen Lieferantenwechsel', 'vendor changes', 'Lieferantenwechsel'),
  'Change payment term': step('Payment term changed', 'Zahlungsbedingung geändert', 'a changed payment term', 'eine geänderte Zahlungsbedingung', 'changed payment terms', 'geänderte Zahlungsbedingungen'),
  'Change Final Invoice Indicator': step('Final invoice flag changed', 'Endrechnungskennzeichen geändert', 'a changed final invoice flag', 'ein geändertes Endrechnungskennzeichen', 'changed final invoice flags', 'geänderte Endrechnungskennzeichen'),
  'Change Rejection Indicator': step('Rejection flag changed', 'Ablehnungskennzeichen geändert', 'a changed rejection flag', 'ein geändertes Ablehnungskennzeichen', 'changed rejection flags', 'geänderte Ablehnungskennzeichen'),
  'Block Purchase Order Item': step('Order item blocked', 'Bestellposition gesperrt', 'an order block', 'eine Bestellsperre', 'order blocks', 'Bestellsperren'),
  'Reactivate Purchase Order Item': step('Order item reactivated', 'Bestellposition reaktiviert', 'a reactivated order item', 'eine reaktivierte Bestellposition', 'reactivated order items', 'reaktivierte Bestellpositionen'),
  'Delete Purchase Order Item': step('Order item deleted', 'Bestellposition gelöscht', 'a deletion', 'eine Löschung', 'deletions', 'Löschungen'),
  'Record Goods Receipt': step('Goods received', 'Wareneingang gebucht', 'a goods receipt', 'einen Wareneingang', 'goods receipts', 'Wareneingänge'),
  'Record Service Entry Sheet': step('Service recorded', 'Leistung erfasst', 'a service entry sheet', 'ein Leistungserfassungsblatt', 'service entry sheets', 'Leistungserfassungsblätter'),
  'Cancel Goods Receipt': step('Goods receipt cancelled', 'Wareneingang storniert', 'a cancelled goods receipt', 'einen stornierten Wareneingang', 'cancelled goods receipts', 'stornierte Wareneingänge'),
  'Vendor creates invoice': step('Vendor dates the invoice', 'Rechnungsdatum des Lieferanten', 'an invoice from the vendor', 'eine Rechnung des Lieferanten', 'vendor invoices', 'Lieferantenrechnungen'),
  'Record Invoice Receipt': step('Invoice booked', 'Rechnung gebucht', 'a booked invoice', 'eine gebuchte Rechnung', 'booked invoices', 'gebuchte Rechnungen'),
  'Record Subsequent Invoice': step('Follow-up invoice booked', 'Nachbelastung gebucht', 'a follow-up invoice', 'eine Nachbelastung', 'follow-up invoices', 'Nachbelastungen'),
  'Vendor creates debit memo': step('Vendor corrects the invoice', 'Rechnung vom Lieferanten korrigiert', 'a vendor correction', 'eine Rechnungskorrektur des Lieferanten', 'vendor corrections', 'Rechnungskorrekturen des Lieferanten'),
  'Cancel Invoice Receipt': step('Invoice cancelled', 'Rechnung storniert', 'a cancelled invoice', 'eine stornierte Rechnung', 'cancelled invoices', 'stornierte Rechnungen'),
  'Cancel Subsequent Invoice': step('Follow-up invoice cancelled', 'Nachbelastung storniert', 'a cancelled follow-up invoice', 'eine stornierte Nachbelastung', 'cancelled follow-up invoices', 'stornierte Nachbelastungen'),
  'Set Payment Block': step('Payment blocked', 'Zahlung gesperrt', 'a new payment block', 'eine neue Zahlsperre', 'new payment blocks', 'neue Zahlsperren'),
  'Remove Payment Block': step('Payment block lifted', 'Zahlsperre aufgehoben', 'a payment block', 'eine Zahlsperre', 'payment blocks', 'Zahlsperren'),
  'Clear Invoice': step('Invoice paid', 'Rechnung bezahlt', 'a payment', 'eine Zahlung', 'payments', 'Zahlungen'),
  // Only in a visitor's file: names from file/steps.ts for tables that name no steps themselves.
  'Change Purchase Order Item': step('Order changed', 'Bestellung geändert', 'a change of the order', 'eine Änderung der Bestellung', 'changes of the order', 'Änderungen der Bestellung'),
  'Credit Memo or Cancelled Invoice': step('Credit memo or cancelled invoice', 'Gutschrift oder Rechnungsstorno', 'a credit memo or cancelled invoice', 'eine Gutschrift oder stornierte Rechnung', 'credit memos or cancelled invoices', 'Gutschriften oder stornierte Rechnungen'),
  'Down Payment': step('Down payment', 'Anzahlung', 'a down payment', 'eine Anzahlung', 'down payments', 'Anzahlungen'),
}
/** "goods receipts" after "with", "Wareneingängen" after "mit". */
export const withMany = (step: string, lang: Lang): string => {
  const many = say(stepWords(step).many, lang)
  return lang === 'de' ? many.replace(/^([a-zäöü]+)e /, '$1en ').replace(/(?<=[elr])$/, 'n') : many
}
/** "einen stornierten Wareneingang" after "mit": "einem stornierten Wareneingang". */
export const withOne = (one: string): string =>
  one
    .replace(/^einen /, 'einem ')
    .replace(/^den /, 'dem ')
    .replace(/^ein ([a-zäöüß]+)es /, 'einem $1en ')
    .replace(/^ein /, 'einem ')
    .replace(/^eine ([a-zäöüß]+)e /, 'einer $1en ')
    .replace(/^eine /, 'einer ')

/** Where "had a deletion" would be no way to put it. */
const STEP_DID: Record<string, { did: Pair; at?: true; cases?: Pair }> = {
  'Change Price': { did: ['had a price change', 'wurde der Preis geändert'], at: true },
  'Change Quantity': { did: ['had a quantity change', 'wurde die Menge geändert'], at: true },
  'Delete Purchase Order Item': { did: ['were deleted', 'wurden gelöscht'], cases: ['deleted items', 'gelöschte Positionen'] },
}
const plainStep = (name: string): StepWords => ({ event: [name, name], one: [`the step "${name}"`, `den Schritt „${name}“`], many: [`"${name}"`, `„${name}“`] })
export const stepWords = (name: string): StepWords => (Object.hasOwn(STEPS, name) ? STEPS[name] : plainStep(name))

// ---- Groups

export const GROUP: Record<GroupId | 'step' | 'check' | 'rule', { one: Pair; many: Pair }> = {
  vendor: { one: ['vendor', 'Lieferant'], many: ['vendors', 'Lieferanten'] },
  area: { one: ['spend area', 'Warengruppe'], many: ['spend areas', 'Warengruppen'] },
  subarea: { one: ['sub area', 'Untergruppe'], many: ['sub areas', 'Untergruppen'] },
  type: { one: ['item type', 'Positionstyp'], many: ['item types', 'Positionstypen'] },
  flow: { one: ['type of invoice check', 'Art der Rechnungsprüfung'], many: ['types of invoice check', 'Arten der Rechnungsprüfung'] },
  document: { one: ['order type', 'Bestellart'], many: ['order types', 'Bestellarten'] },
  company: { one: ['company', 'Gesellschaft'], many: ['companies', 'Gesellschaften'] },
  class: { one: ['vendor class', 'Lieferantenklasse'], many: ['vendor classes', 'Lieferantenklassen'] },
  month: { one: ['month', 'Monat'], many: ['months', 'Monate'] },
  weekday: { one: ['weekday', 'Wochentag'], many: ['weekdays', 'Wochentage'] },
  payday: { one: ['weekday', 'Wochentag'], many: ['weekdays', 'Wochentage'] },
  paymonth: { one: ['month of payment', 'Zahlungsmonat'], many: ['months of payment', 'Zahlungsmonate'] },
  wait: { one: ['waiting time', 'Wartezeit'], many: ['waiting times', 'Wartezeiten'] },
  path: { one: ['path', 'Prozessvariante'], many: ['paths', 'Prozessvarianten'] },
  step: { one: ['kind of change', 'Art der Änderung'], many: ['kinds of change', 'Arten der Änderung'] },
  check: { one: ['problem', 'Problem'], many: ['problems', 'Probleme'] },
  rule: { one: ['rule', 'Regel'], many: ['rules', 'Regeln'] },
}

const FEMININE = new Set<keyof typeof GROUP>(['area', 'subarea', 'flow', 'document', 'company', 'class', 'wait', 'path', 'step', 'rule'])
/** "ein Lieferant", "eine Warengruppe": the ending that German needs for one group. */
export const eine = (by: keyof typeof GROUP) => (FEMININE.has(by) ? 'e' : '')

/** How "Packaging items" is said for values that are not simply a name. */
const VALUES: Partial<Record<DimensionId, Record<string, Pair>>> = {
  area: {
    '': ['no spend area', 'ohne Warengruppe'],
    'Spend Area Unidentified': ['unidentified area', 'nicht zugeordnet'],
  },
  subarea: { '': ['no sub area', 'ohne Untergruppe'] },
  type: {
    Standard: ['standard', 'Normal'],
    Consignment: ['consignment', 'Konsignation'],
    Service: ['services', 'Dienstleistung'],
    'Third-party': ['third-party (direct delivery)', 'Strecke (Direktlieferung)'],
    Subcontracting: ['subcontracting', 'Lohnbearbeitung'],
    Limit: ['limit', 'Limit'],
  },
  flow: {
    '3-way, invoice before GR': ['3-way match, invoice may be booked first', '3-Wege-Abgleich, Rechnung vorab erlaubt'],
    '3-way, invoice after GR': ['3-way match, invoice only after the goods', '3-Wege-Abgleich, Rechnung erst nach Wareneingang'],
    '2-way': ['2-way match, no goods receipt', '2-Wege-Abgleich, ohne Wareneingang'],
    Consignment: ['consignment', 'Konsignation'],
  },
  document: {
    'Standard PO': ['standard order', 'Normalbestellung'],
    'Framework order': ['framework order', 'Rahmenbestellung'],
    'EC Purchase order': ['shopping cart order', 'Bestellung aus dem Einkaufswagen'],
  },
  class: { A: ['A vendors', 'A-Lieferanten'], B: ['B vendors', 'B-Lieferanten'], C: ['C vendors', 'C-Lieferanten'] },
}
const WEEKDAYS: Record<string, Pair> = {
  mon: ['Monday', 'Montag'],
  tue: ['Tuesday', 'Dienstag'],
  wed: ['Wednesday', 'Mittwoch'],
  thu: ['Thursday', 'Donnerstag'],
  fri: ['Friday', 'Freitag'],
  sat: ['Saturday', 'Samstag'],
  sun: ['Sunday', 'Sonntag'],
}

/** The name of one group, ready to stand alone. */
export function valueName(by: DimensionId | 'weekday', name: string, lang: Lang): string {
  if (by === 'weekday') return say(WEEKDAYS[name] ?? [name, name], lang)
  const special = VALUES[by]?.[name]
  return special ? say(special, lang) : name
}

// ---- Measures

export interface MeasureWords {
  /** Stands alone as a title: "Rework rate". */
  title: Pair
  /** Follows the items: "… had to be reworked". The German one starts with its verb. */
  did: Pair
  /** German says some things about the items, not of them: "bei 9.473 Positionen hat eine Person …". */
  at?: true
  /** The cases in the plural: "reworked items". */
  cases: Pair
  /** As the subject of a sentence, without an article: "rework". */
  topic: Pair
  /** What a share is measured against: "of all items". */
  of: Pair
  /** One or two sentences that define it. */
  means: Pair
}

const M: Record<string, MeasureWords> = {
  items: {
    title: ['Items', 'Bestellpositionen'],
    did: ['were ordered', 'wurden bestellt'],
    cases: ['items', 'Positionen'],
    topic: ['the number of items', 'die Zahl der Positionen'],
    of: ['of all items', 'aller Positionen'],
    means: ['One item is one line of a purchase order: one article or one service.', 'Eine Position ist eine Zeile einer Bestellung: ein Artikel oder eine Leistung.'],
  },
  problem: {
    title: ['Items out of line', 'Positionen mit Problemen'],
    did: ['had at least one problem', 'hatten mindestens ein Problem'],
    cases: ['items with a problem', 'Positionen mit Problemen'],
    topic: ['the share of items with a problem', 'der Anteil der Positionen mit Problemen'],
    of: ['of all items', 'aller Positionen'],
    means: [
      'The item has at least one of four problems. It was reworked, the invoice is older than the order, it was paid before the goods arrived, or one person did two jobs that belong in different hands.',
      'Die Position hat mindestens eines von vier Problemen. Sie wurde nachgearbeitet, die Rechnung ist älter als die Bestellung, sie wurde vor dem Wareneingang bezahlt oder eine Person hat zwei Aufgaben erledigt, die in verschiedene Hände gehören.',
    ],
  },
  changed: {
    title: ['Rework rate', 'Nacharbeitsquote'],
    did: ['had to be reworked', 'mussten nachgearbeitet werden'],
    cases: ['reworked items', 'nachgearbeitete Positionen'],
    topic: ['rework', 'Nacharbeit'],
    of: ['of all items', 'aller Positionen'],
    means: [
      'Rework: at least one step changes, cancels or repeats earlier work. For example the quantity or price was changed after ordering, the order item was deleted, a goods receipt or an invoice was cancelled, or the vendor had to correct the invoice.',
      'Nacharbeit: Mindestens ein Schritt ändert, storniert oder wiederholt frühere Arbeit. Zum Beispiel wurden Menge oder Preis nach der Bestellung geändert, die Position wurde gelöscht, ein Wareneingang oder eine Rechnung wurde storniert oder der Lieferant musste die Rechnung korrigieren.',
    ],
  },
  early: {
    title: ['Invoice before the order', 'Rechnung vor der Bestellung'],
    did: ['were invoiced before the order existed', 'wurden vor der Bestellung in Rechnung gestellt'],
    cases: ['items invoiced before the order', 'Positionen mit Rechnung vor der Bestellung'],
    topic: ['invoices before the order', 'Rechnungen vor der Bestellung'],
    of: ['of the items that expect an invoice', 'der Positionen mit erwarteter Rechnung'],
    means: [
      'The date on the vendor’s invoice is earlier than the day the order was created. Somebody bought first and ordered afterwards, so nobody could approve the purchase in time.',
      'Das Datum auf der Rechnung des Lieferanten liegt vor dem Anlegen der Bestellung. Es wurde erst gekauft und danach bestellt, also konnte niemand den Einkauf rechtzeitig freigeben.',
    ],
  },
  duties: {
    title: ['Two jobs in one hand', 'Zwei Aufgaben in einer Hand'],
    did: ['had the same person do two jobs that belong in different hands', 'hat eine Person zwei Aufgaben erledigt, die in verschiedene Hände gehören'],
    at: true,
    cases: ['items with a segregation of duties conflict', 'Positionen mit fehlender Funktionstrennung'],
    topic: ['missing segregation of duties', 'fehlende Funktionstrennung'],
    of: ['of all items', 'aller Positionen'],
    means: [
      'Segregation of duties: certain steps of one purchase must be done by different people, so that nobody controls it alone. Four pairs are checked: order and receive, order and approve, book the invoice and lift its payment block, book the invoice and clear it for payment. Automatic batch jobs never count.',
      'Funktionstrennung: Bestimmte Schritte eines Einkaufs müssen verschiedene Personen erledigen, damit niemand ihn allein in der Hand hat. Geprüft werden vier Paare: bestellen und Ware annehmen, bestellen und freigeben, Rechnung buchen und ihre Zahlsperre aufheben, Rechnung buchen und ausgleichen. Automatische Jobs zählen nie.',
    ],
  },
  prepaid: {
    title: ['Paid before the goods arrived', 'Zahlung vor Wareneingang'],
    did: ['were paid before the goods arrived', 'wurden vor dem Wareneingang bezahlt'],
    cases: ['items paid before the goods arrived', 'Positionen mit Zahlung vor Wareneingang'],
    topic: ['payments before the goods receipt', 'Zahlungen vor dem Wareneingang'],
    of: ['of the paid items that need a goods receipt', 'der bezahlten Positionen, die einen Wareneingang brauchen'],
    means: [
      'The invoice was paid although no goods receipt had been booked by then; in most of these cases none was booked later either. Only items that need a goods receipt count; an agreed prepayment would look the same in the data.',
      'Die Rechnung wurde bezahlt, obwohl bis dahin kein Wareneingang gebucht war; meist kam auch später keiner. Gezählt werden nur Positionen, die einen Wareneingang brauchen; eine vereinbarte Anzahlung sähe in den Daten genauso aus.',
    ],
  },
  clean: {
    title: ['Straight-through rate', 'Quote ohne Probleme'],
    did: ['went straight through', 'liefen ohne Problem durch'],
    cases: ['items that went straight through', 'Positionen ohne Problem'],
    topic: ['the straight-through rate', 'die Quote ohne Probleme'],
    of: ['of the paid items', 'der bezahlten Positionen'],
    means: ['Paid items without any of the four problems, as a share of all paid items.', 'Bezahlte Positionen ohne eines der vier Probleme, gemessen an allen bezahlten Positionen.'],
  },
  paid: {
    title: ['Paid', 'Bezahlt'],
    did: ['are paid', 'sind bezahlt'],
    cases: ['paid items', 'bezahlte Positionen'],
    topic: ['the share of paid items', 'der Anteil bezahlter Positionen'],
    of: ['of the items that expect an invoice', 'der Positionen mit erwarteter Rechnung'],
    means: ['The invoice was cleared by the time the data ends. Consignment items get no invoice and do not count.', 'Die Rechnung war beim Ende der Daten ausgeglichen. Konsignation bekommt keine Rechnung und zählt nicht mit.'],
  },
  unpaid: {
    title: ['Not paid yet', 'Noch nicht bezahlt'],
    did: ['are not paid yet', 'sind noch nicht bezahlt'],
    cases: ['unpaid items', 'unbezahlte Positionen'],
    topic: ['the share of unpaid items', 'der Anteil unbezahlter Positionen'],
    of: ['of the items that expect an invoice', 'der Positionen mit erwarteter Rechnung'],
    means: ['No payment by the time the data ends. Many of them are recent orders that were simply not due yet.', 'Keine Zahlung bis zum Ende der Daten. Viele davon sind jüngere Bestellungen, deren Zahlung noch aussteht.'],
  },
  blocked: {
    title: ['Payment block', 'Zahlsperre'],
    did: ['had a payment block', 'war die Zahlung gesperrt'],
    at: true,
    cases: ['items with a payment block', 'Positionen mit Zahlsperre'],
    topic: ['payment blocks', 'Zahlsperren'],
    of: ['of the items that expect an invoice', 'der Positionen mit erwarteter Rechnung'],
    means: ['Not rework, but a check at work. The invoice was blocked for payment, and somebody had to look at it and lift the block.', 'Keine Nacharbeit, sondern eine Kontrolle, die funktioniert. Die Rechnung war zur Zahlung gesperrt, und jemand musste sie prüfen und die Sperre aufheben.'],
  },
}

/** The four pairs of duties. `did` follows the items ("bei … Positionen" in German), `name` stands alone. */
export const RULES: { name: Pair; did: Pair; cases: Pair; risk: Pair }[] = [
  {
    name: ['Order and receive', 'Bestellen und Ware annehmen'],
    did: ['were ordered and received by the same person', 'hat dieselbe Person bestellt und den Wareneingang gebucht'],
    cases: ['items ordered and received by the same person', 'Positionen mit Bestellung und Wareneingang durch dieselbe Person'],
    risk: ['One person could order goods and confirm a delivery that never came.', 'Eine Person könnte Ware bestellen und eine Lieferung bestätigen, die nie ankam.'],
  },
  {
    name: ['Order and approve', 'Bestellen und freigeben'],
    did: ['were ordered and approved by the same person', 'hat dieselbe Person bestellt und freigegeben'],
    cases: ['items ordered and approved by the same person', 'Positionen mit Bestellung und Freigabe durch dieselbe Person'],
    risk: ['One person could approve their own purchase.', 'Eine Person könnte den eigenen Einkauf freigeben.'],
  },
  {
    name: ['Book the invoice and lift its payment block', 'Rechnung buchen und Zahlsperre aufheben'],
    did: ['had their invoice booked and its payment block lifted by the same person', 'hat dieselbe Person die Rechnung gebucht und ihre Zahlsperre aufgehoben'],
    cases: ['items with the invoice booked and unblocked by the same person', 'Positionen mit Rechnungsbuchung und Freigabe durch dieselbe Person'],
    risk: ['One person could book an invoice and lift the block that stops it.', 'Eine Person könnte eine Rechnung buchen und die Sperre aufheben, die sie stoppt.'],
  },
  {
    name: ['Book the invoice and clear it', 'Rechnung buchen und ausgleichen'],
    did: ['had their invoice booked and cleared by the same person', 'hat dieselbe Person die Rechnung gebucht und ausgeglichen'],
    cases: ['items with the invoice booked and cleared by the same person', 'Positionen mit Rechnungsbuchung und Ausgleich durch dieselbe Person'],
    risk: ['One person could book an invoice and settle it without a second check.', 'Eine Person könnte eine Rechnung buchen und ohne zweite Prüfung ausgleichen.'],
  },
]

// ---- Times between two steps

export const SPAN_WORDS: Record<SpanId, { title: Pair; from: Pair; means: Pair }> = {
  order_paid: {
    title: ['Order to payment', 'Bestellung bis Zahlung'],
    from: ['from order to payment', 'von der Bestellung bis zur Zahlung'],
    means: ['Days from creating the order item to clearing its first invoice. Only paid items have this time.', 'Tage vom Anlegen der Bestellposition bis zum Ausgleich der ersten Rechnung. Messen lässt sich das nur bei bezahlten Positionen.'],
  },
  order_goods: {
    title: ['Order to goods receipt', 'Bestellung bis Wareneingang'],
    from: ['from order to goods receipt', 'von der Bestellung bis zum Wareneingang'],
    means: ['Days from creating the order item to the first goods receipt.', 'Tage vom Anlegen der Bestellposition bis zum ersten Wareneingang.'],
  },
  goods_booked: {
    title: ['Goods receipt to booked invoice', 'Wareneingang bis Rechnungsbuchung'],
    from: ['from goods receipt to booking the invoice', 'vom Wareneingang bis zur Buchung der Rechnung'],
    means: ['Days from the first goods receipt to booking the first invoice.', 'Tage vom ersten Wareneingang bis zur Buchung der ersten Rechnung.'],
  },
  order_booked: {
    title: ['Order to booked invoice', 'Bestellung bis Rechnungsbuchung'],
    from: ['from order to booking the invoice', 'von der Bestellung bis zur Buchung der Rechnung'],
    means: ['Days from creating the order item to booking the first invoice.', 'Tage vom Anlegen der Bestellposition bis zur Buchung der ersten Rechnung.'],
  },
  goods_paid: {
    title: ['Goods receipt to payment', 'Wareneingang bis Zahlung'],
    from: ['from goods receipt to payment', 'vom Wareneingang bis zur Zahlung'],
    means: ['Days from the first goods receipt to clearing the first invoice.', 'Tage vom ersten Wareneingang bis zum Ausgleich der ersten Rechnung.'],
  },
  booked_paid: {
    title: ['Booked invoice to payment', 'Rechnungsbuchung bis Zahlung'],
    from: ['from booking the invoice to payment', 'von der Buchung der Rechnung bis zur Zahlung'],
    means: ['Days from booking the first invoice to clearing it. Agreed payment terms are not in the data, so a long time is not automatically a delay.', 'Tage von der Buchung der ersten Rechnung bis zum Ausgleich. Vereinbarte Zahlungsziele stehen nicht in den Daten, eine lange Zeit ist also nicht automatisch ein Verzug.'],
  },
  bill_paid: {
    title: ['Invoice date to payment', 'Rechnungsdatum bis Zahlung'],
    from: ['from the invoice date to payment', 'vom Rechnungsdatum bis zur Zahlung'],
    means: ['Days from the date on the vendor’s invoice to clearing it.', 'Tage vom Datum auf der Rechnung des Lieferanten bis zum Ausgleich.'],
  },
  bill_order: {
    title: ['Early invoice to order', 'Verfrühte Rechnung bis Bestellung'],
    from: ['from the early invoice to the order', 'von der verfrühten Rechnung bis zur Bestellung'],
    means: ['How many days the invoice was dated before the order.', 'Wie viele Tage die Rechnung vor der Bestellung datiert war.'],
  },
}

/** Is the topic of a measure plural? "Payment blocks are", but "rework is". */
export const isMany = (m: Measure): boolean => m === 'problem' || m === 'early' || m === 'prepaid' || m === 'blocked' || m.startsWith('step:')

/** The log does not call an invoice wrong. What shows it: the vendor corrected it, or it was cancelled. */
export const WRONG_INVOICE = 'step:Vendor creates debit memo|Cancel Invoice Receipt' satisfies Measure
const WRONG: MeasureWords = {
  title: ['Invoices corrected or cancelled', 'Korrigierte oder stornierte Rechnungen'],
  did: ['had an invoice corrected or cancelled', 'hatten eine korrigierte oder stornierte Rechnung'],
  cases: ['items with a corrected or cancelled invoice', 'Positionen mit korrigierter oder stornierter Rechnung'],
  topic: ['corrected or cancelled invoices', 'korrigierte oder stornierte Rechnungen'],
  of: ['of all items', 'aller Positionen'],
  means: ['The data does not say whether an invoice was wrong. Counted are items whose invoice the vendor corrected later, or that was cancelled.', 'Ob eine Rechnung falsch war, steht nicht in den Daten. Gezählt werden Positionen, deren Rechnung der Lieferant später korrigiert hat oder die storniert wurde.'],
}
export function measureWords(m: Measure): MeasureWords {
  if (Object.hasOwn(M, m)) return M[m]
  if (m.startsWith('rule:')) {
    const rule = RULES[Number(m.slice(5)) - 1]
    return { title: rule.name, did: rule.did, at: true, cases: rule.cases, topic: rule.name, of: M.duties.of, means: rule.risk }
  }
  if (m.startsWith('all:')) {
    const parts = m.slice(4).split('+').map((c) => M[c])
    const both = (k: 0 | 1, and: string) => parts.map((p) => p.topic[k]).join(` ${and} `)
    return {
      title: [both(0, 'and'), both(1, 'und')],
      did: [`had both ${both(0, 'and')}`, `gab es beides, ${both(1, 'und')}`],
      at: true,
      cases: ['items with both problems', 'Positionen mit beiden Problemen'],
      topic: [both(0, 'and'), both(1, 'und')],
      of: M.problem.of,
      means: ['Items that have both problems at the same time.', 'Positionen, die beide Probleme gleichzeitig haben.'],
    }
  }
  if (m === WRONG_INVOICE) return WRONG
  if (m.startsWith('step:')) {
    const parts = m.slice(5).split('|').map(stepWords)
    const join = (k: 0 | 1, what: 'one' | 'many', or: string) => parts.map((p) => p[what][k]).join(` ${or} `)
    const own = parts.length === 1 ? STEP_DID[m.slice(5)] : undefined
    return {
      title: [cap(join(0, 'many', 'or')), cap(join(1, 'many', 'oder'))],
      did: own?.did ?? [`had ${join(0, 'one', 'or')}`, `gab es ${join(1, 'one', 'oder')}`],
      at: own ? own.at : true,
      cases: own?.cases ?? [`items with ${join(0, 'one', 'or')}`, `Positionen mit ${parts.map((p) => withOne(p.one[1])).join(' oder ')}`],
      topic: [join(0, 'many', 'and'), join(1, 'many', 'und')],
      of: M.problem.of,
      means: [`The history of the item contains the step ${m.slice(5).split('|').map((s) => `"${s}"`).join(' or ')}.`, `Der Verlauf der Position enthält den Schritt ${m.slice(5).split('|').map((s) => `„${s}“`).join(' oder ')}.`],
    }
  }
  const s = SPAN_WORDS[m as SpanId]
  return { title: s.title, did: s.from, cases: M.items.cases, topic: s.from, of: M.items.of, means: s.means }
}

/** What a share is measured against, standing alone: "paid items that need a goods receipt". */
export const basis = (m: Measure, lang: Lang): string =>
  say(measureWords(m).of, lang)
    .replace(/^of (?:all |the )?/, '')
    .replace(/^(?:der|aller) (bezahlte)n /, '$1 ')
    .replace(/^(?:der|aller) /, '')

/** "die meisten nachgearbeiteten Positionen": the cases after an article, which bends the adjective in German. */
export const theCases = (m: Measure, lang: Lang) => say(measureWords(m).cases, lang).replace(/^(\S+e) Positionen$/, '$1n Positionen')

/** German puts the verb second: "mussten nachgearbeitet werden" -> ["mussten", "nachgearbeitet werden"]. */
export function splitVerb(did: string): [string, string] {
  const k = did.indexOf(' ')
  return k < 0 ? [did, ''] : [did.slice(0, k), did.slice(k + 1)]
}

/** Capital first letter for the start of a sentence; ids such as vendorID_0550 stay as they are. */
export const cap = (s: string) => (/^(?:vendor|company)ID/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1))
