// The words of the interface itself. What the app says about the data lives in src/answer.

import type { Lang } from './format.ts'

type Pair = [string, string]
export const UI = {
  by: ['by', 'von'],
  contact: ['Contact', 'Kontakt'],
  toDark: ['Switch to dark colours', 'Dunkle Farben'],
  toLight: ['Switch to light colours', 'Helle Farben'],
  otherLanguage: ['Deutsch', 'English'],
  skip: ['Skip to the question field', 'Zum Fragefeld springen'],

  story: ['The story in five steps', 'Die Geschichte in fünf Schritten'],
  play: ['Play the story', 'Geschichte abspielen'],
  pause: ['Stop the story and the dots', 'Geschichte und Punkte anhalten'],

  ask: ['Ask anything about this process', 'Fragen Sie etwas zu diesem Prozess'],
  askShort: ['Ask anything', 'Fragen Sie etwas'],
  askFile: ['Ask anything about your file', 'Fragen Sie etwas zu Ihrer Datei'],
  send: ['Send the question', 'Frage absenden'],
  own: ['Use your own file', 'Eigene Datei öffnen'],
  ownShort: ['Your own file', 'Eigene Datei'],
  leave: ['Back to the public data', 'Zurück zu den öffentlichen Daten'],
  leaveShort: ['Close the file', 'Datei schließen'],
  howRead: ['How the file was read', 'So wurde die Datei gelesen'],
  tryThese: ['For example', 'Zum Beispiel'],
  instant: ['Enter shows the evidence', 'Enter zeigt die Belege'],
  asked: ['You asked', 'Ihre Frage'],
  readAs: ['Read as', 'Verstanden als'],
  next: ['Ask next', 'Weiter fragen'],
  back: ['Back to the story', 'Zurück zur Geschichte'],
  thinking: ['Counting', 'Wird gezählt'],
  loading: ['Loading the items', 'Die Positionen werden geladen'],

  guess: ['A guess, not in the data', 'Vermutung, steht nicht in den Daten'],
  copy: ['Copy the text', 'Text kopieren'],
  copied: ['Copied', 'Kopiert'],
  mail: ['Open in your email program', 'Im E-Mail-Programm öffnen'],
  asTable: ['Show as a table', 'Als Tabelle zeigen'],

  whatIf: ['Switch the measures on and off', 'Maßnahmen ein- und ausschalten'],
  out: ['still out of line', 'noch aus der Reihe'],
  addFix: ['Try a measure of your own', 'Eigene Maßnahme ausprobieren'],

  close: ['Close', 'Schließen'],
  number: ['Where this number comes from', 'Woher diese Zahl kommt'],
  meaning: ['What it means', 'Was sie bedeutet'],
  how: ['How it is counted', 'Wie gezählt wird'],
  rows: ['The items behind it', 'Die Positionen dahinter'],
  moreRows: ['Show other items', 'Andere Positionen zeigen'],
  sapTables: ['Where the fields live in SAP', 'Wo die Felder in SAP stehen'],

  noScript: [
    'This page draws 251,646 purchase order items with JavaScript. The numbers and the method are also in the repository.',
    'Diese Seite zeichnet 251.646 Bestellpositionen mit JavaScript. Die Zahlen und die Methode stehen auch im Repository.',
  ],
} satisfies Record<string, Pair>

export type UiKey = keyof typeof UI
export const ui = (key: UiKey, lang: Lang): string => UI[key][lang === 'de' ? 1 : 0]
