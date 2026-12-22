// Reads a question in English or German without any AI service: which figure, which slice, and
// what the person wants to do with it. tests/ask.test.ts holds the questions it must understand.

import type { Dataset } from '../core/types.ts'

export type MetricId = 'clean' | 'not_clean' | 'rework' | 'invoice_before_po' | 'sod' | 'paid_before_gr' | 'days' | 'items'
export type Intent =
  | 'findings'
  | 'define'
  | 'whatif'
  | 'compare'
  | 'drivers'
  | 'rank'
  | 'trend'
  | 'vendor'
  | 'vendors'
  | 'paths'
  | 'slowest'
  | 'sod'
  | 'kpi'
  | 'overview'
  | 'dimensions'
  | 'unknown'

export interface Question {
  intent: Intent
  metric: MetricId | null
  areas: string[]
  flows: string[]
  months: string[]
  vendors: string[]
  by: 'area' | 'flow' | 'month' | null
  /** Highest value first, or lowest. */
  high: boolean
  count: number | null
  share: number | null
}

export const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const METRICS: [MetricId, RegExp][] = [
  ['invoice_before_po', /before (the )?(order|po|purchase)|ahead of (the )?order|vor (der |einer )?bestellung|after[- ]the[- ]fact|maverick|(invoice|rechnung)\w* (first|zuerst|too early|zu frueh)|early invoice|fruehe rechnung|without (an? )?(order|po)|ohne bestellung/],
  ['paid_before_gr', /(paid|pay|payment|bezahlt|zahlung)\w* (before|vor|without|ohne) (the |dem |einen? |der |any )?(goods|receipt|delivery|ware|liefer|gr\b)/],
  ['sod', /segregation|separation of dut|\bsod\b|dut(y|ies)|funktionstrennung|vier[- ]?augen|four[- ]eyes|aufgaben|same person|dieselbe person|eine person|one person|\bfraud|betrug|compliance/],
  ['not_clean', /detour|umweg|not straight|nicht glatt|problem items/],
  ['clean', /straight[- ]?through|clean|touchless|glatt|sauber|ohne umweg|no[- ]touch|happy|first[- ]time[- ]right|dunkelverarbeitung/],
  ['rework', /rework|nacharbeit|nachbearbeit|chang(e|es|ed)\b|cancel|geaendert|aenderung|storn|correct|korrektur|redo/],
  ['days', /how long|how (fast|quick|slow)|wie (lange|schnell|langsam)|\bdays?\b|\btage?n?\b|duration|dauer|cycle time|durchlaufzeit|lead time|order to payment|bis zur zahlung|\btime\b|zeit\b|median/],
  ['items', /how many (order )?(items|orders|lines)|wie ?viele (bestell)?(positionen|bestellungen)|volume|volumen|number of (items|orders)|anzahl/],
]

const FLOW_WORDS: [string, RegExp][] = [
  ['2-way', /\b2[- ]?(way|wege)|two[- ]way|zwei[- ]wege/],
  ['3-way, invoice before GR', /(3[- ]?(way|wege)|three[- ]way|drei[- ]wege)[^?]*(before|first|vor)/],
  ['3-way, invoice after GR', /(3[- ]?(way|wege)|three[- ]way|drei[- ]wege)[^?]*(after|nach)/],
  ['Consignment', /consignment|konsignation/],
]

const MONTHS = ['jan', 'feb', 'mar|maer|mrz', 'apr', 'may|mai', 'jun', 'jul', 'aug', 'sep', 'oct|okt', 'nov', 'dec|dez']

/** German words for spend areas, which the log names in English. */
const AREA_WORDS: Record<string, RegExp> = {
  Packaging: /verpackung/,
  Logistics: /logistik/,
  Sales: /vertrieb|verkauf/,
  Energy: /energie/,
  Additives: /additive/,
  Solvents: /loesemittel|loesungsmittel/,
  Others: /sonstige/,
  'Real Estate': /immobilien/,
  'Pigments & Colorants': /pigment|farbstoff/,
  'Latex & Monomers': /latex|monomer/,
  'Trading & End Products': /trading|handelsware|end products|endprodukt/,
  'Titanium Dioxides': /titan/,
  'Specialty Resins': /special(i)?ty resin|spezialharz/,
  'Commodity Resins': /commodity resin|standardharz/,
  'Chemicals & Intermediates': /chemical|chemikalien|intermediate/,
  'CAPEX & SOCS': /capex|investition|\bsocs\b/,
  'Enterprise Services': /enterprise service|unternehmensdienst/,
  'Workforce Services': /workforce|personaldienst|zeitarbeit/,
}

const VOCABULARY =
  'rework nacharbeit invoice invoices rechnung rechnungen order orders bestellung bestellungen before straight through vendor vendors supplier suppliers lieferant lieferanten payment zahlung receipt wareneingang compare vergleiche vergleich trend highest lowest hoechste niedrigste bottleneck engpass slowest longest duties segregation packaging logistics marketing january february march april august september october november december januar februar maerz oktober dezember process prozess attention changes everything summary'.split(
    ' ',
  )

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      // Two swapped letters are one slip of the finger.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], prev[j - 1])
    }
    prev = row
  }
  return prev[b.length]
}

function fixTypos(text: string, words: Set<string>): string {
  return text.replace(/[a-z]{5,}/g, (w) => {
    if (words.has(w)) return w
    const max = w.length >= 8 ? 2 : 1
    let best = w
    let bestDistance = max + 1
    for (const v of words) {
      // Changing the ending is grammar, not a typo.
      if (v[0] !== w[0] || v.startsWith(w) || w.startsWith(v)) continue
      const d = distance(w, v, max)
      if (d < bestDistance) [best, bestDistance] = [v, d]
    }
    return best
  })
}

function monthsIn(q: string, all: string[]): string[] {
  const found = new Set<string>()
  for (const m of q.matchAll(/\b(20\d\d)-(\d\d)\b/g)) found.add(`${m[1]}-${m[2]}`)
  const year = /\b(20\d\d)\b/.exec(q)?.[1]
  MONTHS.forEach((names, i) => {
    // "may" the verb is not a month: "may I", "invoice may come".
    const word = i === 4 ? new RegExp('\\b(in|im|since|seit|from|von|to|bis|and|und|vs|ab) (may|mai)\\b|\\b(may|mai) 20') : new RegExp(`\\b(${names})[a-z]*\\b`)
    if (!word.test(q)) return
    if (i === 2 && !/\b(march|mar|maerz|mrz)\b/.test(q)) return
    const mm = String(i + 1).padStart(2, '0')
    const hit = all.filter((m) => m.endsWith(`-${mm}`) && (!year || m.startsWith(year)))
    if (hit.length) found.add(hit[0])
  })
  const quarter = /\b(?:q([1-4])|([1-4])\. ?quartal)\b/.exec(q)
  if (quarter) {
    const k = Number(quarter[1] ?? quarter[2])
    const hit = all.filter((m) => Math.ceil(Number(m.slice(5)) / 3) === k && (!year || m.startsWith(year)))
    if (hit.length) {
      found.add(hit[0])
      found.add(hit[Math.min(2, hit.length - 1)])
    }
  }
  return [...found].filter((m) => all.includes(m)).sort()
}

export function parse(raw: string, d: Dataset, previous: Question | null = null): Question {
  const areaTokens = d.dims.spend_area.flatMap((a) => fold(a).split(/[^a-z]+/)).filter((w) => w.length > 4)
  const q = fixTypos(` ${fold(raw).replace(/[?!"„“”']/g, ' ').replace(/\s+/g, ' ')} `, new Set([...VOCABULARY, ...areaTokens]))
  const has = (r: RegExp) => r.test(q)

  let areas = d.dims.spend_area.filter((a) => q.includes(` ${fold(a)}`) || (Object.hasOwn(AREA_WORDS, a) && AREA_WORDS[a].test(q)))
  // The first distinctive word is enough: "resins" is not, "solvents" is.
  if (!areas.length) {
    areas = d.dims.spend_area.filter((a) =>
      fold(a)
        .split(/[^a-z]+/)
        .some((w) => w.length > 5 && !/^(services|products|resins|unidentified)$/.test(w) && new RegExp(`\\b${w}`).test(q)),
    )
  }
  if (has(/without (a )?(spend )?area|ohne bereich/) && d.dims.spend_area.includes('(blank)')) areas.push('(blank)')
  const flows = [
    ...new Set([
      ...FLOW_WORDS.filter(([f, r]) => d.dims.flow.includes(f) && r.test(q)).map(([f]) => f),
      ...d.dims.flow.filter((f) => q.includes(fold(f))),
    ]),
  ]
  const months = monthsIn(q, d.dims.month)
  const vendors: string[] = []
  for (const m of raw.matchAll(/vendorID_(\d+)/gi)) vendors.push(`vendorID_${m[1]}`)
  for (const v of d.risk) if (!vendors.includes(v.vendor_id) && !/^vendorID_/.test(v.vendor_id) && v.vendor_id.length > 2 && q.includes(` ${fold(v.vendor_id)} `)) vendors.push(v.vendor_id)
  if (!vendors.length) {
    const loose = /(?:vendor|supplier|lieferant\w*)\s*(?:id|nr\.?|no\.?|number|nummer)?\s*#?(\d{3,4})\b/.exec(q)
    if (loose) vendors.push(`vendorID_${loose[1].padStart(4, '0')}`)
  }

  let metric = METRICS.find(([, r]) => r.test(q))?.[0] ?? null
  // "order to payment" and "before the order" both contain "order"; time words win with "how long".
  if (has(/how long|wie lange|how (fast|slow)|wie (schnell|langsam)/)) metric = 'days'
  const countWord = /\b(?:top|first|ersten?|biggest|groessten?|wichtigsten?)\s*(\d{1,2})\b|\b(\d{1,2})\s*(?:vendors?|suppliers?|lieferant)/.exec(q)
  const percent = /(\d{1,3})\s*(?:%|percent|prozent)/.exec(q)
  const by = has(/spend area|\bareas?\b|bereich|categor|kategor|department|abteilung|warengruppe/)
    ? 'area'
    : has(/\bflows?\b|ablauf|ablaeufe|match type|item type/)
      ? 'flow'
      : has(/(which|what|welche[rmn]?) mon(th|at)|by month|pro monat|je monat/)
        ? 'month'
        : null

  const out: Question = {
    intent: 'unknown',
    metric,
    areas,
    flows,
    months,
    vendors,
    by,
    high: !has(/lowest|least|fewest|smallest|niedrigst|wenigst|geringst|kleinst/),
    count: countWord ? Number(countWord[1] ?? countWord[2]) : null,
    share: percent ? Math.min(1, Number(percent[1]) / 100) : null,
  }
  // Best and worst depend on the figure: a high straight-through rate is good, all others are not.
  if (has(/\bbest|\bbeste/)) out.high = metric === 'clean'
  if (has(/worst|schlecht|schlimm/)) out.high = metric !== 'clean'
  if (has(/fastest|schnellst/)) out.high = false

  const slots = areas.length + flows.length + months.length
  const vendorWord = has(/vendor|supplier|lieferant|kreditor/)
  const asksWhich = has(/\b(which|who|top|worst|best|most|highest|lowest|least|biggest|welche\w*|wer|meisten?|hoechst\w*|niedrigst\w*|schlecht\w*|groesst\w*|rank|ranking|rangliste)\b/)

  const intent = ((): Intent => {
    if (has(/what if|what would|if we|if the|suppose|was waere|was passiert|wenn wir|wenn die|angenommen|szenario|scenario|simulat/)) return 'whatif'
    if (vendors.length) return 'vendor'
    if (has(/what (do|does|is|are)( the| a| an)? .*(mean|definition)|\bmean(s|ing)?\b|define|definition|bedeutet|heisst|was ist (eine? |die |der |das )?(nacharbeit|glatt|funktionstrennung|rechnung vor|umweg)|what is (a |an |the )?(rework|straight|segregation|sod|invoice before)|how is .*(calculated|computed|measured|defined)|wie wird .*(berechnet|gemessen)/) && metric && !slots)
      return 'define'
    if (has(/compare|versus|\bvs\b|vergleich|difference between|unterschied/) || (areas.length > 1 && !has(/trend/)) || flows.length > 1) {
      if (areas.length > 1 || flows.length > 1 || months.length > 1) return 'compare'
    }
    if (has(/slowest|bottleneck|longest|engpass|flaschenhals|am laengsten|langsamst|wait|warte|hand-?over|uebergabe|stuck|haengt/)) return 'slowest'
    if (has(/\bpaths?\b|variants?\b|\bvariante|haeufigste[rn]? weg|\bwege\b|happy path|typical|typisch|sequence|reihenfolge/)) return 'paths'
    if (vendorWord) return 'vendors'
    if (has(/trend|over time|develop|entwick|verlauf|better|worse|besser|schlechter|improv|verbesser|increas|decreas|gestiegen|gesunken|weniger|zugenommen|abgenommen|per month|jeden monat|monthly|monatlich/) && metric !== null) return 'trend'
    if (metric === 'sod' && !slots && (asksWhich || has(/rule|regel|not kept|nicht getrennt|broken|gebrochen/)) && !by) return 'sod'
    if (has(/\bwhy\b|where|\bcause|driver|reason|come from|warum|wieso|weshalb|woher|\bwo\b|ursache|treiber|grund|gruende|concentrat|wodurch/) && metric && !['days', 'items'].includes(metric)) return 'drivers'
    if (metric && (by || asksWhich) && !(slots && !by)) return 'rank'
    if (has(/first|attention|stand(s)? out|problem|issue|wrong|overview|summar|important|priorit|insight|anomal|unusual|focus|improve|start|auffaellig|zuerst|wichtig|ueberblick|zusammenfass|schief|verbessern|handlungsbedarf|erkenntnis/) && !metric) return 'findings'
    if (has(/which (areas|flows|months|data)|what data|welche (bereiche|daten|ablaeufe)|dimension|dataset|datensatz/) && !metric) return 'dimensions'
    if (has(/trend|over time|verlauf|entwick/)) return 'trend'
    if (metric) return 'kpi'
    if (slots) return 'overview'
    if (has(/how .*(going|doing|look)|wie (laeuft|geht|sieht)|status|kpi|kennzahl/)) return 'findings'
    return 'unknown'
  })()
  out.intent = intent

  // "And in Logistics?" keeps the figure of the question before it.
  const bare = !metric && (intent === 'overview' || intent === 'unknown')
  if (previous && bare && (slots || by) && (raw.trim().split(/\s+/).length <= 6 || /^ (and|und|what about|was ist mit|how about) /.test(q))) {
    return {
      ...previous,
      areas: areas.length ? areas : previous.areas,
      flows: flows.length ? flows : previous.flows,
      months: months.length ? months : previous.months,
      by: by ?? previous.by,
      intent: ['kpi', 'overview', 'trend', 'drivers'].includes(previous.intent) ? previous.intent : previous.metric ? 'kpi' : 'overview',
    }
  }
  return out
}
