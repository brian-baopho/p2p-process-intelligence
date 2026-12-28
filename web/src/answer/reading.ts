// How a question was understood, in a few plain words. The app shows them when it reads a question
// it has not been tested with and no language model can check the reading: then the visitor can.

import { isShare, isSpan, type Measure } from '../engine/query.ts'
import type { Filter } from '../engine/select.ts'
import { format, type Lang } from '../text/format.ts'
import { TERMS } from './facts.ts'
import { inScope, scopeName, whenPhrase } from './phrases.ts'
import { PAGE_NAME } from '../story/pages.ts'
import type { Plan, Step } from './types.ts'
import { GROUP, measureWords, say, SPAN_WORDS, stepWords } from './words.ts'

const at = (where: Filter, lang: Lang) => (where.length ? ` ${inScope(where, lang)}` : '')
const topic = (m: Measure, lang: Lang) => (isSpan(m) ? `${say(['time', 'Dauer'], lang)} ${say(SPAN_WORDS[m].from, lang)}` : say(measureWords(m).topic, lang))

function words(s: Step, lang: Lang): string | null {
  const de = lang === 'de'
  const f = format[lang]
  switch (s.kind) {
    case 'count':
    case 'sql':
      return `${topic(s.measure, lang)}${at(s.where, lang)}`
    case 'rank': {
      const limit = s.over ?? s.under
      const past = limit === undefined ? '' : ` ${s.over === undefined ? (de ? 'unter' : 'below') : de ? 'über' : 'above'} ${isShare(s.measure) && s.stat === 'share' ? f.pct(limit, 0) : isSpan(s.measure) ? f.days(limit) : f.int(limit)}`
      return `${say(GROUP[s.by].many, lang)} ${de ? 'im Vergleich' : 'compared'}: ${topic(s.measure, lang)}${past}${at(s.where, lang)}`
    }
    case 'half':
      return `${say(GROUP[s.by].many, lang)} ${de ? 'mit den meisten Fällen' : 'with most of the cases'}: ${topic(s.measure, lang)}${at(s.where, lang)}`
    case 'spend':
      return `${s.part !== undefined || s.by === 'vendor' ? (de ? 'Lieferanten nach Bestellwert' : 'vendors by order value') : s.by ? `${say(GROUP[s.by].many, lang)} ${de ? 'nach Bestellwert' : 'by order value'}` : de ? 'Anteil am Bestellwert' : 'share of the order value'}${at(s.where, lang)}`
    case 'compare':
      return `${f.list(s.sides.map((x) => scopeName(x, lang)))} ${de ? 'im Vergleich' : 'compared'}: ${f.list(s.measures.slice(0, 2).map((m) => topic(m, lang)))}`
    case 'gap':
      return `${f.list([s.high, s.low].map((x) => scopeName(x, lang)))} ${de ? 'im Vergleich' : 'compared'}: ${topic(s.measure, lang)}`
    case 'trend':
      return `${topic(s.measure, lang)}${at(s.where, lang)}, ${de ? 'Monat für Monat' : 'month by month'}`
    case 'time':
      return `${topic(s.span ?? 'order_paid', lang)}${at(s.where, lang)}`
    case 'why':
      return `${de ? `Gründe für${isSpan(s.measure) ? ' die' : ''}` : `the reasons for${isSpan(s.measure) ? ' the' : ''}`} ${topic(s.measure, lang)}${at(s.where, lang)}`
    case 'fix': {
      const [one] = s.fixes
      return `${de ? 'was sich ändert ohne' : 'what changes without'} ${f.list([...new Set(s.fixes.map((x) => topic(x.check, lang)))])}${one ? at(one.where.filter((x) => 'by' in x), lang) : ''}`
    }
    case 'first':
      if (s.check) return `${de ? 'was am meisten hilft gegen' : 'what helps most against'} ${topic(s.check, lang)}${at(s.where ?? [], lang)}`
      return de ? 'was zuerst zu tun ist' : 'what to do first'
    case 'profile':
      return `${scopeName(s.where, lang)} ${de ? 'im Vergleich zum Rest' : 'compared with the rest'}`
    case 'paths':
      return de ? 'die Wege durch den Prozess' : 'the paths through the process'
    case 'define':
      return s.term in TERMS ? `${de ? 'was das heißt' : 'what this means'}: ${say(TERMS[s.term].title, lang)}` : null
    case 'pairs':
      return de ? 'Probleme, die zusammen auftreten' : 'problems that come together'
    case 'events':
      return `${de ? 'Schritte pro Position' : 'steps per item'}${at(s.where, lang)}`
    case 'automatic':
      return de ? 'automatische Schritte' : 'automatic steps'
    case 'view':
      return `${say(PAGE_NAME[s.page], lang)}${at(s.where, lang)}`
    case 'cross':
      return `${topic(s.measure, lang)}${de ? ' nach ' : ' by '}${say(GROUP[s.by].one, lang)}${de ? ' und ' : ' and '}${s.across === 'quarter' ? say(['quarter', 'Quartal'], lang) : say(GROUP[s.across].one, lang)}${at(s.where, lang)}`
    case 'shift':
      return `${topic(s.measure, lang)}${at(s.where, lang)}, ${say(GROUP[s.by].many, lang)} ${s.from && s.to ? `${de ? 'im Vergleich' : 'compared'} ${whenPhrase(s.from, lang)}${de ? ' und ' : ' and '}${whenPhrase(s.to, lang)}` : de ? 'im Vergleich der ersten und zweiten Hälfte der Zeit' : 'compared between the first and the second half of the time'}`
    case 'before':
      return `${de ? 'was zuerst kommt' : 'what comes first'}: ${[s.first, s.then].map((x) => say(stepWords(x).event, lang)).join(de ? ' oder ' : ' or ')}`
    case 'versus':
      return `${s.steps.map((x) => say(stepWords(x).many, lang)).join(de ? ' und ' : ' and ')} ${de ? 'im Vergleich' : 'compared'}`
    case 'size':
      return `${topic(s.measure, lang)} ${de ? 'nach Größe der Bestellung' : 'by size of the order'}${at(s.where, lang)}`
    case 'within':
      return `${say(SPAN_WORDS[s.span].from, lang)}, ${de ? `höchstens ${s.days} Tage` : `${s.days} days or less`}${at(s.where, lang)}`
    case 'worth':
      return `${de ? 'Wert einer Position, Durchschnitt und Median' : 'value of an item, average and median'}${at(s.where, lang)}`
    case 'loyal':
      if (s.free) return `${de ? 'Lieferanten ohne' : 'vendors without'} ${topic(s.free, lang)}${at(s.where, lang)}`
      return `${de ? 'Lieferanten nach Zahl der Bestellungen' : 'vendors by number of orders'}${at(s.where, lang)}`
    case 'surprise':
      return de ? 'was am meisten auffällt' : 'what stands out most'
    default:
      return null
  }
}

/** Empty when the answer itself says what was understood, as in "no salary is given here". */
export const readingOf = (plan: Plan, lang: Lang): string => [...new Set(plan.steps.map((s) => words(s, lang)).filter((x) => x !== null))].join('; ')
