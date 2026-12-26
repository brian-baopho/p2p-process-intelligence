// Knows what column names mean: English, German, SAP field names (EBELN) and the titles SAP shows for
// them in every length (EinkBeleg, Einkaufsbeleg, Belegnummer des Einkaufsbelegs). A name alone
// is only a hint: "Position" can be the order's or the invoice's item, "Angelegt" a day or a
// person. detect.ts also looks at what the column holds.

import type { Field, FileKind } from './contract.ts'

/** Writes a name in lower case with only letters, digits and single blanks: "Soll-/Haben-Kennz." becomes "soll haben kennz". */
export const plain = (name: string) =>
  name
    .replace(/([a-zäöüß])([A-ZÄÖÜ])/g, '$1 $2')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** A strength of 3 says exactly this, 2 usually means this, and 1 could be this, so the visitor is asked. */
type Rule = [strength: number, name: RegExp]
/** A meaning is a field the visitor can choose, or one that is only used behind the scenes. */
export type Meaning =
  | Field
  | 'case' // a log's own id for one thing that runs through the process
  | 'clock' // time of day in a column of its own
  | 'currency'
  | 'byInvoice' // WEBRE: the invoice is checked against the receipt
  | 'voucher' // number of the invoice document, to find its payment
  | 'reference' // the vendor's own invoice number
  // change documents (CDHDR, CDPOS)
  | 'object'
  | 'key'
  | 'changed'

const INVOICE = String.raw`(rechnung\w*|rechn|rg|re|invoice\w*|inv|bill|faktura\w*)`
const BOOKED = String.raw`(\w*gebucht|\w*buchung\w*|post(ed|ing)|book(ed|ing)|enter(ed)?|entry|erfass\w*|\w*eingang\w*|eingegangen|receiv\w*|receipt|record\w*|regist\w*|scan\w*|parked|vorerfasst)`
/** Planned, agreed or due dates say nothing about what has happened. */
const PLANNED = String.raw`(plan\w*|geplant\w*|soll|\w*ziel|wunsch\w*|gewuenscht\w*|request\w*|requir\w*|expected|erwartet\w*|promised|zugesagt\w*|confirm\w*|bestaetigt\w*|schedul\w*|stat|statist\w*|due|\w*faellig\w*|spaetest\w*|\w*termin|bis|until|\w*bedingung\w*|terms?|frist|baseline|basis\w*|zahlbar|\w*sperr\w*|block\w*|\w*status|method|\w*weg|noch|open|offen\w*|we re|gr ir)`
const BY = String.raw`(von|durch|by|user|benutzer|name)`
const has = (word: string, but = '') => new RegExp(`^${but && `(?!.*\\b${but}\\b)`}.*\\b${word}\\b`)

const RULES: Record<Meaning, Rule[]> = {
  case: [
    [3, /^(case (concept name|id|key|nr|no|number)|case|fall( ?(id|nr|nummer))?|trace( ?id)?|process ?instance( id)?|prozessinstanz|vorgangs? ?id|vorgangsnummer)$/],
    [2, /^((bestell|beleg)?position|(po|order) (item|line)( id)?|item (id|key)|purchase order item)$/],
  ],
  order: [
    [3, /^(ebeln|einkaufs ?beleg( ?(nr|nummer))?|(eink|ek) beleg( nr)?|belegnummer des einkaufsbelegs|bestell(ung|nummer| ?nr)( ?(nr|nummer))?|best nr|bestellungsnummer|purchas(e|ing) (order|document)( ?(number|no|nr|id))?|purch (doc|ord|order)( (number|no|nr))?|po( ?(number|no|nr|id|num))?|order( ?(number|no|nr|id))?|auftrag(snummer| nr)?)$/],
    [2, has('(bestell ?(nummer|nr)|einkaufsbeleg|purchasing document|purchase order|po (number|no|nr))', '(dat(e|um)|item|pos(ition|itions\\w*)?|line|typ|type|\\w*art|category|status|value|wert|by|von|am|on|text|history|organi[sz]ation|gr(ou)?p)')],
    [1, /^(beleg( ?(nummer|nr))?|document( (number|no))?|doc (no|number)|vorgang|nummer|nr|number|no|id)$/],
  ],
  item: [
    [3, /^(ebelp|pos(ition)?( ?(nr|nummer))?|positionsn(umme)?r( des einkaufsbelegs)?|item( ?(number|no|nr))?( of (the )?purch(asing|ase)? ?doc(ument)?)?|(po )?line( ?(item|number|no|nr))*|(po|order|purchase order|purchasing document|purch doc) (item|line)( (number|no|nr))?|(bestell|beleg|einkaufsbeleg)position|zeile(n ?(nr|nummer))?)$/],
  ],
  vendor: [
    [3, /^(name ?1|(lieferanten?|kreditoren?) ?name|(vendor|supplier|creditor) ?name|name (des lieferanten|lief(erant)?|of (the )?(vendor|supplier)))$/],
    [3, /^((lieferant|vendor|supplier|kreditor|creditor)( (lieferwerk|supplying plant|issuing plant))?)$/],
    [3, /^(lifnr|(lieferanten?|kreditoren?) ?(nr|nummer|id|code|kontonummer)|lief nr|kontonummer des (lieferanten|kreditors).*|(vendor|supplier|creditor)( s)? ?(id|no|nr|number|code|account( number)?)|account number of (the )?(vendor|supplier).*)$/],
    [2, /^(firma|geschaeftspartner|business partner)$/],
  ],
  area: [
    [3, /^spend area( text)?$/],
    [3, /^(waren ?gr(uppen?|p) ?(bez(eichnung)?|text|name|beschreibung)|wgbez(60)?|(material|purchasing|product|matl|mat) ?(group|category) (desc(ription)?|text|name))$/],
    [3, /^(matkl|waren ?(gruppe|grp|gr)|wgr|(material|matl|mat) ?(group|grp)|merchandise category|(purchasing|spend|procurement) category|commodity( (group|code|name))?|product (group|category)|produktgruppe|artikelgruppe|warenkategorie|beschaffungskategorie|einkaufsbereich|sachgebiet)$/],
    [2, /^(category|kategorie|bereich|area|abteilung|department|fachbereich)( (name|text))?$/],
    [2, /^(eknam|ekgrp|ekg|(eink|einkaeufer|einkaufs) ?(gruppe|grp)|purch(asing)? (group|grp)|pgr)$/],
    [1, /^(sub spend area text|spend classification text|kostenstelle|cost (center|centre)|werk|plant)$/],
  ],
  type: [
    [3, /^(item type|pstyp|pos(itions)? ?typ( im einkaufsbeleg)?|material ?type|material ?art|mtart)$/],
    [3, /^(item category( in purchasing document)?|bestell ?art|(order|po) type|bsart|(einkaufs)?beleg ?art|document type|purch(asing|ase)? doc(ument)? type)$/],
    [2, /^(typ|type|art|p)$/],
  ],
  flow: [
    [3, /^(item category|match(ing)?( ?(type|rule))?|\w+ way( match(ing)?)?|(rechnungs)?abgleich( ?s?(art|regel))?|pruef(art|regel)|rechnungspruefung(sart)?|invoice (verification|matching)|flow)$/],
    [2, /^(wepos|goods receipt|wareneingangs?|gr|we)( ?(ind(icator)?|kennzeichen|kz))?$/],
  ],
  byInvoice: [
    [3, /^(webre|we rp|we bez rp|we bez rechn pruefung|(kennzeichen )?(fuer )?(we|wareneingangs) ?bezogene rechnungspruefung|gr based (inv(oice)? (verif(ication)?|ver)|iv))$/],
  ],
  value: [
    [3, /^(netwr|netto ?(bestell)?(wert|betrag)( in bestellwaehrung)?|bestell ?netto ?wert|(wert|betrag) netto|net ?(order |po )?(value|amount|worth)( in (po|order|document) currency)?|cumulative net worth|(order|po|purchase order) ?(value|amount|total)|(bestell|auftrags) ?(wert|summe|volumen))$/],
    [2.5, /^(dmbtr|betrag (in )?(hauswaehr(ung|g)?|hausw|hw)|(amount|amt) in (lc|local currency|loc cur(r(ency)?)?))$/],
    [2, /^((total|gesamt|line|positions|zeilen) ?(value|amount|price|total|wert|betrag|preis|summe)|value|wert|amount|betrag|summe|volumen|spend|total)$/],
    [1, /^(wrbtr|(betrag|amount) in .*|rechnungs(betrag|wert)|invoice (amount|value)|brtwr|brutto.*|gross .*)$/],
  ],
  currency: [[3, /^(waers|hswae|(beleg|bestell)?waehr(ung|g)(s ?schluessel)?|currency( key)?|curr|crcy)$/]],
  activity: [
    [3, /^(concept name|activity( ?(name|text|description|en|de))?|aktivitaet(en|sname|sbezeichnung)?|aktivitaet name|ereignis(name)?|event( ?(name|type|text))?|(vorgangs|prozess|arbeits|bearbeitungs)?schritt(name)?|(process )?step( name)?|taetigkeit|task( ?name)?|action|aktion|meilenstein|milestone)$/],
    [2, /^(vorgang|status|tcode|transaction( code)?|transaktion(scode)?|operation)$/],
    [1, /^(beschreibung|description|text|bezeichnung|typ|type|art|kategorie|category|name)$/],
  ],
  time: [
    [3, /^(time timestamp|timestamp|zeitstempel|zeitpunkt|(event|activity|complete|completion|end) ?(time( ?stamp)?|date( ?time)?)|date ?time|date and time|datum( und)? ?(uhrzeit|zeit)|ereignis(zeit(punkt)?|datum))$/],
    [2, /^(datum|date|zeit|time|start ?(time( ?stamp)?|date)|tag|day|udate|(ausgefuehrt|erfolgt|erledigt|erfasst|angelegt|gebucht|created|executed|performed|posted) (am|on|at)|budat|cpudt|buchungsdatum|erf(assungs)? ?datum|posting date|entry date)$/],
  ],
  clock: [[3, /^(cputm|utime|uhrzeit( der erfassung)?|erfasst um|erfassungs(uhrzeit|zeitpunkt)|(time of )?entry( time)?|time of entry|zeit|time( of day)?|.*uhrzeit|(event|posting|start) time)$/]],
  user: [
    [3, /^org resource$/],
    [3, /^(resource|ressource|user( ?(name|id))?|benutzer( ?(name|id|kennung))?|nutzer|anwender|(sach)?bearbeiter(in)?|mitarbeiter(in)?|employee( name)?|performer|ernam|usnam|name des sachbearbeiters.*|name of person who created.*|angel(egt)? von|(erfasst|gebucht|ausgefuehrt|erledigt|hinzugefuegt|eingegeben) (von|durch)|(created|entered|posted|executed|performed|done) by( user)?|erfasser|person)$/],
    [2, /^angelegt$/],
    [1, /^(name|agent|verantwortlich(er)?|responsible)$/],
  ],
  ordered: [
    [3, /^(bedat|best(ell(ungs)?)? ?dat(um)?|bestellt( am)?|(po|order) ?dat(e|um)|order(ed)? on|ordered|(po|purchase order|order) (creation |created |placed )?(date|on)|(po|purchase order|order) (created|placed)( at)?|purchase date|date (of order|ordered)|einkaufsbelegdatum|datum (des einkaufsbelegs|der bestellung)|bestellung( (vom|am|(angelegt|erstellt|erfasst)( am)?))?|auftragsdatum|purch(asing|ase)? doc(ument)? date)$/],
    [2, /^(aedat|angel(egt)? am|am|angelegt|erstellt( am)?|created( (on|at|date))?|date created|creat(e|ion) date( of purchasing document)?|(erstellungs|anlage|anlege) ?datum|(datum an dem|date on which) (der satz hinzugefuegt|(the )?record was created).*)$/],
    [1.9, /^(bel(eg)? ?dat(um)?|doc(ument)? date)$/],
    [1, /^(datum|date|start( ?(datum|date))?)$/],
  ],
  goods: [
    [3, has('(wareneingang\\w*|we|gr|(goods )?receipts?|ware (erhalten|eingetroffen)|geliefert|delivered|ist liefer\\w+|actual delivery|tatsaechliche[rs]? liefer\\w*|lieferung (erhalten|eingetroffen|erfolgt)|received|erhalten|eingetroffen|arriv(al|ed)|warenempfang|anlieferung)', `(${INVOICE}|${PLANNED}|last|letzte[rs]?)`)],
    [1, has('(liefer ?(datum|tag|ung)|lief dat(um)?|delivery|eingang(sdatum)?|eingegangen)', `(${INVOICE}|${PLANNED})`)],
    // The last of several deliveries is only better than nothing.
    [1, has('((last|letzte[rs]?) .*(wareneingang\\w*|gr|receipt|lieferung))', `(${INVOICE}|${PLANNED})`)],
  ],
  bill: [
    [3, has(INVOICE, `(${BOOKED}|${PLANNED}|bezahlt|paid|pay\\w*|zahl\\w*)`)],
    [2, /^bldat$/],
    [1.8, /^(bel(eg)? ?dat(um)?( im beleg)?|doc(ument)? date( in document)?)$/],
  ],
  booked: [
    [3, new RegExp(`^(?!.*\\b(${PLANNED}|bezahlt|paid|pay\\w*)\\b)(?=.*\\b${INVOICE}\\b).*\\b${BOOKED}\\b`)],
    [3, /^(rechnungs(eingang|buchung)\w*( am)?|ir( date)?)$/],
    [2, /^(budat|buch(ungs)? ?dat(um)?( im beleg)?|(posting|pstng) date( in the document)?|gebucht( am)?|posted( on)?|booked( on)?)$/],
    [2, /^(cpudt|erf(assungs)? ?datum|erfasst( am)?|entry date|entered( on)?|tag .*erfass.*|day on which accounting document was entered)$/],
  ],
  paid: [[3, has('(augdt|bezahl\\w*|zahl(ung|tag|lauf|datum|ungs)\\w*|gezahlt|paid|payments?|pay ?date|pa?ymt|pmt|ausgleich\\w*|ausgeglichen|clear(ing|ed)|clrng|ueberwies\\w*|ueberweisung\\w*|beglichen)', `(${PLANNED}|${BY}|\\w*beleg\\w*|document|\\w*wert|value|account|konto)`)]],
  changes: [
    [3, /^((anzahl|zahl|no|number|nr|count)( (of|der|von))? )?(aenderung(en)?|changes?|korrektur(en)?|corrections?|nacharbeit(en)?|rework|revisions?)( (count|anzahl))?$/],
    [3, /^(nachtraeglich )?(geaendert|changed|modified|nachbearbeitet|corrected|korrigiert)$/],
    [3, /^(geaendert am|aenderungs ?datum( der position)?|(datum der )?(letzten?|zuletzt) (aenderung|geaendert)( (am|der position))?|last (chang|modifi)(e|ed)( (on|at|date))?|(changed|modified) (on|at)|change date|date of last change)$/],
    [2, /^(storno|storniert|cancell?ed|geloescht|deleted|loekz|l|loesch ?(kz|kennz|kennzeichen|vormerkung)( im einkaufsbeleg)?|deletion (ind(icator)?|flag)( in purchasing document)?)$/],
  ],
  orderedBy: [
    [3, new RegExp(`^(besteller(in)?|bestellt ${BY}|ordered by|(bestellung|order|po|purchase order)( (angelegt|erstellt|erfasst|created|placed))? (${BY}|creator)|purchaser|buyer( name)?|einkaeufer(in)?( name)?)$`)],
    [2, /^(ernam|angel(egt)? von|angelegt|(erstellt|erfasst|hinzugefuegt) (von|durch)|created by( user)?|name des sachbearbeiters.*|name of person who created.*)$/],
  ],
  approvedBy: [[3, /^((bestellung |order |po |purchase order )?(genehmigt|freigegeben|approved|released|freigabe|genehmigung|approval) (von|by|durch)|approver|freigeber(in)?|genehmiger(in)?)$/]],
  receivedBy: [[3, new RegExp(`^((wareneingang|we|gr|goods receipt|goods|ware|receipt)( (gebucht|erfasst|angenommen|posted|booked|received|created|entered))? ${BY}|received by|(empfangen|angenommen|erhalten|geliefert an) (von|durch)|receiver|warenannahme( (von|durch))?)$`)]],
  bookedBy: [[3, new RegExp(`^((rechnung|invoice|re|ir|rg|inv)( (gebucht|erfasst|verbucht|eingegeben|posted|booked|entered|recorded|created))? ${BY}|(ge|ver)bucht (von|durch)|(booked|posted|entered) by)$`)]],
  paidBy: [[3, new RegExp(`^((zahlung|payment|ausgleich|clearing)( (ausgefuehrt|freigegeben|gebucht|executed|released|posted|made))? ${BY}|(bezahlt|gezahlt|ausgeglichen) (von|durch)|(paid|cleared) by)$`)]],
  category: [
    [3, /^(vgabe|vorgangsart( .*)?|trans(action)? ?event( type)?.*|tr ev type|purchasing history document type)$/],
    [2.5, /^(bewtp|bty|(best(ell)?)? ?entw(icklungs?)? ?typ|(typ der )?bestellentwicklung(s ?(typ|art))?|(po|purch(ase)? order|purchasing) hist(ory)?( (category|cat|type))?)$/],
    [2, /^vorgang$/],
  ],
  movement: [[3, /^(bwart|bw ?a|beweg(ungs)? ?art( .*)?|(goods )?movement type.*|mv ?t|mvmt|mvt type|mvmt type)$/]],
  sign: [[3, /^(shkzg|soll haben.*|s ?h( ?(kennz(eichen)?|kz))?|debit credit.*|d ?c( ind(icator)?)?|dr cr.*)$/]],
  posted: [[3, /^(budat|buch(ungs)? ?dat(um)?( im beleg)?|(posting|pstng) date.*|posted on|gebucht am)$/]],
  document: [
    [3, /^(bldat|beleg ?datum im beleg|bel dat(um)?|document date in document|rechnungsdatum|invoice date)$/],
    [2.9, /^(beleg ?dat(um)?|doc(ument)? date)$/],
  ],
  entered: [[3, /^(cpudt|erf(assungs)? ?datum|erfasst( am)?|entry date|entered( on)?|day on which accounting document was entered|accounting document creation date|tag .*erfass.*|angel(egt)? am|created on)$/]],
  voucher: [[3, /^(belnr|(mat(erial)?|rechnungs|buchhaltungs) ?beleg( ?(nr|nummer))?|nummer des materialbelegs|beleg ?(nr|nummer)|(material|invoice|accounting) (document|doc)( (number|no))?|number of (material|accounting) document|doc(ument)? ?(number|no))$/]],
  reference: [[3, /^(xblnr|referenz( ?beleg)?( ?(nr|nummer))?|reference( document)?( (number|no))?|(externe )?rechnungs ?(nr|nummer)|(vendor |supplier )?invoice ?(number|no|nr))$/]],
  object: [[3, /^(objectid|object ?(id|value)|objekt ?(id|wert))$/]],
  key: [[3, /^(tabkey|table ?key|tabellen ?schluessel|schluessel der geaenderten tabellenzeile|changed table record key)$/]],
  changed: [[3, /^(fname|field ?name|feld ?name|feld|field)$/]],
}

const WHO_AND_WHAT = ['order', 'item', 'vendor', 'area', 'flow', 'type', 'value'] as const
/** These meanings count in each kind of file, the more telling ones first. */
export const MEANINGS: Record<FileKind, Meaning[]> = {
  log: ['activity', 'time', 'case', ...WHO_AND_WHAT, 'user', 'clock', 'byInvoice', 'currency'],
  history: ['category', 'movement', 'sign', 'posted', 'document', 'entered', ...WHO_AND_WHAT, 'user', 'ordered', 'paid', 'orderedBy', 'approvedBy', 'paidBy', 'changes', 'clock', 'byInvoice', 'currency', 'voucher', 'reference'],
  // A column "Bestellung" with numbers that could be either is the order number.
  items: ['order', 'ordered', 'goods', 'bill', 'booked', 'paid', ...WHO_AND_WHAT.slice(1), 'case', 'changes', 'orderedBy', 'approvedBy', 'receivedBy', 'bookedBy', 'paidBy', 'byInvoice', 'currency'],
}

/** A name that starts with "case" describes the whole item, never one event. */
const OF_CASE = /^(case|fall) /
const SAP_TABLE = /^(ekko|ekpo|ekbe|eket|ekkn|eban|rbkp|rseg|bkpf|bseg|bsak|bsik|lfa1|mseg|mkpf|t023t?|t024|cdhdr|cdpos) (?=.)/

/** Tries the name as it stands, then without what exports put around it: table, "case", unit, number. */
function readings(name: string): string[] {
  const p = plain(name)
  // This is the same field name as the creation day of an order, but here it is the last change of an item.
  if (p === 'ekpo aedat') return ['aenderungsdatum der position']
  const bare = p.replace(SAP_TABLE, '').replace(/( in)? (eur|euro|usd|chf|gbp)$/, '').replace(/ ?\d$/, '')
  const inner = bare.replace(/^(case|event|fall) (?!(id|nr|no|number|key)$)/, '')
  return [...new Set([p, bare, inner])]
}

export interface Hint {
  strength: number
  /** This is the position of the rule; the earlier one is the better of two equally strong names. */
  rank: number
}

export function hint(name: string, meaning: Meaning): Hint {
  let best: Hint = { strength: 0, rank: 0 }
  if (OF_CASE.test(plain(name)) && (meaning === 'activity' || meaning === 'time' || meaning === 'user')) return best
  for (const text of readings(name)) {
    RULES[meaning].forEach(([strength, rule], rank) => {
      if (strength > best.strength && rule.test(text)) best = { strength, rank }
    })
  }
  return best
}

const known = new Map<string, boolean>()
/** Tells whether a text is the name of a column this app has a use for. */
export function isName(text: string): boolean {
  let is = known.get(text)
  if (is === undefined) {
    is = text.length < 80 && (Object.keys(RULES) as Meaning[]).some((m) => hint(text, m).strength >= 2)
    if (known.size < 5000) known.set(text, is)
  }
  return is
}
