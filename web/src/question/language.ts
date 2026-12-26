// Answers come in the language of the question, whatever language the page is set to.

import type { Lang } from '../text/format.ts'

const GERMAN = new Set(
  `der die das den dem des ein eine einen einem einer und oder aber wenn weil dass ob ist sind war waren wird werden wurde wurden hat haben hatte kann koennen koennte sollte sollten muss muessen
  wer wie wo wann warum wieso weshalb woran womit welche welcher welches welchen wieviel viele viel nicht kein keine keinen mit ohne fuer von vom zum zur bei beim nach vor aus auf im ins am ueber unter zwischen
  ich wir ihr sie uns unser unsere unseren unserem mein meine mir mich es man gibt gibts gab noch schon nur auch mehr weniger bitte danke hallo zeig zeige nenn schreib erklaer fass erstelle stell angenommen waere waeren wuerde wuerden
  lieferant lieferanten warengruppe warengruppen bestellung bestellungen rechnung rechnungen zahlung ware wareneingang nacharbeit nacharbeitsquote durchlaufzeit funktionstrennung positionen position anteil quote hoch lange dauert problem probleme meisten
  satz saetze saetzen zwei drei vier sechs zusammen stichpunkte stichpunkten kurz kurze kurzen einfach einfache einfachen
  sich oft preis preise menge mengen aendern aendert laeuft laufen schief falsch fehler schuld grund gruende sehr ganz gut schlecht hoch niedrig besser schlechter schneller langsamer wenig pro je seit durch gegen waehrend dort hier da jetzt dann also doch mal eben denn bloss etwas jemand niemand alle alles andere anderen jeder jede jedes diese dieser dieses diesem diesen solche
  bestellen bestellt bezahlen bezahlt zahlen zahlt liefert liefern geliefert kaufen kauft gekauft machen macht gemacht tun geht gehen kommt kommen passiert bleibt bleiben dauern gedauert brauchen braucht sagen sag wissen weiss sehen siehst siehe finden helfen hilft lohnt bringt klappt stimmt
  monat monate monaten jahr jahre woche wochentag tag tage tagen zeit geld leute mitarbeiter firma unternehmen einkauf einkaeufer verkauf vertrieb verpackung logistik ware waren sache sachen beispiel uebersicht bericht zusammenfassung folie mail
  groesste groessten hoechsten schlimmste schlimmsten beste besten wenigsten haeufig haeufigsten zuerst erstes wichtigste wichtigsten ja nein genau eigentlich ueberhaupt wirklich wozu wofuer womit wodurch worauf
  in an gehts wars ists hats moechte moechten darf duerfen soll sollen wuerdest koenntest kannst bist hast
  er kennt kennen hilfe helft telefonnummer lebenslauf wohnt studiert guten moin servus bedeutet heisst kostet spricht sprechen konsignation zahlsperre lohnbearbeitung rahmenbestellung datei daten frage fragen groesste hoechste sucht`.split(/\s+/),
)
const ENGLISH = new Set(
  `the an of and or but if because that whether is are were will would has have had can could should must do does did
  whos hows wheres
  isnt arent dont doesnt cant wont im ive id youre youve were weve theyre thats
  how much often far fast long late early big small high low good bad better worse faster slower first last next every each some any no yes just really actually about against during than then here now all everything anything something nothing someone nobody anyone
  buy buys bought pay pays paid ship deliver delivers delivered make makes made do doing get gets got getting go goes going went come comes came work works happen happened look looks help helps mean means matter matters fix fixed change changed changes
  month months year week weekday day days time money people team company boss example overview slide numbers number data
  who how where when why which what whats much many not no with without for from by at before after on to in into over under between
  we our us you your me my it its there this these those they them still already only also more less most least please thanks hello show list tell give write explain summarize suppose imagine
  sentence sentences two three four five sum short simple bullet bullets
  vendor vendors supplier suppliers area areas order orders invoice invoices payment goods receipt rework rate items item share long take takes happens happen worst best highest lowest`.split(/\s+/),
)

/** The language of a question that `normal()` has prepared; undefined when nothing gives it away. */
export function languageOf(text: string): Lang | undefined {
  let de = 0
  let en = 0
  // "Was" opens a question in both languages: "Was ist ...?" and "Was it ...?"
  const was = /^ (?:und |and )?was (\S+)/.exec(text)
  if (was) /^(?:the|there|it|this|that|he|she|any\w*|an?|our|all|everything|every)$/.test(was[1]) ? en++ : (de += /^(?:ist|sind|war|waren|heisst|bedeutet|kann|macht)$/.test(was[1]) ? 2 : 1)
  for (const w of text.split(' ')) {
    // Words both languages share ("in", "was", "die") must not decide on their own.
    if (GERMAN.has(w)) de += ENGLISH.has(w) ? 0.5 : 1
    if (ENGLISH.has(w)) en += GERMAN.has(w) ? 0.5 : 1
    // Endings no English word has.
    if (!GERMAN.has(w) && !ENGLISH.has(w) && w.length > 5 && /(?:ungen|keiten?|heiten?|lich(?:e[nmrs]?)?|isch(?:e[nmrs]?)?|ieren|iert|schaft(?:en)?|chen|ung|igkeit)$/.test(w)) de += 0.5
  }
  return de === en ? undefined : de > en ? 'de' : 'en'
}
