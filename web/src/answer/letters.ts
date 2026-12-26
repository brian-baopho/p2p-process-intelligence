// Texts to take along: a summary for the management, an email to a vendor, an agenda, an
// explanation in plain words. Every number in them is counted here. For a special form or tone the
// language model gets these lines as facts, and its text is checked against them (src/ai/write.ts).

import type { Check } from '../data/items.ts'
import { groups, property, rate, share, type ShareId, type SpanId } from '../engine/measure.ts'
import { run } from '../engine/query.ts'
import { select, type Filter } from '../engine/select.ts'
import { whatIf } from '../engine/whatif.ts'
import { concentration, drivers, outliers } from '../engine/why.ts'
import { plain, r, type Rich } from '../text/rich.ts'
import type { Piece } from './counts.ts'
import { kindsOf, levers, leverSummary, ordersIn, rulesOf, striking, waitPattern } from './causes.ts'
import { fieldPicture, isCheck, isVendor, joinRich, linePicture, maskOf, shown } from './kit.ts'
import { period } from './period.ts'
import { happened, inScope, scopeName } from './phrases.ts'
import { askAbout, askFix, askMail, asks, askWhy } from './questions.ts'
import type { Ctx, Step } from './types.ts'
import { cap, measureWords, RULES, say, stepWords, type Pair } from './words.ts'

type Write = Extract<Step, { kind: 'write' }>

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
      const one = lead && vendors.groups.length > 1 && lead.hit > 0.25 * vendors.total
      const usual = rate(share(items, k, mask))
      const area = where.length ? undefined : outliers(items, k, groups(items, 'area'), undefined, usual).filter((x) => x.base >= 100)[0]
      const where1: Rich = one
        ? de
          ? r`; ${f.pct(lead.hit / vendors.total, 0)} davon entfallen auf einen einzigen Lieferanten, ${lead.name}`
          : r`; ${f.pct(lead.hit / vendors.total, 0)} of them come from a single vendor, ${lead.name}`
        : vendors.groups.length < 2
          ? []
          : de
            ? r`; die Hälfte davon entfällt auf ${f.int(vendors.count)} Lieferanten`
            : r`; half of them come from ${f.int(vendors.count)} vendors`
      const area1: Rich = area && area.extra > 0 ? (de ? r`; am weitesten über dem Schnitt liegt ${area.name} mit ${shown(c, k, 'share', [{ by: 'area', is: [area.name] }], rate(area))}` : r`; furthest above average is ${area.name} with ${shown(c, k, 'share', [{ by: 'area', is: [area.name] }], rate(area))}`) : []
      // Not everybody who gets the text knows these two terms.
      const what =
        k === 'changed'
          ? de ? r`${n} Positionen (${p}) wurden nach der Bestellung korrigiert` : r`${n} items (${p}) were corrected after ordering`
          : k === 'duties'
            ? de ? r`Bei ${n} Positionen (${p}) hat eine Person zwei Aufgaben erledigt, die in verschiedene Hände gehören` : r`in ${n} items (${p}) one person did two jobs that belong in different hands`
            : de ? r`${n} Positionen (${p})` : r`${n} items (${p})`
      return r`${cap(say(w.topic, lang))}: ${what}${where1}${area1}.`
    })
}

export function write(c: Ctx, s: Write): Piece {
  const id: ShareId = s.measure && isCheck(s.measure) ? s.measure : 'problem'
  const { hit, base } = share(c.items, id, maskOf(c, s.where))
  if (!hit && s.what !== 'simple') {
    const de = c.lang === 'de'
    const none = happened(id, [`0 ${de ? 'von' : 'of'} ${c.f.int(base)} ${de ? 'Positionen' : 'items'}`], c.lang, { also: s.where.length ? inScope(s.where, c.lang) : '' })
    return {
      headline: r`${de ? 'Dazu gibt es nichts zu schreiben' : 'There is nothing to write about'}: ${none}.`,
      body: [],
      next: asks(c.lang, 'biggest'),
    }
  }
  const made = { summary, mail, agenda, simple }[s.what](c, s)
  return { ...made, body: made.body ?? [], next: made.next ?? [] }
}

type Text = Omit<Piece, 'body' | 'next'> & { body?: Rich[]; next?: string[] }

/** One problem in three or four sentences: how often, compared with what, where it sits, what is unknown. */
function short(c: Ctx, where: Filter, m: Check): Text {
  const { items, lang, f } = c
  const de = lang === 'de'
  const did = say(measureWords(m).did, lang)
  const mask = maskOf(c, where)
  const inside = share(items, m, mask)
  const all = share(items, m)
  const outside = { hit: all.hit - inside.hit, base: all.base - inside.base }
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const d = drivers(items, m, 'vendor', where)
  const letter: Rich[] = [
    de
      ? r`${happened(m, r`${shown(c, m, 'count', where)} von ${shown(c, m, 'base', where)} Positionen`, lang, { lead: cap(period(c).when), also: scope })}. Das sind ${shown(c, m, 'share', where)}${where.length ? r`, sonst sind es ${f.pct(rate(outside))}` : ''}.`
      : r`${cap(period(c).when)}, ${shown(c, m, 'count', where)} of ${shown(c, m, 'base', where)} items${scope} ${did}. That is ${shown(c, m, 'share', where)}${where.length ? r`, against ${f.pct(rate(outside))} elsewhere` : ''}.`,
  ]
  if (where.length && d && d.explains && d.few.length && d.few.length <= 8) {
    const names = f.list(d.few.map((x) => x.name))
    const without = shown(c, m, 'share', [...where, { by: 'vendor', is: d.few.map((x) => x.name), not: true }], d.without)
    letter.push(
      de
        ? r`Es liegt an ${d.few.length === 1 ? 'einem einzigen Lieferanten' : `${f.word(d.few.length)} Lieferanten`} (${names}): Ohne ${d.few.length === 1 ? 'ihn' : 'sie'} wären es ${without}.`
        : r`It comes down to ${d.few.length === 1 ? 'a single vendor' : `${f.word(d.few.length)} vendors`} (${names}): without ${d.few.length === 1 ? 'it' : 'them'} it would be ${without}.`,
    )
  } else {
    const half = concentration(items, m, 'vendor', 0.5, where)
    if (half.groups.length) letter.push(
      de
        ? r`Die Hälfte der Fälle kommt von ${f.int(half.count)} von ${f.int(half.of)} Lieferanten, allen voran ${half.groups[0].name} (${shown(c, m, 'count', [...where, { by: 'vendor', is: [half.groups[0].name] }], half.groups[0].hit)}).`
        : r`Half of the cases come from ${f.int(half.count)} of ${f.int(half.of)} vendors, first of all ${half.groups[0].name} (${shown(c, m, 'count', [...where, { by: 'vendor', is: [half.groups[0].name] }], half.groups[0].hit)}).`,
    )
  }
  letter.push([
    de
      ? 'Warum es so ist, steht nicht in den Daten; das müssen Gespräche mit den Beteiligten klären.'
      : 'Why it happens is not in the data; that takes a talk with the people involved.',
  ])
  return {
    headline: de ? ['Kurz gefasst, zum Weitergeben:'] : ['In short, to pass on:'],
    letter,
    picture: where.length ? fieldPicture(c, m, where) : linePicture(c, { only: m }),
    next: [askWhy(m, where, lang), askFix(m, where, lang)],
  }
}

function summary(c: Ctx, s: Write): Text {
  if (s.to === 'boss') return toBoss(c, s)
  if (s.lines) return inLines(c, s, s.lines)
  if (s.measure && isCheck(s.measure)) return short(c, s.where, s.measure)
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const fixes = where.length ? [] : levers(items)
  const o = fixes.length ? whatIf(items, fixes) : null
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const list1 = risks(c, where)
  const p = period(c)
  const letter: Rich[] = de
    ? [
        r`Einkauf${p.name && ` ${p.name}`}${where.length ? `, ${scopeName(where, lang)}` : ''}: die ${list1.length === 1 ? 'größte Schwachstelle' : `${f.word(list1.length)} größten Risiken`}`,
        r`Von ${shown(c, 'items', 'count', where)} Bestellpositionen${scope} hatten ${shown(c, 'problem', 'count', where)} mindestens ein Problem (${shown(c, 'problem', 'share', where)}).`,
        ...list1.map((x, k): Rich => [`${k + 1}. `, ...x]),
        ...(o ? [r`Empfehlung: ${leverSummary(c, fixes)} zuerst. Niemand bucht mehr zwei Schritte, die in verschiedene Hände gehören, und mit den wenigen auffälligen Lieferanten werden Menge, Preis und Bestellweg geklärt. Damit kämen rechnerisch ${f.int(o.back)} Positionen wieder in Ordnung.`] : []),
        r`Nicht in den Daten: Beträge in Euro und die Gründe hinter den Änderungen. Ein Betrag für die mögliche Ersparnis wäre deshalb geraten.`,
      ]
    : [
        r`Purchasing${p.name && ` ${p.when}`}${where.length ? `, ${scopeName(where, lang)}` : ''}: the ${list1.length === 1 ? 'main risk' : `${f.word(list1.length)} biggest risks`}`,
        r`Of ${shown(c, 'items', 'count', where)} order items${scope}, ${shown(c, 'problem', 'count', where)} had at least one problem (${shown(c, 'problem', 'share', where)}).`,
        ...list1.map((x, k): Rich => [`${k + 1}. `, ...x]),
        ...(o ? [r`Recommendation: start with ${leverSummary(c, fixes)}. Nobody books two steps that belong in different hands any more, and quantity, price and ordering are settled with the few vendors that stand out. By count, that would put ${f.int(o.back)} items right.`] : []),
        r`Not in the data: amounts in euros and the reasons behind the changes. Any figure for possible savings would be a guess.`,
      ]
  return {
    headline: de ? ['Hier ist eine Zusammenfassung zum Weitergeben.'] : ['Here is a summary to pass on.'],
    letter,
    picture: where.length ? fieldPicture(c, 'problem', where) : linePicture(c),
    next: asks(lang, 'first', 'simple'),
  }
}

/** "In three sentences": the same content, cut down to what fits. */
function inLines(c: Ctx, s: Write, n: number): Text {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const m = s.measure && isCheck(s.measure) ? s.measure : null
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const { when } = period(c)
  const fixes = where.length || m ? [] : levers(items)
  const back = fixes.length ? whatIf(items, fixes).back : 0
  const bad = shown(c, m ?? 'problem', 'count', where)
  const all = shown(c, m ?? 'problem', 'base', where)
  const part = shown(c, m ?? 'problem', 'share', where)
  const half = concentration(items, m ?? 'problem', 'vendor', 0.5, where)
  const lead = half.groups[0]
  const sits: Rich = !lead || where.some(isVendor)
    ? []
    : half.groups.length === 1
      ? de ? r`Mindestens die Hälfte davon entfällt auf einen einzigen Lieferanten, ${lead.name}.` : r`At least half of them come from a single vendor, ${lead.name}.`
      : de ? r`Die Hälfte davon entfällt auf ${f.int(half.count)} von ${f.int(half.of)} Lieferanten, allen voran ${lead.name}.` : r`Half of them come from ${f.int(half.count)} of ${f.int(half.of)} vendors, first of all ${lead.name}.`
  const limit = de ? r`Beträge in Euro und die Gründe hinter den Fällen stehen nicht in den Daten.` : r`Amounts in euros and the reasons behind the cases are not in the data.`
  let lines: Rich[]
  if (m) {
    const did = say(measureWords(m).did, lang)
    const [inside, whole] = [share(items, m, maskOf(c, where)), share(items, m)]
    const rest = rate({ hit: whole.hit - inside.hit, base: whole.base - inside.base })
    const against: Rich = where.length ? (de ? r`, sonst sind es ${f.pct(rest)}` : r`, against ${f.pct(rest)} elsewhere`) : []
    const start: Rich = de ? r`${happened(m, r`${bad} von ${all} Positionen`, lang, { lead: cap(when), also: scope })} (${part}${against}).` : r`${cap(when)}, ${bad} of ${all} items${scope} ${did} (${part}${against}).`
    lines = [start, sits, limit]
  } else {
    // The four problems, the most frequent first, each as a clause.
    const clauses = items.checks
      .map((k) => ({ k, hit: share(items, k, maskOf(c, where)).hit }))
      .filter((x) => x.hit > 0)
      .sort((a, b) => b.hit - a.hit)
      .slice(0, 3)
      .map(({ k }, at): Rich => {
        const x = r`${shown(c, k, 'count', where)}${at ? '' : de ? ' Positionen' : ' items'}`
        const by: Record<Check, Rich> = de
          ? {
              changed: r`${x} wurden nach der Bestellung korrigiert`,
              duties: r`bei ${x} hat eine Person zwei Aufgaben erledigt, die in verschiedene Hände gehören`,
              early: r`bei ${x} war die Rechnung älter als die Bestellung`,
              prepaid: r`${x} wurden bezahlt, bevor die Ware da war`,
            }
          : {
              changed: r`${x} were corrected after ordering`,
              duties: r`in ${x} one person did two jobs that belong in different hands`,
              early: r`${x} were invoiced before the order`,
              prepaid: r`${x} were paid before the goods arrived`,
            }
        return by[k]
      })
    const three = clauses.flatMap((x, at): Rich => (at ? ['; ', ...x] : x))
    const start: Rich = de ? r`${cap(when)} hatten ${bad} von ${all} Bestellpositionen${scope} mindestens ein Problem (${part}).` : r`${cap(when)}, ${bad} of ${all} order items${scope} had at least one problem (${part}).`
    const main: Rich = three.length ? (de ? r`Die größten Risiken: ${three}.` : r`The biggest risks: ${three}.`) : []
    // What the rule says and what the vendors are for: "one rule and seven vendors" alone would be a riddle here.
    const vendors = new Set(fixes.flatMap((x) => x.where.flatMap((w) => (isVendor(w) && !w.not ? w.is : [])))).size
    const both = vendors > 1 && fixes.some((x) => !x.where.length)
    const lever = de
      ? both ? `eine Regel (niemand erledigt zwei Aufgaben, die in verschiedene Hände gehören) und klare Absprachen mit ${f.word(vendors)} Lieferanten` : leverSummary(c, fixes)
      : both ? `one rule (nobody does two jobs that belong in different hands) and clear agreements with ${f.word(vendors)} vendors` : leverSummary(c, fixes)
    const advice: Rich = !back ? sits : de ? r`Am meisten bringen ${lever}: Damit kämen rechnerisch ${f.int(back)} Positionen wieder in Ordnung.` : r`Start with ${lever}: by count, that would put ${f.int(back)} items right.`
    const few = de ? (both ? `eine Regel und klare Absprachen mit ${f.word(vendors)} Lieferanten` : leverSummary(c, fixes)) : both ? `one rule and clear agreements with ${f.word(vendors)} vendors` : leverSummary(c, fixes)
    const one: Rich = de
      ? r`${cap(when)} hatten ${bad} von ${all} Bestellpositionen${scope} ein Problem (${part}), meist eine Korrektur nach der Bestellung${back ? r`; ${few} brächten ${f.int(back)} davon wieder in Ordnung` : ''}.`
      : r`${cap(when)}, ${bad} of ${all} order items${scope} had a problem (${part}), mostly a correction after ordering${back ? r`; ${few} would put ${f.int(back)} of them right` : ''}.`
    const mostly = items.checks.every((k) => share(items, k, maskOf(c, where)).hit <= share(items, 'changed', maskOf(c, where)).hit)
    lines = n === 1 && mostly ? [one] : n === 2 ? [start, back ? advice : main] : n === 3 ? [start, main, advice] : n === 4 ? [start, main, advice, limit] : [start, main, sits, ...(back ? [advice] : []), limit]
  }
  lines = lines.filter((x) => x.length).slice(0, n)
  return {
    headline: de ? [n === 1 ? 'In einem Satz:' : `In ${f.word(lines.length)} Sätzen, zum Weitergeben:`] : [n === 1 ? 'In one sentence:' : `In ${f.word(lines.length)} sentences, to pass on:`],
    letter: lines,
    picture: where.length ? fieldPicture(c, m ?? 'problem', where) : linePicture(c, m ? { only: m } : {}),
    next: m ? [askWhy(m, where, lang), askFix(m, where, lang)] : asks(lang, 'summary', 'first'),
  }
}

/** The same summary as an email to somebody who decides. */
function toBoss(c: Ctx, s: Write): Text {
  const de = c.lang === 'de'
  const m = s.measure && isCheck(s.measure) ? s.measure : null
  const text = summary(c, { ...s, to: undefined })
  const [first, ...rest] = text.letter ?? []
  const topic = m ? r`${say(measureWords(m).title, c.lang)}${s.where.length ? `, ${scopeName(s.where, c.lang)}` : ''}` : first
  return {
    ...text,
    headline: de ? ['Ein Entwurf für die Geschäftsleitung, mit den Zahlen aus den Daten.'] : ['A draft to your management, with the numbers from the data.'],
    letter: [
      [de ? 'Betreff: ' : 'Subject: ', ...topic],
      [de ? 'Guten Tag,' : 'Hello,'],
      [de ? 'hier das Wichtigste aus unseren Bestellungen:' : 'Here is what matters most in our orders:'],
      ...(m ? [first] : []),
      ...rest,
      [de ? 'Viele Grüße' : 'Best regards'],
      [de ? '[Ihr Name]' : '[Your name]'],
    ],
  }
}

/** To colleagues: what happens too often, and the one habit that would change it. */
function note(c: Ctx, s: Write): Text {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const m: Check = s.measure && isCheck(s.measure) ? s.measure : where.length ? striking(c, where) : 'changed'
  const did = say(measureWords(m).did, lang)
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const half = concentration(items, m, 'vendor', 0.5, where)
  const top = half.groups.slice(0, 3).map((x) => r`${x.name} (${shown(c, m, 'count', [...where, { by: 'vendor', is: [x.name] }], x.hit)})`)
  const kinds = m === 'changed' ? kindsOf(c, where).slice(0, 2) : []
  const words: Record<Check, { subject: Pair; please: Pair }> = {
    changed: {
      subject: ['Please settle orders before they go out', 'Bitte Bestellungen vor dem Absenden klären'],
      please: [
        'My request: agree quantity and price with the vendor before the order goes out, and do not enter estimates. If something is still open, please wait with the order or use a framework order.',
        'Meine Bitte: Menge und Preis mit dem Lieferanten klären, bevor die Bestellung rausgeht, und keine geschätzten Werte eintragen. Ist noch etwas offen, bitte mit der Bestellung warten oder eine Rahmenbestellung nutzen.',
      ],
    },
    early: {
      subject: ['Please place the order first', 'Bitte zuerst die Bestellung anlegen'],
      please: [
        'My request: enter the order before anything is delivered or invoiced, and give the vendor the order number. For regular services a framework order saves work.',
        'Meine Bitte: Die Bestellung anlegen, bevor geliefert oder abgerechnet wird, und dem Lieferanten die Bestellnummer nennen. Für regelmäßige Leistungen spart eine Rahmenbestellung Arbeit.',
      ],
    },
    duties: {
      subject: ['Please keep two steps in two hands', 'Bitte zwei Schritte in zwei Hände geben'],
      please: [
        'My request: whoever places an order does not book its goods receipt, and whoever books an invoice does not release it. If nobody else is there, please leave a short note.',
        'Meine Bitte: Wer bestellt, bucht nicht den Wareneingang, und wer eine Rechnung bucht, gibt sie nicht frei. Ist niemand sonst da, bitte kurz vermerken.',
      ],
    },
    prepaid: {
      subject: ['Please book the goods receipt before we pay', 'Bitte Wareneingang buchen, bevor wir zahlen'],
      please: [
        'My request: book the goods receipt on the day the goods arrive, and release an invoice only after that, unless a prepayment was agreed.',
        'Meine Bitte: Den Wareneingang am Tag der Lieferung buchen und Rechnungen erst danach freigeben, außer es wurde eine Anzahlung vereinbart.',
      ],
    },
  }
  const letter: Rich[] = de
    ? [
        r`Betreff: ${words[m].subject[1]}`,
        ['Liebes Team,'],
        r`ich habe mir unsere Bestellungen${period(c).of} angesehen. ${happened(m, r`${shown(c, m, 'count', where)} von ${shown(c, m, 'base', where)} Positionen`, lang, { also: scope })} (${shown(c, m, 'share', where)}).${kinds.length ? r` Meist ging es um ${joinRich(kinds.map((k) => r`${say(stepWords(k.name).many, lang)} (${shown(c, k.m, 'count', where, k.n)})`), c)}.` : ''}`,
        ...(top.length > 1 ? [r`Die Hälfte davon kommt von nur ${f.int(half.count)} Lieferanten, allen voran ${joinRich(top, c)}. Dort lohnt es sich am meisten, genauer hinzusehen.`] : []),
        [words[m].please[1]],
        ['Wo hakt es dabei im Alltag? Ich freue mich über Beispiele, gern auch kurz im nächsten Termin.'],
        ['Viele Grüße'],
        ['[Ihr Name]'],
      ]
    : [
        r`Subject: ${words[m].subject[0]}`,
        ['Hello everyone,'],
        r`I have looked at our orders${period(c).of}. ${shown(c, m, 'count', where)} of ${shown(c, m, 'base', where)} items${scope} ${did} (${shown(c, m, 'share', where)}).${kinds.length ? r` Mostly it was ${joinRich(kinds.map((k) => r`${say(stepWords(k.name).many, lang)} (${shown(c, k.m, 'count', where, k.n)})`), c)}.` : ''}`,
        ...(top.length > 1 ? [r`Half of them come from only ${f.int(half.count)} vendors, first of all ${joinRich(top, c)}. That is where a closer look pays off most.`] : []),
        [words[m].please[0]],
        ['What gets in the way in daily work? I would be glad about examples, also briefly in our next meeting.'],
        ['Best regards'],
        ['[Your name]'],
      ]
  return {
    headline: de ? ['Entwurf einer E-Mail an das Team, mit den Zahlen aus den Daten.'] : ['A draft to the team, with the numbers from the data.'],
    letter,
    note: de ? ['Warum es so läuft, steht nicht in den Daten. Deshalb fragt die E-Mail auch danach und gibt niemandem die Schuld.'] : ['Why it happens is not in the data. So the email also asks, and blames nobody.'],
    picture: where.length ? fieldPicture(c, m, where) : linePicture(c, { only: m }),
    next: [askWhy(m, where, lang), ...(top.length ? [askMail(half.groups[0].name, lang)] : [])],
  }
}

function mail(c: Ctx, s: Write): Text {
  if (s.to === 'team') return note(c, s)
  const { items, lang, f } = c
  const de = lang === 'de'
  let where = s.where
  let vendor = where.find((x) => isVendor(x) && !x.not) as { is: string[] } | undefined
  const m0 = s.measure && isCheck(s.measure) ? s.measure : undefined
  if (!vendor) {
    // Nobody named: write to the vendor with the most cases.
    const id: ShareId = m0 ?? 'problem'
    const top = concentration(items, id, 'vendor', 0.5, where).groups[0]
    if (!top) return note(c, s)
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
  /** Nothing if no item got that far. */
  const median = (measure: SpanId, where: Filter) => (items.times && Number.isFinite(run(items, { measure, stat: 'median', where })) ? shown(c, measure, 'median', where) : null)
  const wait = median('order_goods', own)
  const gap = m === 'early' ? median('bill_order', [...own, { check: 'early' }]) : null
  const from = period(c).of
  const what: Rich = (
    {
      changed: () =>
        de
          ? r`wir haben unsere Bestellungen${from} ausgewertet. Bei ${n} von ${base} Positionen (${p}) mussten wir nach der Bestellung etwas korrigieren${kinds.length ? r`, meist: ${joinRich(kinds.map((k) => r`${say(stepWords(k.name).event, lang)} (${shown(c, k.m, 'count', own, k.n)})`), c)}` : ''}.${wait ? r` Von der Bestellung bis zum Wareneingang vergehen im Median ${wait}.` : ''}`
          : r`we have reviewed our orders${from}. On ${n} of ${base} items (${p}) something had to be corrected after ordering${kinds.length ? r`, mostly: ${joinRich(kinds.map((k) => r`${say(stepWords(k.name).event, lang).toLowerCase()} (${shown(c, k.m, 'count', own, k.n)})`), c)}` : ''}.${wait ? r` It takes ${wait} (median) from our order to the goods receipt.` : ''}`,
      early: () =>
        de
          ? r`wir haben unsere Bestellungen${from} ausgewertet. Bei ${n} von ${base} Positionen (${p}) ist Ihre Rechnung älter als unsere Bestellung${gap ? r`, im Median um ${gap}` : ''}${orders ? `. Betroffen sind ${f.int(orders)} Bestellungen` : ''}.`
          : r`we have reviewed our orders${from}. On ${n} of ${base} items (${p}) your invoice is dated before our order${gap ? r`, by ${gap} (median)` : ''}${orders ? `. This affects ${f.int(orders)} orders` : ''}.`,
      duties: () =>
        de
          ? r`wir prüfen gerade, wie unsere Bestellungen${from} abgewickelt wurden. Bei ${n} von ${base} Positionen (${p}) hat auf unserer Seite dieselbe Person zwei Schritte erledigt, die in verschiedene Hände gehören. Das liegt nicht an Ihnen, wir brauchen aber Ihre Hilfe bei den Belegen.`
          : r`we are checking how our orders${from} were handled. On ${n} of ${base} items (${p}) the same person on our side did two steps that belong in different hands. This is not your doing, but we need your help with the documents.`,
      prepaid: () =>
        de
          ? r`wir haben unsere Bestellungen${from} ausgewertet. Bei ${n} von ${base} bezahlten Positionen (${p}) ging unsere Zahlung raus, bevor der Wareneingang gebucht war.`
          : r`we have reviewed our orders${from}. On ${n} of ${base} paid items (${p}) our payment went out before the goods receipt was booked.`,
    } satisfies Record<Check, () => Rich>
  )[m]()
  const ask: Record<Check, [string[], string[]]> = {
    changed: [
      ['Which of these changes start on your side, for example because of pack sizes or price lists?', 'Could you confirm quantity and price within a few days of our order?', 'Would a framework agreement with fixed prices and call-offs help?'],
      ['Welche dieser Änderungen gehen von Ihnen aus, etwa wegen Verpackungseinheiten oder Preislisten?', 'Können Sie Menge und Preis innerhalb weniger Tage nach unserer Bestellung bestätigen?', 'Würde ein Rahmenvertrag mit festen Preisen und Abrufen helfen?'],
    ],
    early: [
      ['How do our orders reach you today: by phone, by email, or without an order number?', 'Would a framework order help, so that you can invoice against one number?'],
      ['Wie erhalten Sie derzeit unsere Aufträge: telefonisch oder per E-Mail? Mit Bestellnummer?', 'Würde eine Rahmenbestellung helfen, damit Sie immer auf dieselbe Nummer abrechnen können?'],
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
    headline: de ? r`Entwurf einer E-Mail an ${name}, mit den Zahlen aus den Daten.` : r`A draft to ${name}, with the numbers from the data.`,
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
  const slot = (a: number, b: number) => (de ? `Minute ${Math.round(a * minutes)} bis ${Math.round(b * minutes)}` : `Minutes ${Math.round(a * minutes)} to ${Math.round(b * minutes)}`)
  const half = whatIf(items, [{ check: isCheck(id) ? id : 'changed', where, part: 0.5 }])
  const title = say(w.title, lang)
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const letter: Rich[] = de
    ? [
        r`${minutes} Minuten: ${title}${scope}`,
        r`${slot(0, 1 / 6)}: Wo wir stehen. ${happened(id, r`${shown(c, id, 'count', where)} von ${shown(c, id, 'base', where)} Positionen`, lang)} (${shown(c, id, 'share', where)}, im ganzen Unternehmen ${shown(c, id, 'share')}).`,
        r`${slot(1 / 6, 0.5)}: Was genau passiert. ${joinRich(what, c)}. Frage an die Runde: Was davon hätte man bei der Bestellung schon wissen können?`,
        ...(top.length > 1 ? [r`${slot(0.5, 5 / 6)}: Bei wem. ${joinRich(named, c)} haben die meisten Fälle, ${f.int(vendors.count)} Lieferanten machen die Hälfte aus. Wer spricht mit wem?`] : []),
        r`${slot(5 / 6, 1)}: Was wir beschließen. Eine Maßnahme, eine verantwortliche Person, ein Datum. Zum Vergleich: Mit halb so vielen Fällen wären ${f.int(half.back)} Positionen mehr fehlerfrei.`,
        r`Vorab klären: Die Daten zeigen nicht, warum geändert wurde. Bitte drei bis fünf Beispiele aus dem Alltag mitbringen.`,
      ]
    : [
        r`${minutes} minutes: ${title}${scope}`,
        r`${slot(0, 1 / 6)}: where we stand. ${shown(c, id, 'count', where)} of ${shown(c, id, 'base', where)} items ${say(w.did, lang)} (${shown(c, id, 'share', where)}, against ${shown(c, id, 'share')} in the whole company).`,
        r`${slot(1 / 6, 0.5)}: what exactly happens. ${joinRich(what, c)}. Question to the room: what could we have known when we ordered?`,
        ...(top.length > 1 ? [r`${slot(0.5, 5 / 6)}: with whom. ${joinRich(named, c)} have the most cases, and ${f.int(vendors.count)} vendors make up half. Who talks to whom?`] : []),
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
