// The words of the interface itself. What the app says about the data lives in src/answer.

import type { Lang } from './format.ts'

type Pair = [string, string]
export const UI = {
  by: ['by', 'von'],
  contact: ['Contact', 'Kontakt'],
  colours: ['Switch between light and dark', 'Zwischen Hell und Dunkel wechseln'],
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
  failed: ['Something could not be loaded. Please reload the page.', 'Etwas konnte nicht geladen werden. Bitte laden Sie die Seite neu.'],
  drop: ['Drop it here', 'Hier loslassen'],
  stays: ['The file stays on this device.', 'Die Datei bleibt auf diesem Gerät.'],
  leave: ['Back to the public data', 'Zurück zu den öffentlichen Daten'],
  leaveShort: ['Close the file', 'Datei schließen'],
  howRead: ['How the file was read', 'So wurde die Datei gelesen'],
  tryThese: ['For example', 'Zum Beispiel'],
  instant: ['Worked out on your device. Enter shows the evidence.', 'Auf Ihrem Gerät ausgerechnet. Enter zeigt die Belege.'],

  withAi: ['with AI', 'mit KI'],
  hardOn: ['This question is new to the app. Enter sends it to Gemma 4, an AI model at Cloudflare, to be read properly.', 'Diese Frage kennt die App noch nicht. Mit Enter geht sie an Gemma 4, ein KI-Modell bei Cloudflare.'],
  hardAsk: ['This question is new to the app. An AI model can help to read it; you decide whether it may.', 'Diese Frage kennt die App noch nicht. Ein KI-Modell kann helfen, sie zu verstehen; ob es darf, entscheiden Sie.'],
  hardOff: ['The app is not sure what you mean. Enter shows its best guess.', 'Die App ist nicht sicher, was gemeint ist. Enter zeigt, wie sie es am ehesten versteht.'],
  mayTitle: ['May Gemma 4 help with this?', 'Darf Gemma 4 dabei helfen?'],
  mayRead: [
    'This question is new to the app. Gemma 4, an open AI model at Cloudflare, can work out what you mean. It gets your question and what the app has counted, nothing about you. Every number still comes from the app.',
    'Diese Frage kennt die App noch nicht. Gemma 4, ein offenes KI-Modell bei Cloudflare, kann erkennen, was Sie meinen. Es bekommt Ihre Frage und das, was die App gezählt hat, aber nichts über Sie. Die Zahlen kommen weiterhin alle von der App.',
  ],
  mayWrite: [
    'Gemma 4, an open AI model at Cloudflare, can put this into words. It gets your question and what the app has counted, nothing about you. The app checks every number in the text.',
    'Gemma 4, ein offenes KI-Modell bei Cloudflare, kann das in Worte fassen. Es bekommt Ihre Frage und das, was die App gezählt hat, aber nichts über Sie. Die App prüft jede Zahl im Text.',
  ],
  mayYes: ['Send it to Gemma 4', 'An Gemma 4 senden'],
  mayNo: ['Keep it on my device', 'Auf meinem Gerät lassen'],
  mayMore: ['What happens to it?', 'Was passiert damit?'],
  modelReads: ['Gemma 4 is reading your question', 'Gemma 4 liest Ihre Frage'],
  modelSlow: ['Gemma 4 takes longer than usual', 'Gemma 4 braucht länger als sonst'],
  giveUp: ['Show how the app understands it on its own', 'Zeigen, wie die App es allein versteht'],
  modelWrites: ['Gemma 4 is writing', 'Gemma 4 schreibt'],
  modelRead: ['Gemma 4 read this as', 'Gemma 4 versteht das als'],
  writtenBelow: ['Written by Gemma 4 from the evidence below. The app checked every number.', 'Geschrieben von Gemma 4 aus den Belegen unten. Die App hat jede Zahl geprüft.'],
  writtenHere: ['Written by Gemma 4 with the numbers of the app, which checked every one of them.', 'Geschrieben von Gemma 4 mit den Zahlen der App. Die App hat jede davon geprüft.'],
  cutOne: ['One sentence was left out because its number is not in the data.', 'Ein Satz fehlt, weil seine Zahl nicht in den Daten steht.'],
  cutTwo: ['Two sentences were left out because their numbers are not in the data.', 'Zwei Sätze fehlen, weil ihre Zahlen nicht in den Daten stehen.'],
  draft: ['Here is a draft.', 'Hier ist ein Entwurf.'],
  troubleLimit: ['Gemma 4 has used up its free answers for today.', 'Gemma 4 hat seine Gratis-Antworten für heute aufgebraucht.'],
  troubleAway: ['Gemma 4 did not answer, so this is how the app understands the question on its own.', 'Gemma 4 hat nicht geantwortet. So versteht die App die Frage allein.'],
  troubleUnread: ['Gemma 4 could not read this question either. This is as close as the app gets.', 'Auch Gemma 4 konnte die Frage nicht deuten. Näher kommt die App nicht heran.'],
  troubleText: ['Gemma 4 could not write a text just now.', 'Gemma 4 konnte gerade keinen Text schreiben.'],
  troubleUseless: ['What Gemma 4 wrote did not match the numbers, so the app threw it away.', 'Was Gemma 4 schrieb, passte nicht zu den Zahlen. Die App hat es verworfen.'],
  troubleOwnDraft: ['This is the app’s own draft.', 'Das hier ist der Entwurf der App.'],
  troubleEvidence: ['The evidence stands on its own.', 'Die Belege sprechen für sich.'],
  lost: ['The app did not understand “{}”, so the answer leaves it out.', '„{}“ hat die App nicht verstanden; die Antwort berücksichtigt es nicht.'],
  askModel: ['Ask Gemma 4, an AI model at Cloudflare', 'Gemma 4 fragen, ein KI-Modell bei Cloudflare'],
  askModelShort: ['Ask Gemma 4', 'Gemma 4 fragen'],
  mayShort: ['An AI model at Cloudflare. It gets your question, nothing about you.', 'Ein KI-Modell bei Cloudflare. Es bekommt Ihre Frage, nichts über Sie.'],
  simply: ['Explain it simply', 'Einfach erklären'],
  privacy: ['Your questions and files', 'Ihre Fragen und Dateien'],
  switch: ['Gemma 4 may help with questions the app does not know', 'Gemma 4 darf bei Fragen helfen, die die App nicht kennt'],
  asked: ['You asked', 'Ihre Frage'],
  readAs: ['Read as', 'Verstanden als'],
  next: ['Ask next', 'Weiter fragen'],
  back: ['Back to the story', 'Zurück zur Geschichte'],
  counting: ['One moment, counting # items.', 'Einen Moment, # Positionen werden gezählt.'],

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
