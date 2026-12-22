// Plain names for the technical values in the log. The original value stays visible in tooltips.

import type { Lang } from './format.ts'

const ACTIVITIES: Record<string, [string, string]> = {
  'Create Purchase Requisition Item': ['Need reported', 'Bedarf gemeldet'],
  'Release Purchase Requisition': ['Need approved', 'Bedarf genehmigt'],
  'SRM: Created': ['Cart created', 'Warenkorb angelegt'],
  'SRM: Complete': ['Cart complete', 'Warenkorb vollständig'],
  'SRM: Awaiting Approval': ['Cart awaits approval', 'Warenkorb wartet auf Freigabe'],
  'SRM: Held': ['Cart on hold', 'Warenkorb gehalten'],
  'SRM: Incomplete': ['Cart incomplete', 'Warenkorb unvollständig'],
  'SRM: Document Completed': ['Cart document done', 'Warenkorb-Beleg fertig'],
  'SRM: In Transfer to Execution Syst.': ['Cart in transfer', 'Warenkorb in Übertragung'],
  'SRM: Ordered': ['Cart ordered', 'Warenkorb bestellt'],
  'SRM: Change was Transmitted': ['Cart change sent', 'Warenkorb-Änderung übertragen'],
  'SRM: Transaction Completed': ['Cart transaction done', 'Warenkorb-Vorgang beendet'],
  'SRM: Transfer Failed (E.Sys.)': ['Cart transfer failed', 'Warenkorb-Übertragung fehlgeschlagen'],
  'SRM: Deleted': ['Cart deleted', 'Warenkorb gelöscht'],
  'Create Purchase Order Item': ['Order created', 'Bestellung angelegt'],
  'Release Purchase Order': ['Order approved', 'Bestellung freigegeben'],
  'Receive Order Confirmation': ['Order confirmed', 'Bestellung bestätigt'],
  'Update Order Confirmation': ['Confirmation changed', 'Bestätigung geändert'],
  'Change Quantity': ['Quantity changed', 'Menge geändert'],
  'Change Price': ['Price changed', 'Preis geändert'],
  'Change Approval for Purchase Order': ['Order approval changed', 'Bestellfreigabe geändert'],
  'Change Delivery Indicator': ['Delivery flag changed', 'Lieferkennzeichen geändert'],
  'Change Storage Location': ['Storage place changed', 'Lagerort geändert'],
  'Change Currency': ['Currency changed', 'Währung geändert'],
  'Change Vendor': ['Vendor changed', 'Lieferant geändert'],
  'Change payment term': ['Payment term changed', 'Zahlungsbedingung geändert'],
  'Change Final Invoice Indicator': ['Final-invoice flag changed', 'Endrechnungskennzeichen geändert'],
  'Change Rejection Indicator': ['Rejection flag changed', 'Ablehnungskennzeichen geändert'],
  'Block Purchase Order Item': ['Order blocked', 'Bestellung gesperrt'],
  'Reactivate Purchase Order Item': ['Order reactivated', 'Bestellung reaktiviert'],
  'Delete Purchase Order Item': ['Order deleted', 'Bestellung gelöscht'],
  'Record Goods Receipt': ['Goods received', 'Wareneingang gebucht'],
  'Record Service Entry Sheet': ['Service recorded', 'Leistung erfasst'],
  'Cancel Goods Receipt': ['Goods receipt cancelled', 'Wareneingang storniert'],
  'Vendor creates invoice': ['Vendor writes invoice', 'Lieferant stellt Rechnung'],
  'Record Invoice Receipt': ['Invoice booked', 'Rechnung gebucht'],
  'Record Subsequent Invoice': ['Follow-up invoice booked', 'Folgerechnung gebucht'],
  'Vendor creates debit memo': ['Vendor corrects invoice', 'Lieferant korrigiert Rechnung'],
  'Cancel Invoice Receipt': ['Invoice cancelled', 'Rechnung storniert'],
  'Cancel Subsequent Invoice': ['Follow-up invoice cancelled', 'Folgerechnung storniert'],
  'Set Payment Block': ['Payment blocked', 'Zahlung gesperrt'],
  'Remove Payment Block': ['Payment block lifted', 'Zahlsperre aufgehoben'],
  'Clear Invoice': ['Invoice paid', 'Rechnung bezahlt'],
  '(start)': ['Start', 'Start'],
  '(end)': ['End', 'Ende'],
}

const FLOWS: Record<string, [string, string]> = {
  '2-way': ['2-way match', '2-Wege-Abgleich'],
  '3-way, invoice after GR': ['3-way, invoice after receipt', '3-Wege, Rechnung nach Wareneingang'],
  '3-way, invoice before GR': ['3-way, invoice may come first', '3-Wege, Rechnung darf vorher kommen'],
  Consignment: ['Consignment', 'Konsignation'],
  'All items': ['All items', 'Alle Positionen'],
}

const AREAS: Record<string, [string, string]> = {
  '(blank)': ['No area given', 'Ohne Bereich'],
  'Spend Area Unidentified': ['Area not identified', 'Bereich unbekannt'],
}

const pick = (map: Record<string, [string, string]>, key: string, lang: Lang) =>
  Object.hasOwn(map, key) ? map[key][lang === 'de' ? 1 : 0] : key

export const activityName = (a: string, lang: Lang) => pick(ACTIVITIES, a, lang)
export const flowName = (f: string, lang: Lang) => pick(FLOWS, f, lang)
export const areaName = (a: string, lang: Lang) => pick(AREAS, a, lang)
