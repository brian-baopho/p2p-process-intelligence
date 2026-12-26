// What the app makes of a text the language model wrote. The model was given facts the app has
// counted, and was asked to put them into words. Every sentence is checked on its own before
// anybody sees it: a number has to stand in the facts, and with the name it is said about. A
// sentence that fails is left out. Numbers that stand there can be tapped, like everywhere else.

import type { Answer } from '../answer/types.ts'
import type { Lang } from '../text/format.ts'
import { plain, type Num, type Rich } from '../text/rich.ts'
import { MAX_FACTS, type Reply } from './prompt.ts'

// ---- The facts

export interface Facts {
  lines: string[]
  /** Numbers that know how they were counted. */
  nums: { num: Num; line: number }[]
}

/** Answers as plain lines for the model. */
export function factsOf(parts: Answer[], lang: Lang): Facts {
  const lines: string[] = []
  const nums: Facts['nums'] = []
  let size = 0
  const add = (text: Rich, before = '') => {
    const line = before + plain(text).trim()
    if (!plain(text).trim() || lines.includes(line) || size + line.length > MAX_FACTS) return
    size += line.length + 3
    for (const x of text) if (typeof x !== 'string' && x.query) nums.push({ num: x, line: lines.length })
    lines.push(line)
  }
  for (const p of parts) {
    for (const x of p.facts ?? [p.headline, ...p.body]) add(x)
    p.letter?.forEach((x) => add(x))
    if (p.guess) add(p.guess, lang === 'de' ? 'Vermutung: ' : 'A guess: ')
    if (p.note) add(p.note)
  }
  return { lines, nums }
}

// ---- Numbers in a text

interface Figure {
  at: number
  end: number
  raw: string
  value: number
  percent: boolean
  /** Half of the last digit that was written: 51,700 may stand for 51,696. */
  slack: number
}

const WORDS: Record<string, number> = {}
for (const [k, list] of ['two|zwei', 'three|drei', 'four|vier', 'five|fuenf|fünf', 'six|sechs', 'seven|sieben', 'eight|acht', 'nine|neun', 'ten|zehn', 'eleven|elf', 'twelve|zwoelf|zwölf'].entries())
  for (const w of list.split('|')) WORDS[w] = k + 2
const WORD = Object.keys(WORDS).join('|')

const FIGURE = /\d+(?:[.,\u00a0\u202f]\d{3})*(?:[.,]\d+)?/g
const PERCENT = /^[\s\u00a0\u202f]?(?:%|percent\b|per cent\b|Prozent)/
const TIMES: [RegExp, number][] = [
  [/^[\s\u00a0-]?(?:k\b|thousand|Tausend|tausend|Tsd)/, 1000],
  [/^[\s\u00a0-]?(?:million|Million|Mio)/, 1_000_000],
]

function figures(text: string): Figure[] {
  const out: Figure[] = []
  for (const m of text.matchAll(FIGURE)) {
    const [raw] = m
    const before = text[m.index - 1] ?? ' '
    const rest = text.slice(m.index + raw.length)
    // P2P, S/4HANA, vendorID_0197: not numbers.
    if (/[A-Za-z_]/.test(before) || /^[A-Za-z]/.test(rest.replace(/^(?:k|x)\b/, ''))) continue
    const groups = raw.split(/[.,\u00a0\u202f]/)
    const last = groups[groups.length - 1]
    // A dot or comma before three digits separates thousands, before any other number decimals.
    const whole = groups.length === 1 || (last.length === 3 && groups[0] !== '0')
    let value = whole ? +groups.join('') : +`${groups.slice(0, -1).join('')}.${last}`
    let slack = whole ? 0.5 : 0.5 * 10 ** -last.length
    if (whole && value >= 100) {
      const zeros = String(value).match(/0+$/)?.[0].length ?? 0
      slack = zeros ? Math.min(0.5 * 10 ** zeros, value * 0.05) : 0.5
    }
    for (const [re, by] of TIMES) if (re.test(rest)) [value, slack] = [value * by, slack * by]
    out.push({ at: m.index, end: m.index + raw.length, raw, value, percent: PERCENT.test(rest), slack })
  }
  return out
}

/** Numbers of a line, words included: "seven vendors". */
function known(line: string): Figure[] {
  const words = [...line.matchAll(new RegExp(`\\b(${WORD})\\b`, 'gi'))].map((m): Figure => ({ at: m.index, end: m.index + m[0].length, raw: m[0], value: WORDS[m[0].toLowerCase()], percent: false, slack: 0 }))
  return [...figures(line), ...words]
}

const near = (said: Figure, fact: Figure) => said.percent === fact.percent && Math.abs(said.value - fact.value) <= Math.max(said.slack, fact.slack) + 1e-9

// ---- "One in five", "twice as often"

const PARTS: [RegExp, number][] = [
  [/\b(?:half|hälfte|halfway|jede[rsnm]? zweite\w*|every second|one in two)\b/i, 1 / 2],
  [/\b(?:two[ -]thirds|zwei drittel)\b/i, 2 / 3],
  [/\b(?:three[ -]quarters|drei viertel)\b/i, 3 / 4],
  [/(?:\b(?:a|one) third\b|\bone in three\b|\bevery third\b|\bjede[rsnm]? dritte|\bein(?:em)? drittel)/i, 1 / 3],
  [/(?:\b(?:a|one) quarter\b|\bone in four\b|\bevery fourth\b|\bjede[rsnm]? vierte|\bein(?:em)? viertel)/i, 1 / 4],
  [/(?:\b(?:a|one) fifth\b|\bone in five\b|\bevery fifth\b|\bjede[rsnm]? fünfte|\bein(?:em)? fünftel)/i, 1 / 5],
  [/(?:\b(?:a|one) sixth\b|\bone in six\b|\bevery sixth\b|\bjede[rsnm]? sechste|\bein(?:em)? sechstel)/i, 1 / 6],
  [/(?:\b(?:a|one) tenth\b|\bone in ten\b|\bevery tenth\b|\bjede[rsnm]? zehnte|\bein(?:em)? zehntel)/i, 1 / 10],
]
const FOLD: [RegExp, number][] = [
  [/\b(?:twice|double[ds]?|doubling|doppelt\w*|verdoppel\w*|zweimal|zweifach\w*)\b/i, 2],
  [/\b(?:three times|triple[ds]?|threefold|dreimal|dreifach\w*|verdreifach\w*)\b/i, 3],
  [/\b(?:four times|fourfold|quadruple[ds]?|viermal|vierfach\w*|vervierfach\w*)\b/i, 4],
  [/(?:\bfive times\b|\bfivefold\b|\bfünfmal\b|\bfünffach\w*)/i, 5],
]

const DATA_WORDS = '(?:vendors?|suppliers?|lieferanten?|spend areas?|areas?|warengruppen?|bereichen?|items?|positionen?|orders?|bestellungen?|months?|monaten?|days?|tagen?|weeks?|wochen?|percent|prozent|rules?|regeln?|people|personen|mitarbeite\\w*|employees|invoices|rechnungen|problems?|probleme?n?|causes|ursachen)'
const COUNTED = new RegExp(`\\b(${WORD}) (?:[\\wäöüß&-]+ )?${DATA_WORDS}\\b`, 'gi')

// ---- One sentence

const CODE = /\b(?:vendorID|companyID)_\d+/g
const PERSON = /\b(?:user|batch)_\d+/i
const MONEY = /(?:[€$£][\s\u00a0]?\d|\d[\s\u00a0]?(?:[€$£]|euros?\b|eur\b|usd\b|dollars?\b|(?:million|millionen|mio\.?|thousand|tausend|tsd\.?|k)[\s\u00a0](?:€|\$|euros?|eur|dollars?)))/i
/** "a 30-minute meeting", "at 14:00": about the text itself, not about the data. */
const CLOCK = /^(?:[\s\u00a0-]?(?:minutes?|minuten|min\b|uhr\b|o'clock|am\b|pm\b|h\b)|:\d\d)/i

/** The names a counted number belongs to: in "vendorID_0197 (2,347), vendorID_0316 (630)" each has its own. */
function ownersOf(line: string, x: Figure, names: string[]): string[] {
  let near = { name: '', end: -1 }
  for (const name of names) {
    const at = line.lastIndexOf(name, x.at)
    if (at >= 0 && at + name.length <= x.at && at + name.length > near.end) near = { name, end: at + name.length }
  }
  const between = line.slice(near.end, x.at)
  return near.name && between.length <= 25 && !between.includes(':') ? [near.name] : names.filter((n) => line.includes(n))
}
/** The names a sentence says a number about: those before it, or the one that follows in the same clause. */
function namesFor(sentence: string, x: Figure, names: string[]): string[] {
  const before = names.filter((n) => sentence.slice(0, x.at).includes(n))
  if (before.length) return before
  const clause = sentence.slice(x.end).split(/[,;:]/)[0]
  return names.filter((n) => clause.includes(n))
}

/** What in this sentence is not backed by the facts. Empty when all is well. */
export function faults(sentence: string, facts: Facts, question = ''): string[] {
  const bad: string[] = []
  const all = facts.lines.join('\n')
  const given = `${all}\n${question}`
  if (PERSON.test(sentence)) bad.push(sentence.match(PERSON)![0])
  if (MONEY.test(sentence)) bad.push(sentence.match(MONEY)![0])
  const codes = sentence.match(CODE) ?? []
  for (const code of codes) if (!given.includes(code)) bad.push(code)

  const lines = facts.lines.map((text) => ({ text, figures: known(text) }))
  const asked = known(question)
  const names = [...new Set([...all.matchAll(CODE)].map((m) => m[0]))].concat(NAMES.filter((n) => all.includes(n)))
  const here = names.filter((n) => sentence.includes(n))
  for (const x of figures(sentence)) {
    const rest = sentence.slice(x.end)
    if (CLOCK.test(rest) || sentence[x.at - 1] === ':') continue
    if (/^-(?:way|wege|weg)/i.test(rest)) continue
    // "1." at the start of a line numbers a list.
    if (/^\s*$/.test(sentence.slice(0, x.at)) && /^[.)]\s/.test(rest)) continue
    if (!x.percent && (x.value === 2018 || x.value === 2019) && x.raw.length === 4) continue
    // "vendor 0550" or "Lieferant 550".
    if (!x.percent && /(?:vendor|supplier|lieferanten?) $/i.test(sentence.slice(0, x.at)) && new RegExp(`vendorID_0*${+x.raw}\\b`).test(given)) continue
    const at = lines.flatMap((l) => l.figures.filter((f) => near(x, f)).map((f) => ownersOf(l.text, f, names)))
    if (!at.length) {
      if (!asked.some((f) => near(x, f))) bad.push(x.raw + (x.percent ? '%' : ''))
      continue
    }
    // The number belongs to another name than the one it is said about.
    const said = namesFor(sentence, x, here)
    if (said.length && at.every((o) => o.length && !o.some((n) => said.includes(n)))) bad.push(`${x.raw} (${at[0][0]})`)
  }
  for (const m of sentence.matchAll(COUNTED)) if (!/\b(?:one in|one out of|every|einer? von|jede[rsnm]?) $/i.test(sentence.slice(0, m.index)) && ![...lines, { figures: asked }].some((l) => l.figures.some((f) => !f.percent && f.value === WORDS[m[1].toLowerCase()]))) bad.push(m[0])

  const shares = lines.flatMap((l) => l.figures.filter((f) => f.percent).map((f) => f.value / 100))
  for (const [re, part] of PARTS) {
    if (!re.test(sentence) || re.test(given)) continue
    if (part === 1 / 2 && /\bhalf (?:a|an)\b/i.test(sentence)) continue
    const counted = lines.some((l) => l.figures.some((a) => l.figures.some((b) => !a.percent && !b.percent && b.value > a.value && Math.abs(a.value / b.value - part) <= 0.03)))
    if (!counted && !shares.some((s) => Math.abs(s - part) <= Math.max(0.03, part * 0.1))) bad.push(sentence.match(re)![0])
  }
  for (const [re, times] of FOLD) {
    if (!re.test(sentence) || re.test(given)) continue
    const ratio = lines.some((l) => l.figures.some((a) => l.figures.some((b) => a.percent === b.percent && b.value > 0 && Math.abs(a.value / b.value / times - 1) <= 0.15)))
    if (!ratio) bad.push(sentence.match(re)![0])
  }
  return bad
}
/** Spend areas whose name cannot be an ordinary word. */
const NAMES = ['Packaging', 'Trading & End Products', 'Additives', 'CAPEX & SOCS', 'Latex & Monomers', 'Solvents', 'Pigments & Colorants', 'Specialty Resins', 'Titanium Dioxides', 'Enterprise Services', 'Real Estate', 'Commodity Resins', 'Workforce Services', 'Chemicals & Intermediates']

// ---- The whole text

export interface Written {
  /** The first sentence of an explanation. It stands above the rest, like the headline of any answer. */
  lead: Rich
  /** The paragraphs, checked. A line break within one is kept, for poems and lists. */
  text: Rich[]
  /** Sentences left out because of a number that is not in the facts. */
  cut: number
  /** Too much of it was wrong to be of use. */
  useless: boolean
}

const SHORT = /(?:^|[\s(])(?:z\. ?b|d\. ?h|u\. ?a|bzw|ca|ggf|inkl|zzgl|nr|tsd|mio|usw|e\.g|i\.e|vs|approx|incl|etc|no|mr|ms|dr|st|\d{1,2})\.$/i
/** The sentences of a line. While the text is still arriving, the last one may be incomplete. */
function sentences(line: string): string[] {
  const out: string[] = []
  let from = 0
  for (const m of line.matchAll(/[.!?…]["”“)]?\s+/g)) {
    const end = m.index + m[0].length
    const next = line[end] ?? ''
    if (SHORT.test(line.slice(from, m.index + 1)) || /[a-zäöü]/.test(next)) continue
    out.push(line.slice(from, end))
    from = end
  }
  if (from < line.length) out.push(line.slice(from))
  return out
}

/** Turns numbers the facts know into numbers that can be tapped. */
function linked(sentence: string, facts: Facts): Rich {
  const out: Rich = []
  let from = 0
  for (const x of figures(sentence)) {
    const said = facts.nums.filter(({ num }) => {
      const [f] = figures(num.text)
      return f && f.percent === x.percent && f.value === x.value
    })
    const best = said.find(({ line }) => NAMES.some((n) => sentence.includes(n) && facts.lines[line].includes(n))) ?? said[0]
    if (!best) continue
    const end = x.end + (x.percent ? (sentence.slice(x.end).match(/^[\s\u00a0\u202f]?%/)?.[0].length ?? 0) : 0)
    out.push(sentence.slice(from, x.at), { text: sentence.slice(x.at, end), query: best.num.query })
    from = end
  }
  out.push(sentence.slice(from))
  return out.filter((x) => x !== '')
}

/** Reads the text so far. `ended` tells whether the last sentence is complete. */
export function read(raw: string, facts: Facts, question: string, o: { ended: boolean; reply: Reply; lang: Lang }): Written {
  const lead: Rich = []
  const text: Rich[] = []
  let cut = 0
  let count = 0
  let firstBad = false
  let open = false
  const clean = raw.replace(/\r/g, '').replace(/\*\*|__|^#+ /gm, '')
  const lines = (o.lang === 'de' ? clean.replace(/^Subject:/m, 'Betreff:') : clean).split('\n')
  lines.forEach((line, k) => {
    const list = sentences(line)
    if (!o.ended && k === lines.length - 1) list.pop()
    if (!line.trim()) open = false
    const kept: Rich = []
    for (const s of list) {
      if (!s.trim()) continue
      count++
      if (faults(s, facts, question).length) {
        cut++
        if (count === 1) firstBad = true
      } else if (count === 1 && o.reply === 'explain') lead.push(...linked(s.trim(), facts))
      else kept.push(...linked(s, facts))
    }
    if (!kept.length) return
    if (open) text[text.length - 1].push('\n', ...kept)
    else text.push(kept)
    open = true
  })
  return { lead, text, cut, useless: firstBad || cut > 2 || (o.ended && !text.length && !lead.length) }
}
