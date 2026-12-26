import { describe, expect, test } from 'vitest'
import { hint, type Meaning } from '../../src/file/names.ts'

/** SAP shows a field under its technical name, its description or one of four shorter titles. */
const TITLES: [field: string, meaning: Meaning, titles: string][] = [
  // order history
  ['EKBE-EBELN', 'order', 'EBELN|EinkBeleg|Einkaufsbeleg|Einkaufsbelegnummer|Belegnummer des Einkaufsbelegs|Purchasing Document Number|Purchasing Document|Purchase Order|PO|Purch.Doc.'],
  ['EKBE-EBELP', 'item', 'EBELP|Pos|Position|Positionsnummer des Einkaufsbelegs|Item Number of Purchasing Document|Item'],
  ['EKBE-VGABE', 'category', 'VGABE|Vorgangsart|Vorgang|Vorgangsart, Bestellentwicklung|Vorgangsart Bestellentwicklung|Transaction/event type, purchase order history|Trans./Event Type'],
  ['EKBE-BEWTP', 'category', 'BEWTP|BTy|EntwTyp|BestEntwTyp|Bestellentwicklungstyp|Purchase Order History Category|PO history category'],
  ['EKBE-BWART', 'movement', 'BWART|BwA|BewegArt|Bewegungsart|Bewegungsart (Bestandsführung)|Movement Type|Movement Type (Inventory Management)|MvT'],
  ['EKBE-SHKZG', 'sign', 'SHKZG|S/H|S/H-Kz.|Soll/Haben|Soll/Haben-Kennz.|Soll/Haben-Kennzeichen|Soll-/Haben-Kennzeichen|Debit/Credit Indicator|Debit/Credit Ind.|D/C'],
  ['EKBE-BUDAT', 'posted', 'BUDAT|Buch.dat.|Buchungsdatum|Buchungsdatum im Beleg|Posting Date|Posting Date in the Document'],
  ['EKBE-BLDAT', 'document', 'BLDAT|Bel.Datum|Bel.dat.|Belegdatum|Belegdatum im Beleg|Document Date|Document Date in Document'],
  ['EKBE-CPUDT', 'entered', 'CPUDT|ErfDatum|Erfasst|Erfasst am|Erfassungsdatum|Tag der Erfassung des Buchhaltungsbelegs|Tag, an dem der Buchhaltungsbeleg erfasst wurde|Entry Date|Day On Which Accounting Document Was Entered'],
  ['EKBE-CPUTM', 'clock', 'CPUTM|Uhrzeit|Erfaßt um|Erfassungsuhrzeit|Uhrzeit der Erfassung|Erfassungszeitpunkt|Time of Entry|Time'],
  ['EKBE-ERNAM', 'user', 'ERNAM|Angel.von|Angelegt|Angelegt von|Hinzugefügt durch|Name des Sachbearbeiters, der das Objekt hinzugefügt hat|Name of Person who Created the Object|Created By'],
  ['EKBE-DMBTR', 'value', 'DMBTR|Betrag Hauswähr|Betrag HW|Betrag Hausw|Betrag in Hauswährung|Amount in Local Currency|Amount in LC'],
  ['EKBE-WRBTR', 'value', 'WRBTR|Betrag|Betrag in Belegwährung|Amount|Amount in Document Currency'],
  ['EKBE-WAERS', 'currency', 'WAERS|Währg|Währung|Währungsschlüssel|Currency Key|Currency|Crcy'],
  ['EKBE-BELNR', 'voucher', 'BELNR|MatBeleg|Materialbeleg|Nummer des Materialbelegs|Buchhaltungsbelegnummer|Number of Material Document|Material Document'],
  ['EKBE-XBLNR', 'reference', 'XBLNR|Referenz|Referenz-Belegnummer|Referenzbelegnummer|Reference Document Number|Reference'],
  // order head and item
  ['EKKO-BEDAT', 'ordered', 'BEDAT|BelegDat|Belegdatum|Datum des Einkaufsbelegs|Einkaufsbelegdatum|Purchasing Document Date|Bestelldatum|Best.Datum|Doc. Date'],
  ['EKKO-AEDAT', 'ordered', 'AEDAT|Angel.am|Am|Angelegt am|Datum, an dem der Satz hinzugefügt wurde|Anlagedatum|Creation Date of Purchasing Document'],
  ['EKKO-ERNAM', 'orderedBy', 'ERNAM|Angel.von|Angelegt|Angelegt von|Name des Sachbearbeiters, der das Objekt hinzugefügt hat|Created By'],
  ['EKKO-BSART', 'type', 'BSART|Art|Belegart|Einkaufsbelegart|Purchasing Document Type|Document Type'],
  ['EKKO-EKGRP', 'area', 'EKGRP|EKG|EinkGrp|Einkäufergrp|Einkäufergruppe|Eink.Gruppe|Purchasing Group|PGr'],
  ['EKKO-LIFNR', 'vendor', "LIFNR|Lieferant|Name Lief.|Kontonummer des Lieferanten|Lieferantenkontonummer|Vendor's account number|Supplier|Vendor|Vendor/supplying plant|Lieferant/Lieferwerk"],
  ['EKPO-MATKL', 'area', 'MATKL|Warengruppe|Warengrp|Material Group|Matl group'],
  ['EKPO-PSTYP', 'type', 'PSTYP|P|PosTyp|Positionstyp|Positionstyp im Einkaufsbeleg|Item Category'],
  ['EKPO-NETWR', 'value', 'NETWR|Nettowert|Bestellnettowert|Nettobestellwert|Nettobestellwert in Bestellwährung|Net Order Value in PO Currency'],
  ['EKPO-BRTWR', 'value', 'BRTWR|Bruttowert|Bruttobestellwert|Bruttobestellwert in Bestellwährung'],
  ['EKPO-WEPOS', 'flow', 'WEPOS|WE|Wareneingang|Wareneingangskennzeichen|Goods Receipt|Goods Receipt Indicator'],
  ['EKPO-WEBRE', 'byInvoice', 'WEBRE|WE-RP|WE-bez.RP|WE-bez.RechnPrüfung|Kennzeichen für WE-bezogene Rechnungsprüfung|Kennzeichen wareneingangsbezogene Rechnungsprüfung|GR-Based Invoice Verification|GR-Based Inv. Verif.'],
  ['EKPO-LOEKZ', 'changes', 'LOEKZ|L|LöschKz|LöschKennz|Löschkennzeichen|Löschkennzeichen im Einkaufsbeleg|Deletion Indicator'],
  // cleared vendor items
  ['BSAK-AUGDT', 'paid', 'AUGDT|Ausgleich|Ausgleichsdatum|Datum des Ausgleichs|Clearing Date'],
  // change documents
  ['CDHDR-OBJECTID', 'object', 'OBJECTID|Objektwert|Object Value'],
  ['CDPOS-TABKEY', 'key', 'TABKEY|Tabellenschlüssel|Table Key'],
  ['CDPOS-FNAME', 'changed', 'FNAME|Feldname|Field Name'],
  // the public log and lists people keep by hand
  ['log', 'case', 'case:concept:name|Case ID|case_id|Fall-ID|Vorgangsnummer'],
  ['log', 'activity', 'concept:name|event concept:name|Activity|Aktivität|Ereignis|Prozessschritt'],
  ['log', 'time', 'time:timestamp|event time:timestamp|Timestamp|Zeitstempel|Datum|Event Time'],
  ['log', 'user', 'org:resource|User|event User|Benutzer|Bearbeiter|Mitarbeiter'],
  ['list', 'ordered', 'Bestellt am|PO date|POdate|Order date|orderDate|Ordered on|Bestellung vom|PO created on'],
  ['list', 'goods', 'Wareneingang am|WE-Datum|GR date|Goods receipt|Geliefert am|Received on|Actual delivery date|Goods received'],
  ['list', 'bill', 'Rechnungsdatum|Rechnung vom|Invoice date|RE-Datum|Date of invoice|invoice_date'],
  ['list', 'booked', 'Rechnungseingang|Rechnung gebucht am|Rechnung erfasst am|Invoice received|Invoice posting date|Invoice entered on'],
  ['list', 'paid', 'Bezahlt am|Zahlungsdatum|Zahlung am|Payment date|Paid on|Zahllauf|Rechnung bezahlt am|Invoice paid'],
  ['list', 'changes', 'Änderungen|Anzahl Änderungen|Geändert|Geändert am|Number of changes|Last changed on|Storno'],
  ['list', 'orderedBy', 'Bestellt von|Besteller|Einkäufer|Ordered by|PO created by|Buyer'],
  ['list', 'approvedBy', 'Genehmigt von|Freigegeben durch|Approved by|PO released by'],
  ['list', 'receivedBy', 'Wareneingang gebucht von|WE durch|Received by|GR posted by|Angenommen von'],
  ['list', 'bookedBy', 'Rechnung gebucht von|Gebucht von|Invoice posted by|Booked by'],
  ['list', 'paidBy', 'Bezahlt von|Zahlung durch|Paid by|Cleared by'],
  ['list', 'vendor', 'Lieferantenname|Vendor name|Kreditor|Supplier no.|Name 1'],
]

/** Planned dates, terms, blocks and numbers that sound like a milestone but are none. */
const NOTHING = [
  'Stat.LfD|Stat.LfDat|Stat.LiefDatum|Stat.Lieferdatum|Statistikrelevantes Lieferdatum|Statistics-Relevant Delivery Date',
  'Basisdat.|Basisdatum|Zahlungsfr.basis|Basisdatum für Fälligkeitsberechnung|Baseline Date for Due Date Calculation',
  'Zahlungsbedingung|ZahlBed|Zahlungsbedingungsschlüssel|Terms of Payment Key|Zahlungsziel|Payment due date|Nettofälligkeit|Fällig am',
  'Schlüssel für Zahlungssperre|Payment Block Key|Zahlweg|Payment Method|Ausgleichsbeleg|Clearing document',
  'WE/RE Ausgleichswert in HW|WE/RE Ausg|Belegnummer des Ausgleichsbelegs|Document Number of the Clearing Document',
  'Geplanter Wareneingang|Wareneingang geplant|Expected delivery date|Requested delivery date|Liefertermin|Rechnungsbelegstatus',
]

const MILESTONES: Meaning[] = ['ordered', 'goods', 'bill', 'booked', 'paid', 'posted', 'document', 'entered']

describe('column names', () => {
  test.each(TITLES)('%s is understood as %s', (_field, meaning, titles) => {
    const missed = titles.split('|').filter((t) => !hint(t, meaning).strength)
    expect(missed).toEqual([])
  })

  test('planned dates, terms and blocks are no milestones', () => {
    const wrong = NOTHING.flatMap((l) => l.split('|')).flatMap((t) => MILESTONES.filter((m) => hint(t, m).strength).map((m) => `${t} -> ${m}`))
    expect(wrong).toEqual([])
  })

  test('a delivery date can be the agreed one, so it is only a weak hint', () => {
    for (const t of ['Lieferdatum', 'LiefDat', 'LiefDatum', 'Lieferdatum der Position', 'Item delivery date', 'Delivery date']) {
      expect(hint(t, 'goods').strength, t).toBe(1)
    }
  })

  test('the item of another document is not the order item', () => {
    for (const t of ['Position Matbel', 'Position Materialbel', 'Position im Materialbeleg', 'PosR', 'Position RefBel', 'Item in Material Document']) {
      expect(hint(t, 'item').strength, t).toBe(0)
    }
  })

  test('a price is not a value', () => {
    for (const t of ['Nettopreis', 'Bestellnettopreis', 'Net Price', 'Preiseinheit']) expect(hint(t, 'value').strength, t).toBe(0)
  })
})
