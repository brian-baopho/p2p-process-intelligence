// Texts to take along: a summary for the management, an email to a vendor, an agenda, an
// explanation in plain words. Every number in them is counted here; the language model may later
// rephrase the text, but it cannot change a number (see src/ai/guard.ts).

import type { Check } from '../data/items.ts'
import { groups, property, rate, share, type ShareId } from '../engine/measure.ts'
import { select, type Filter } from '../engine/select.ts'
import { whatIf } from '../engine/whatif.ts'
import { concentration, outliers } from '../engine/why.ts'
import { plain, r, type Rich } from '../text/rich.ts'
import type { Piece } from './counts.ts'
import { kindsOf, levers, leverSummary, ordersIn, rulesOf, striking, waitPattern } from './causes.ts'
import { fieldPicture, isCheck, isVendor, linePicture, maskOf, shown } from './kit.ts'
import { inScope, scopeName } from './phrases.ts'
import { askAbout, askFix, askMail, asks } from './questions.ts'
import type { Ctx, Step } from './types.ts'
import { cap, measureWords, RULES, say, stepWords } from './words.ts'

type Write = Extract<Step, { kind: 'write' }>

const list = (parts: Rich[], c: Ctx): Rich => parts.flatMap((x, k) => [...(k ? [k === parts.length - 1 ? (c.lang === 'de' ? ' und ' : ' and ') : ', '] : []), ...x])

/** The biggest problems with their numbers and where they sit, one paragraph each. */
export function risks(c: Ctx, where: Filter, most = 3): Rich[] {
  const { items, lang, f } = c
  const de = lang === 'de'
  const mask = maskOf(c, where)
  return items.checks
    .map((k) => ({ k, s: share(items, k, mask) }))
    .filter((x) => x.s.hit > 0)
    .sort((a, b) => b.s.hit - a.s.hit)
    .slice(0, most)
    .map(({ k }): Rich => {
      const w = measureWords(k)
      const n = shown(c, k, 'count', where)
      const p = shown(c, k, 'share', where)
      const vendors = concentration(items, k, 'vendor', 0.5, where)
      const lead = vendors.groups[0]
      const one = lead && lead.hit > 0.25 * vendors.total
      const usual = rate(share(items, k, mask))
      const area = where.length ? undefined : outliers(items, k, groups(items, 'area'), undefined, usual).filter((x) => x.base >= 100)[0]
      const where1: Rich = one
        ? de
          ? r`${f.pct(lead.hit / vendors.total, 0)} davon entfallen auf einen einzigen Lieferanten, ${lead.name}`
          : r`${f.pct(lead.hit / vendors.total, 0)} of them come from a single vendor, ${lead.name}`
        : de
          ? r`die Hälfte davon verteilt sich auf ${f.int(vendors.count)} Lieferanten`
          : r`half of them come from ${f.int(vendors.count)} vendors`
      const area1: Rich = area && area.extra > 0 ? (de ? r`; am höchsten über dem Schnitt liegt ${area.name} mit ${shown(c, k, 'share', [{ by: 'area', is: [area.name] }], rate(area))}` : r`; furthest above average is ${area.name} with ${shown(c, k, 'share', [{ by: 'area', is: [area.name] }], rate(area))}`) : []
      return de ? r`${cap(say(w.topic, lang))}: ${n} Positionen (${p}); ${where1}${area1}.` : r`${cap(say(w.topic, lang))}: ${n} items (${p}); ${where1}${area1}.`
    })
}

export function write(c: Ctx, s: Write): Piece {
  const made = { summary, mail, agenda, simple }[s.what](c, s)
  return { ...made, body: made.body ?? [], next: made.next ?? [] }
}

type Text = Omit<Piece, 'body' | 'next'> & { body?: Rich[]; next?: string[] }

function summary(c: Ctx, s: Write): Text {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const fixes = where.length ? [] : levers(items)
  const o = fixes.length ? whatIf(items, fixes) : null
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const list1 = risks(c, where)
  const letter: Rich[] = de
    ? [
        r`Einkauf 2018${where.length ? `, ${scopeName(where, lang)}` : ''}: die ${list1.length === 1 ? 'größte Schwachstelle' : `${f.word(list1.length)} größten Risiken`}`,
        r`Von ${shown(c, 'items', 'count', where)} Bestellpositionen${scope} hatten ${shown(c, 'problem', 'count', where)} mindestens ein Problem (${shown(c, 'problem', 'share', where)}).`,
        ...list1.map((x, k): Rich => [`${k + 1}. `, ...x]),
        ...(o ? [r`Empfehlung: ${leverSummary(c, fixes)} zuerst. Eine Person darf nicht mehr zwei unvereinbare Schritte buchen, und mit wenigen auffälligen Lieferanten werden Menge, Preis und Bestellweg geklärt. Damit kämen rechnerisch ${f.int(o.back)} Positionen wieder in Ordnung.`] : []),
        r`Nicht in den Daten: Beträge in Euro und die Gründe hinter den Änderungen. Ein Betrag für die mögliche Ersparnis wäre deshalb geraten.`,
      ]
    : [
        r`Purchasing in 2018${where.length ? `, ${scopeName(where, lang)}` : ''}: the ${list1.length === 1 ? 'main risk' : `${f.word(list1.length)} biggest risks`}`,
        r`Of ${shown(c, 'items', 'count', where)} order items${scope}, ${shown(c, 'problem', 'count', where)} had at least one problem (${shown(c, 'problem', 'share', where)}).`,
        ...list1.map((x, k): Rich => [`${k + 1}. `, ...x]),
        ...(o ? [r`Recommendation: start with ${leverSummary(c, fixes)}. One person may no longer book two steps that do not belong together, and quantity, price and ordering are settled with the few vendors that stand out. By count, that would put ${f.int(o.back)} items right.`] : []),
        r`Not in the data: amounts in euros and the reasons behind the changes. Any figure for possible savings would be a guess.`,
      ]
  return {
    headline: de ? ['Hier ist eine Zusammenfassung zum Weitergeben.'] : ['Here is a summary to pass on.'],
    letter,
    picture: where.length ? fieldPicture(c, 'problem', where) : linePicture(c),
    next: asks(lang, 'first', 'simple'),
  }
}

function mail(c: Ctx, s: Write): Text {
  const { items, lang, f } = c
  const de = lang === 'de'
  let where = s.where
  let vendor = where.find((x) => isVendor(x) && !x.not) as { is: string[] } | undefined
  const m0 = s.measure && isCheck(s.measure) ? s.measure : undefined
  if (!vendor) {
    // Nobody named: write to the vendor with the most cases.
    const id: ShareId = m0 ?? 'problem'
    const top = concentration(items, id, 'vendor', 0.5, where).groups[0]
    vendor = { is: [top.name] }
    where = [...where, { by: 'vendor', is: [top.name] }]
  }
  const name = vendor.is[0]
  const own: Filter = [{ by: 'vendor', is: vendor.is }]
  const m: Check = m0 ?? striking(c, own)
  const mask = select(items, own)
  const { hit } = property(items, m)
  const cases = mask.map((x, i) => x & hit[i])
  const orders = ordersIn(items, cases)
  const n = shown(c, m, 'count', own)
  const p = shown(c, m, 'share', own)
  const base = shown(c, m, 'base', own)
  const subject: Record<Check, [string, string]> = {
    changed: ['Our orders with you: many corrections after ordering', 'Unsere Bestellungen bei Ihnen: viele nachträgliche Korrekturen'],
    early: ['Invoices that reach us before the order', 'Rechnungen, die vor der Bestellung bei uns eingehen'],
    duties: ['Goods receipt for our orders with you', 'Wareneingang zu unseren Bestellungen bei Ihnen'],
    prepaid: ['Payments before the goods arrive', 'Zahlungen vor dem Wareneingang'],
  }
  const kinds = m === 'changed' ? kindsOf(c, own).slice(0, 2) : []
  const wait = items.times ? shown(c, 'order_goods', 'median', own) : null
  const gap = m === 'early' && items.times ? shown(c, 'bill_order', 'median', [...own, { check: 'early' }]) : null
  const what: Rich = (
    {
      changed: () =>
        de
          ? r`wir haben unsere Bestellungen aus 2018 ausgewertet. Bei ${n} von ${base} Positionen (${p}) mussten wir nach der Bestellung etwas korrigieren${kinds.length ? r`, meist: ${list(kinds.map((k) => r`${say(stepWords(k.name).event, lang)} (${shown(c, k.m, 'count', own, k.n)})`), c)}` : ''}.${wait ? r` Von der Bestellung bis zum Wareneingang vergehen im Median ${wait}.` : ''}`
          : r`we have reviewed our orders from 2018. On ${n} of ${base} items (${p}) something had to be corrected after ordering${kinds.length ? r`, mostly: ${list(kinds.map((k) => r`${say(stepWords(k.name).event, lang).toLowerCase()} (${shown(c, k.m, 'count', own, k.n)})`), c)}` : ''}.${wait ? r` It takes ${wait} (median) from our order to the goods receipt.` : ''}`,
      early: () =>
        de
          ? r`wir haben unsere Bestellungen aus 2018 ausgewertet. Bei ${n} von ${base} Positionen (${p}) ist Ihre Rechnung älter als unsere Bestellung${gap ? r`, im Median um ${gap}` : ''}${orders ? `. Betroffen sind ${f.int(orders)} Bestellungen` : ''}.`
          : r`we have reviewed our orders from 2018. On ${n} of ${base} items (${p}) your invoice is dated before our order${gap ? r`, by ${gap} (median)` : ''}${orders ? `. This affects ${f.int(orders)} orders` : ''}.`,
      duties: () =>
        de
          ? r`wir prüfen gerade, wie unsere Bestellungen aus 2018 abgewickelt wurden. Bei ${n} von ${base} Positionen (${p}) hat auf unserer Seite dieselbe Person zwei Schritte erledigt, die getrennt gehören. Das liegt nicht an Ihnen, wir brauchen aber Ihre Hilfe bei den Belegen.`
          : r`we are checking how our orders from 2018 were handled. On ${n} of ${base} items (${p}) the same person on our side did two steps that belong in different hands. This is not your doing, but we need your help with the documents.`,
      prepaid: () =>
        de
          ? r`wir haben unsere Bestellungen aus 2018 ausgewertet. Bei ${n} von ${base} bezahlten Positionen (${p}) ging unsere Zahlung raus, bevor der Wareneingang gebucht war.`
          : r`we have reviewed our orders from 2018. On ${n} of ${base} paid items (${p}) our payment went out before the goods receipt was booked.`,
    } satisfies Record<Check, () => Rich>
  )[m]()
  const ask: Record<Check, [string[], string[]]> = {
    changed: [
      ['Which of these changes start on your side, for example because of pack sizes or price lists?', 'Could you confirm quantity and price within a few days of our order?', 'Would a framework agreement with fixed prices and call-offs help?'],
      ['Welche dieser Änderungen gehen von Ihnen aus, etwa wegen Verpackungseinheiten oder Preislisten?', 'Können Sie Menge und Preis innerhalb weniger Tage nach unserer Bestellung bestätigen?', 'Würde ein Rahmenvertrag mit festen Preisen und Abrufen helfen?'],
    ],
    early: [
      ['How do our orders reach you today: by phone, by email, or without an order number?', 'Would a framework order help, so that you can invoice against one number?'],
      ['Wie erreichen Sie unsere Aufträge heute: per Telefon, per E-Mail oder ohne Bestellnummer?', 'Würde eine Rahmenbestellung helfen, damit Sie immer auf dieselbe Nummer abrechnen können?'],
    ],
    duties: [
      ['Could you send us the delivery notes for these orders?', 'Who on our side usually signs for your deliveries?'],
      ['Können Sie uns die Lieferscheine zu diesen Bestellungen schicken?', 'Wer nimmt Ihre Lieferungen bei uns in der Regel an?'],
    ],
    prepaid: [
      ['Were prepayments agreed for these orders?', 'Could you send us the delivery dates, so that we can check our goods receipts?'],
      ['Waren für diese Bestellungen Anzahlungen vereinbart?', 'Können Sie uns die Lieferdaten schicken, damit wir unsere Wareneingänge prüfen können?'],
    ],
  }
  const letter: Rich[] = de
    ? [
        r`Betreff: ${subject[m][1]}`,
        ['Guten Tag,'],
        what,
        ...(m === 'early' ? [['Unsere Bitte: Schicken Sie Ihre Rechnung künftig erst, wenn Ihnen unsere Bestellung vorliegt, und geben Sie die Bestellnummer an. Nur so können wir pünktlich prüfen und zahlen.']] : []),
        [`Wir möchten das gemeinsam einfacher machen. Dazu ${ask[m][1].length === 2 ? 'zwei' : 'drei'} kurze Fragen:`],
        ...ask[m][1].map((x): Rich => [`– ${x}`]),
        ['Gern schicken wir Ihnen die Liste der betroffenen Bestellungen. Passt Ihnen ein kurzes Telefonat in der nächsten Woche?'],
        ['Mit freundlichen Grüßen'],
        ['[Ihr Name]'],
      ]
    : [
        r`Subject: ${subject[m][0]}`,
        ['Hello,'],
        what,
        ...(m === 'early' ? [['Our request: from now on, please send your invoice only once you have our purchase order, and quote the order number. That is the only way we can check and pay on time.']] : []),
        [`We would like to make this easier for both sides. ${ask[m][0].length === 2 ? 'Two' : 'Three'} short questions:`],
        ...ask[m][0].map((x): Rich => [`– ${x}`]),
        ['We are happy to send you the list of orders. Would a short call next week suit you?'],
        ['Kind regards'],
        ['[Your name]'],
      ]
  return {
    headline: de ? r`Ein Entwurf an ${name}, mit den Zahlen aus den Daten.` : r`A draft to ${name}, with the numbers from the data.`,
    letter,
    note: de ? ['Der Name des Lieferanten ist in den Daten anonymisiert. Warum es so läuft, steht nicht in den Daten, deshalb fragt die E-Mail danach und behauptet nichts.'] : ['The vendor’s name is anonymised in the data. Why it happens is not recorded, so the email asks instead of claiming.'],
    picture: fieldPicture(c, m, own),
    next: [askAbout(name, 'vendor', lang), askFix(m, own, lang)],
  }
}

function agenda(c: Ctx, s: Write): Text {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const minutes = s.minutes ?? 30
  const m: ShareId = s.measure && (isCheck(s.measure) || s.measure === 'problem') ? s.measure : where.length ? striking(c, where) : 'problem'
  const id: ShareId = m === 'problem' ? 'problem' : m
  const w = measureWords(id)
  const vendors = concentration(items, id, 'vendor', 0.5, where)
  const top = vendors.groups.slice(0, 3)
  const kinds = kindsOf(c, where).slice(0, 3)
  const rules = rulesOf(c, where).slice(0, 2)
  const named = top.map((x) => r`${x.name} (${shown(c, id, 'count', [...where, { by: 'vendor', is: [x.name] }], x.hit)})`)
  const what =
    id === 'duties'
      ? rules.map((x) => r`${RULES[x.k].name[de ? 1 : 0]} (${shown(c, x.m, 'count', where, x.n)})`)
      : kinds.map((k) => r`${say(stepWords(k.name).event, lang)} (${shown(c, k.m, 'count', where, k.n)})`)
  const slot = (a: number, b: number) => (de ? `${Math.round(a * minutes)}.–${Math.round(b * minutes)}. Minute` : `Minutes ${Math.round(a * minutes)} to ${Math.round(b * minutes)}`)
  const half = whatIf(items, [{ check: isCheck(id) ? id : 'changed', where, part: 0.5 }])
  const title = say(w.title, lang)
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const letter: Rich[] = de
    ? [
        r`${minutes} Minuten: ${title}${scope}`,
        r`${slot(0, 1 / 6)}: Wo wir stehen. ${shown(c, id, 'count', where)} von ${shown(c, id, 'base', where)} Positionen ${say(w.did, lang)} (${shown(c, id, 'share', where)}, im ganzen Unternehmen ${shown(c, id, 'share')}).`,
        r`${slot(1 / 6, 0.5)}: Was genau passiert. ${list(what, c)}. Frage an die Runde: Was davon hätte man bei der Bestellung schon wissen können?`,
        r`${slot(0.5, 5 / 6)}: Bei wem. ${list(named, c)} haben die meisten Fälle, ${f.int(vendors.count)} Lieferanten machen die Hälfte aus. Wer spricht mit wem?`,
        r`${slot(5 / 6, 1)}: Was wir beschließen. Eine Maßnahme, eine verantwortliche Person, ein Datum. Zum Vergleich: Halb so viele Fälle brächten ${f.int(half.back)} Positionen ganz in Ordnung.`,
        r`Vorab klären: Die Daten zeigen nicht, warum geändert wurde. Bitte drei bis fünf Beispiele aus dem Alltag mitbringen.`,
      ]
    : [
        r`${minutes} minutes: ${title}${scope}`,
        r`${slot(0, 1 / 6)}: where we stand. ${shown(c, id, 'count', where)} of ${shown(c, id, 'base', where)} items ${say(w.did, lang)} (${shown(c, id, 'share', where)}, against ${shown(c, id, 'share')} in the whole company).`,
        r`${slot(1 / 6, 0.5)}: what exactly happens. ${list(what, c)}. Question to the room: what could we have known when we ordered?`,
        r`${slot(0.5, 5 / 6)}: with whom. ${list(named, c)} have the most cases, and ${f.int(vendors.count)} vendors make up half. Who talks to whom?`,
        r`${slot(5 / 6, 1)}: what we decide. One measure, one person in charge, one date. For scale: half as many cases would put ${f.int(half.back)} items completely right.`,
        r`Before the meeting: the data does not say why things were changed. Please bring three to five examples from daily work.`,
      ]
  return {
    headline: de ? r`Eine Agenda für ${minutes} Minuten, mit den Zahlen, die auf den Tisch gehören.` : r`An agenda for ${minutes} minutes, with the numbers that belong on the table.`,
    letter,
    picture: fieldPicture(c, id, where),
    next: top[0] ? [askMail(top[0].name, lang)] : [],
  }
}

function simple(c: Ctx, s: Write): Text {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const p = share(items, 'problem', maskOf(c, where))
  const ofTen = Math.round(rate(p) * 10)
  const wait = waitPattern(c, 'changed')
  const letter: Rich[] = de
    ? [
        r`Eine Firma, die Farbe herstellt, kauft jedes Jahr ganz viele Dinge ein: Dosen, Pulver, Lkw-Fahrten. Jeder Einkauf läuft wie bei einer Pizza: Man bestellt, die Pizza kommt, dann kommt die Rechnung, dann bezahlt man.`,
        r`Hier siehst du ${shown(c, 'items', 'count', where)} solche Einkäufe. Von zehn laufen ${f.word(10 - ofTen)} glatt. Bei ${ofTen === 1 ? 'einem' : f.word(ofTen)} geht etwas durcheinander.`,
        r`Meistens ändert jemand hinterher die Bestellung: doch zwei Pizzen statt einer. Das ist ${shown(c, 'changed', 'count', where)}-mal passiert.${wait ? ' Und je länger man auf die Pizza wartet, desto öfter ändert man die Bestellung noch einmal.' : ''}`,
        r`Manchmal hat auch ein und dieselbe Person bestellt und gesagt „Ist angekommen!“. Besser ist, wenn das zwei verschiedene machen. Dann kann niemand schummeln.`,
      ]
    : [
        r`A company that makes paint buys lots of things every year: cans, powder, trips by lorry. Every purchase works like a pizza: you order, the pizza comes, then the bill comes, then you pay.`,
        r`Here you can see ${shown(c, 'items', 'count', where)} of these purchases. Out of ten, ${f.word(10 - ofTen)} go smoothly. With ${ofTen === 1 ? 'one' : f.word(ofTen)} something gets mixed up.`,
        r`Most of the time somebody changes the order afterwards: two pizzas after all, not one. That happened ${shown(c, 'changed', 'count', where)} times.${wait ? ' And the longer you wait for the pizza, the more often you change the order again.' : ''}`,
        r`Sometimes the very same person placed the order and said "it has arrived!". It is better when two different people do that. Then nobody can cheat.`,
      ]
  return {
    headline: de ? ['Ganz einfach gesagt:'] : ['In very simple words:'],
    letter,
    picture: linePicture(c),
    next: asks(lang, 'first', 'biggest'),
  }
}

export const lettersText = (letter: Rich[]) => letter.map(plain).join('\n\n')
