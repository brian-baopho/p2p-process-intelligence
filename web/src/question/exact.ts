// Questions with a shape of their own: a view of the app by its name ("show me the process map"),
// two groupings at once ("rework by spend area and month"), better or worse from one period to
// another, which step comes first. Each rule asks for everything its answer needs; if anything is
// missing, the question goes on to the general reader in understand.ts.

import type { Items } from '../data/items.ts'
import { groups, openMonths, type GroupId, type SpanId } from '../engine/measure.ts'
import { isSpan, type Measure } from '../engine/query.ts'
import type { Condition, Filter } from '../engine/select.ts'
import type { Plan, Step } from '../answer/types.ts'
import type { GroupWord } from './lexicon.ts'
import type { Name } from './names.ts'

export interface Heard {
  /** The whole question in plain words, names included. */
  raw: string
  /** The question in plain words, with dots in place of the names. */
  text: string
  names: Name[]
  measures: Measure[]
  groups: GroupWord[]
  top?: number
  /** Skills, the author, the app: somebody asks about the project and not about the data. */
  topics: string[]
  /** The question before this one was answered. */
  follows: boolean
}

const has = (t: string, ...re: string[]) => re.every((x) => new RegExp(` (?:${x})(?= )`).test(t))

const VENDOR = '(?:vendors?|suppliers?|lieferante?n?|[a-z]*lieferanten)'
const MOST = '(?:most|the most|most often|mostly|usually|meist\\w*|am (?:haeufigsten|meisten|oeftesten)|haeufigste\\w*)'
const LONGEST = '(?:(?:the )?(?:longest|slowest)|most time|am (?:laengsten|langsamsten)|laengste\\w*|langsamste\\w*|die meiste zeit|(?:too|so) long|zu lange)'
const STEP = '(?:steps?|stages?|phases?|legs?|hand ?overs?|activit(?:y|ies)|schritte?n?|etappen?|phasen?|abschnitte?n?|uebergaben?|taetigkeite?n?|prozessschritte?n?)'
const FIRST = '(?:first|zuerst|als erste\\w*|als naechste\\w*|next|am ehesten|vorrangig|priorit\\w*|dringend\\w*|urgent\\w*)'
const TALK = '(?:talk\\w*|speak\\w*|call\\w*|phone|ring|contact\\w*|meet\\w*|approach\\w*|visit\\w*|reden|sprechen|rede|spreche|anrufen|rufen|ruf|rufe|kontaktieren|ansprechen|gespraech\\w*|kuemmern|zugehen|treffen)'
const CHANGED = '(?:(?:be |get |gets |got |being )?(?:changed|corrected|edited|amended|modified|adjusted|reworked)|changes?|corrections?|geaendert|aendern|korrigiert|angepasst|nachgearbeitet|nachgebessert|aenderungen|aenderung|korrekturen)'
const LONGER = '(?:(?:paid |any )?(?:later|longer|slower)|delay\\w*|(?:spaeter|langsamer|laenger)|verzoeger\\w*|aufgehalten)'

const VIEWS: { page: Extract<Step, { kind: 'view' }>['page']; view?: Extract<Step, { kind: 'view' }>['view']; is(t: string, h: Heard): boolean }[] = [
  { page: 'map', is: (t) => has(t, '(?:process|prozess|purchasing|einkaufs) ?(?:map|graph|flow|flow ?chart|chart|diagram|landscape|karte|landkarte|diagramm|graph|bild|modell|model|fluss)|[a-z]*prozesskarte|flow ?charts?|flussdiagramm|landkarte|(?:map|karte) (?:of|from|vom|von|des) (?:the |dem |unserem |our )?(?:process|prozess(?:es)?)|directly follows graph|dfg') },
  { page: 'powerbi', is: (t) => has(t, 'power ?bi|pbix|pbip') && has(t, 'reports?|berichte?|bericht\\w*|files?|dateie?n?|dashboards?|download\\w*|herunterladen|versions?|version|models?|modelle?|measures?|dax|star schema|sternschema|open|oeffnen|oeffne|import\\w*|importieren|see|sehen|zeig\\w*|show|where|wo|there|gibt') && !has(t, 'he|she|they|bao|author|autor|entwickler|developer|person|skills?|experience|erfahrung|kenntnisse|knows?|kennt|kennst|koennen sie|kannst du power|du') },
  { page: 'actions', is: (t) => has(t, '(?:action|improvement) ?plan|massnahmenplan|aktionsplan|handlungsplan|plan of action|to ?do (?:list|liste)|massnahmenliste') },
  { page: 'board', is: (t) => has(t, 'dash ?boards?|cockpits?|kpi(?:s)? ?(?:overview|board|uebersicht|sheet)|kennzahlen ?(?:uebersicht|cockpit|blatt)|(?:overview|uebersicht) (?:of|ueber|der|aller|all)(?: \\w+){0,3} (?:kpis?|kennzahlen|key figures|metrics)|alle kennzahlen|all (?:the )?(?:kpis|key figures|metrics)') },
  { page: 'waiting', is: (t, h) => !h.groups.some((x) => x !== 'step' && x !== 'wait') && !h.measures.some((m) => m !== 'changed' && !isSpan(m)) && (has(t, 'bottle ?necks?|engpae?ss\\w*|engpass|flaschenhals\\w*|nadeloehr') || has(t, STEP, LONGEST) || (has(t, 'where|wo|woran') && has(t, '(?:wait\\w*|stuck|stand still|idle|sit|sits|lie|lies|lost|lose|hang\\w*|warte\\w*|liegen?|liegt|haengen|haengt|stehen|steht|stockt|stocken|verlieren|verloren|klemmt|verlier\\w*)', `${LONGEST}|time|zeit|tage|days|stuck|liegen|haengt|haengen|stockt|klemmt`))) },
  { page: 'blocks', is: (t, h) => (h.measures.includes('blocked') || has(t, '(?:payment |zahl(?:ungs?)?)?(?:blocks?|sperren?|sperre)|(?:blocked|gesperrte?\\w*) (?:payments?|invoices?|zahlung\\w*|rechnung\\w*|items?|positionen)|gesperrt\\w*')) && has(t, `${LONGER}|cost\\w* time|kosten? zeit|(?:lose|losing|lost|verlieren|verliert|kosten|kostet|cost)|slow\\w*|bremst|bremsen`) && !h.groups.length },
  { page: 'changes', is: (t, h) => !h.groups.some((x) => x !== 'step') && has(t, 'what|which(?: \\w+)? (?:things?|fields?|parts?|data|values?|kinds?|types?|changes?|corrections?)|was|welche (?:dinge|felder|daten|werte|angaben|arten?|aenderung\\w*|korrektur\\w*)|woran', CHANGED, MOST) && !has(t, 'why|warum|wieso|vendor|vendors|lieferant\\w*|helps?|hilft|against|gegen') },
]

/** The steps somebody may mean by one noun. */
const KIND: [string, string][] = [
  ['Change Price', '(?:unit )?prices?|price changes?|preise?n?|preisaenderung\\w*|einzelpreis\\w*'],
  ['Change Quantity', 'quantit(?:y|ies)|amounts? ordered|quantity changes?|mengen?|mengenaenderung\\w*|stueckzahl\\w*'],
  ['Delete Purchase Order Item', 'deletions?|deleted|loeschung\\w*|geloescht\\w*'],
  ['Cancel Invoice Receipt', 'cancelled invoices?|invoice cancellations?|stornierte rechnung\\w*|rechnungsstorn\\w*'],
  ['Cancel Goods Receipt', 'cancelled (?:goods )?receipts?|stornierte wareneing\\w*'],
  ['Change Approval for Purchase Order', 'approvals?|freigaben?'],
]
const INVOICE = '(?:invoices?|bills?|rechnung(?:en)?)'
const GOODS = '(?:goods(?: receipts?)?|deliver(?:y|ies|ed)|waren?|wareneing(?:ang|aenge)|lieferung(?:en)?|geliefert)'

const WORSE = '(?:worse|worst|worsen\\w*|deteriorat\\w*|declin\\w*|schlechter|schlimmer|verschlechter\\w*|gestiegen|zugenommen|rose|risen|increased|went up|gone up)'
const BETTER = '(?:better|best|improv\\w*|progress|besser|verbesser\\w*|gesunken|abgenommen|fell|fallen|dropped|decreased|went down|gone down|fortschritte?)'
const OVER = '(?:over (?:the )?(?:year|time|months)|during the year|in the course|(?:through|throughout) the year|since|seit|ueber(?:s| das)? jahr|im (?:laufe|verlauf)|mit der zeit|im zeitverlauf|between|zwischen|from|von|compared|q[1-4]|half|halbjahr|quarter|quartal)'

/** Words around the questions about one thing, about value and about steps that repeat. */
const SMALL = '(?:capacity|kapazitaet\\w*|einzige[nrs]?|nehmen|vornehmen|dieses|against|gegen|tied|steckt|haengt|aufs|schneiden|derselben|mehrfach|till|lifted|real)'
const GROUPS: Partial<Record<GroupWord, GroupId>> = { vendor: 'vendor', area: 'area', subarea: 'subarea', type: 'type', flow: 'flow', document: 'document', company: 'company', month: 'month', weekday: 'weekday' }
/** These say by themselves that something changed. */
const GOT = '(?:improved|worsened|deteriorated|got (?:better|worse|slower|faster)|(?:have|has|haben|hat) sich (?:\\\\w+ )?(?:verbessert|verschlechtert)|sich (?:verbessert|verschlechtert)|(?:besser|schlechter|schlimmer) geworden|verbessert haben|verschlechtert haben)'
const QUARTERLY = '(?:quarterly|quartalsweise|(?:per|by|each|every|pro|je|nach|jedes|and|und|across|x) (?:quarters?|quartale?n?)|quarter by quarter|quartal fuer quartal)'
const HEAT = '(?:heat ?maps?|heat ?matrix|matrix|matrize|cross ?tab\\w*|kreuztabelle\\w*|pivot\\w*|waermebild|waermekarte|raster)'

/** A question that starts with a verb wants a yes or no. */
/** Small numbers written as words, in "within two weeks". */
const COUNT: Record<string, number> = { one: 1, a: 1, einer: 1, two: 2, zwei: 2, three: 3, drei: 3, four: 4, vier: 4 }
const YES = /^ (?:(?:and|und|also|ok|hey|so|aber|but) )?(?:do|does|did|is|are|was|were|has|have|can|dauer\w*|braucht|brauchen|ist|sind|war|waren|wird|werden|bremst|bremsen|kostet|kosten|haben|hat|gibt|kommt|kommen|werden|bezahlen|bekommen|verlieren|liegt|zahlen|machen) /

export interface Exact {
  plan: Plan
  /** Words of the question these rules know although the general reader does not. */
  words: RegExp
}
const plan = (...steps: Step[]): Exact => ({ plan: { steps }, words: KNOWN })
/** Everything the rules above look for, so that it does not count as "not understood". */
const KNOWN = new RegExp(`^(?:${[HEAT, VENDOR, MOST, LONGEST, STEP, FIRST, TALK, CHANGED, LONGER, WORSE, BETTER, SMALL, OVER, QUARTERLY, INVOICE, GOODS, ...KIND.map((x) => x[1])].join('|').replace(/ \?/g, '')}|ignor\\w*|tiny|small\\w*|kleine\\w*|winzig\\w*|together|zusammen|combination\\w*|kombination\\w*|darkest|hottest|view|ansicht|chart|picture|points?|prozentpunkte?n?|factor|faktor|times|cells?|felder|only|nur|frag\\w*|questions?|ask|genau|exactly|early|late|schon|already|usually|typical\\w*|typisch\\w*|average|median|mittelwert|once|einmal|verstoesse?n?|verstoss|violations?|breaches|concrete\\w*|konkret\\w*|maps?|[a-z]*karte|power|bi|cover\\w*|bevor|uebers?|waren?s|fast|call|frage?|bedarf\\w*|demand|planning|planung|gesperrt\\w*|blocked|sperren?|dash ?boards?|cockpit|[23]|ways?|wege?|zeig\\w*|show|[a-z]*quote[a-z]*|rates?|verlier\\w*|los(?:e|t|ing)|path|percent\\w*|within|innerhalb|binnen|invoices?|days|tagen|paid|bezahlt|oeffnen|bericht|open|larger?|bigger?|smaller?|gross\\w*|groess\\w*|doppelte\\w*|duplicate\\w*|double|twice|bring\\w*|improvement|impact|look|auditors?|approvals?|approved|freigabe\\w*)$`)

/** All conditions the question names, with two areas next to each other meaning either of them. */
function together(names: Name[]): Filter {
  const out: Condition[] = []
  for (const { cond } of names) {
    const old = out.find((x) => 'by' in x && 'by' in cond && x.by === cond.by && !!x.not === !!cond.not)
    if (old && 'by' in old && 'by' in cond) old.is = [...new Set([...old.is, ...cond.is])]
    else if (!out.some((x) => JSON.stringify(x) === JSON.stringify(cond))) out.push(structuredClone(cond))
  }
  return out
}
const isMonth = (c: Condition): c is { ordered: [string, string] } => 'ordered' in c
const next = (m: string) => (m.endsWith('-12') ? `${+m.slice(0, 4) + 1}-01` : `${m.slice(0, 5)}${String(+m.slice(5) + 1).padStart(2, '0')}`)

/** "In March and April" with a grouping of its own is one stretch of time, not a comparison. */
function stretch(where: Filter): Filter | null {
  const months = where.filter(isMonth).sort((a, b) => (a.ordered[0] < b.ordered[0] ? -1 : 1))
  if (months.length < 2) return where
  for (let k = 1; k < months.length; k++) if (next(months[k - 1].ordered[1]) !== months[k].ordered[0]) return null
  return [...where.filter((x) => !isMonth(x)), { ordered: [months[0].ordered[0], months[months.length - 1].ordered[1]] }]
}

export function exact(h: Heard, items: Items): Exact | null {
  const t = h.text
  const where = together(h.names)
  const rest = where.filter((x) => !isMonth(x))
  const periods = h.names.map((x) => x.cond).filter(isMonth)
  const measure = h.measures.find((m) => m !== 'problem' && m !== 'items') ?? h.measures.find((m) => m === 'problem')
  const share = measure && !isSpan(measure) ? measure : undefined
  const why = has(t, 'why|warum|wieso|weshalb|reasons?|gruende?')
  const whatIf = has(t, 'if|wenn|falls|suppose|angenommen|would|wuerde\\w*|waere\\w*')
  const by = [...new Set(h.groups.flatMap((x) => GROUPS[x] ?? []))]

  // ---- Raw names the app does not carry
  // The raw data gives every vendor a second name. The app shows the vendor number only.
  const second = / vendor_(\d{1,4}) /.exec(h.raw)
  if (second) return plan({ kind: 'missing', topic: 'vendorname', name: `vendor_${second[1]}`, where: [] })
  if (/ (?:user|batch)_\d+ /.test(h.raw)) return plan({ kind: 'missing', topic: 'people', where: [] })

  // ---- Value of an item
  // "Are big ticket items more error prone than the cheap stuff?"
  const costly = has(t, '(?:big|high) ?tickets?|expensive|pric(?:e)?y|costly|high(?:er)? ?value|valuable|teure\\w*|teurere\\w*|hochwertig\\w*|hochpreisig\\w*|kostspielig\\w*|hohe[mnrs]? (?:bestell)?wert')
  if (costly && !why && !by.length && !share?.match(/^step:/) && has(t, 'than|als|more|mehr|often|oefter|haeufiger|prone|anfaellig\\w*|worse|schlechter|cheap\\w*|guenstig\\w*|billig\\w*')) return plan({ kind: 'count', measure: share ?? 'problem', stat: 'value', where: stretch(where) ?? rest })
  // "In which area is the most value tied up in items with a problem?"
  const worth = has(t, 'value|bestellwert\\w*|wert|werte|volumen|volume|money|geld')
  if (worth && !costly && !why && by.length === 1 && by[0] !== 'path' && share && has(t, `${MOST}|highest|hoechste\\w*|biggest|largest|groesste\\w*`)) return plan({ kind: 'spend', by: by[0], where: [...(stretch(where) ?? rest), share === 'clean' ? { check: 'any', not: true } : { check: share === 'problem' ? 'any' : share } as Condition] })

  // "Which steps run more than once on the same item?"
  if (!why && has(t, STEP) && has(t, 'more than once|several times|multiple times|twice|repeat\\w*|again|mehrfach|mehrmals|doppelt|wiederhol\\w*') && !share?.match(/^(?:duties|early|prepaid|rule:)/) && !by.some((x) => x !== 'month'))
    return plan(...['Record Goods Receipt', 'Record Invoice Receipt', 'Clear Invoice'].map((step): Step => ({ kind: 'count', measure: 'items', stat: 'count', where: [...rest.filter((x) => !('step' in x)), { step, times: 2 }] })))

  // ---- One thing only
  const single = has(t, "(?:only|just)(?: \\w+){0,3} (?:one|a single|1)|(?:one|a single|1)(?: \\w+){0,1} only|single most \\w+|nur(?: \\w+){0,4} (?:ein|eine|einen|eines|einer|1|einzige\\w*)|(?:einzige[nrs]?)")
  if (single && !why && !measure && has(t, `fix\\w*|solve|change|tackle|improve|do|capacity|focus|start|loes\\w*|aender\\w*|beheb\\w*|angeh\\w*|kapazitaet\\w*|kuemmern|vornehmen|nehmen|anfangen|${FIRST}`)) {
    if (by[0] === 'area') return plan({ kind: 'rank', by: 'area', measure: 'problem', stat: 'share', min: 1000, where: stretch(where) ?? rest })
    if (!by.length && !has(t, VENDOR)) return plan({ kind: 'fix', fixes: [{ check: 'duties', where: [] }], see: 'problem', only: true, where: [] })
  }

  // ---- Groups by a stretch of time
  const some = rest.find((x): x is Extract<Condition, { by: unknown }> => 'by' in x && !x.not && x.is.length > 1 && x.by !== 'class')
  // "Rework per month for Packaging, Sales and Additives": the names are the rows.
  if (!why && by.length === 1 && by[0] === 'month' && some) {
    const w = stretch(where)
    if (w) return plan({ kind: 'cross', measure: measure ?? 'problem', by: some.by, across: 'month', where: w })
  }
  // "Time to payment by type of check, first against third quarter": every group in both periods.
  if (!why && by.length === 1 && by[0] !== 'month' && by[0] !== 'vendor' && (measure || has(t, 'times?|days|long|[a-z]*(?:zeit|zeiten|dauer)|tage|lange')) && periods.length === 2 && periods.every((x) => +x.ordered[1].slice(5) - +x.ordered[0].slice(5) === 2 && +x.ordered[0].slice(5) % 3 === 1)) return plan({ kind: 'cross', measure: measure ?? 'order_paid', by: by[0], across: 'quarter', where: rest })
  // "Which vendor improved the most from the first half to the second?"
  if (!why && by.length === 1 && by[0] !== 'month' && has(t, 'verbessert|verschlechtert|improved|worsened') && has(t, '(?:first|1|1st|ersten?|1ten)(?: \\w+){0,4} (?:second|2|2nd|zweiten?)(?: (?:half|halbjahr\\w*|haelfte))?')) return plan({ kind: 'shift', measure: measure ?? 'problem', by: by[0], from: ['2018-01', '2018-06'], to: ['2018-07', '2018-12'], where: rest, ...(has(t, 'verschlechtert|worsened') ? { worse: true as const } : {}) })
  // "How many items are stuck in a payment block, and for how long?"
  if (!why && !by.length && measure === 'blocked' && has(t, 'how many|wie viele?|how often|wie oft') && has(t, 'how long|wie lang\\w*|until|till|bis')) return plan({ kind: 'count', measure: 'blocked', stat: 'count', where: stretch(where) ?? rest }, { kind: 'view', page: 'blocks', where: stretch(where) ?? rest })
  // "By how many points are services worse than normal items?"
  if (!why && !by.length && rest.length === 1 && 'by' in rest[0] && !rest[0].not && has(t, 'percentage points?|prozentpunkte?n?|percent points?') && has(t, 'than|als|against|gegenueber|versus|vs')) return plan({ kind: 'compare', measures: [measure ?? 'problem'], sides: [[rest[0]], [{ ...rest[0], not: true }]], where: stretch(where.filter(isMonth)) ?? [] })

  const impact = has(t, VENDOR) && has(t, '(?:biggest|largest|most|greatest|strongest|groesste\\w*|meiste\\w*|staerkste\\w*) (?:improvement|impact|effect|lever|potential|gain|difference|verbesserung|wirkung|hebel|potenzial|effekt)|(?:improve|help|bring|gain) (?:us )?(?:the )?most|am meisten (?:bringen|bringt|verbessern|bewirken)')
  if (impact && !why && !share?.match(/^(?:early|changed|duties|prepaid|step:|rule:)/)) return plan({ kind: 'view', page: 'calls', where: stretch(where) ?? rest })
  // ---- A view by its name, or by the question it answers
  if (!why && !whatIf && !h.topics.includes('author')) {
    const ways = [/ 2 (?:way|wege?)\w* /, / 3 (?:way|wege?)\w* /, / (?:consignment|konsignation\w*) /].map((re, k) => (re.test(t) || h.names.some((x) => 'by' in x.cond && x.cond.by === 'flow' && x.cond.is.some((y) => y.startsWith(['2', '3', 'Cons'][k])))))
    // "Do we pay faster with 2-way matching than with 3-way?"
    if (ways[0] && ways[1] && !h.groups.length && (measure || has(t, 'slower|longer|faster|quicker|sooner|better|worse|langsamer|laenger|schneller|frueher|besser|schlechter|how long|wie lange?|days|tage'))) {
      const flows = groups(items, 'flow').names
      const slow = has(t, 'slower|longer|langsamer|laenger')
      const fast = has(t, 'faster|quicker|sooner|schneller|frueher')
      const m = measure ?? (slow || fast || has(t, 'how long|wie lang\\w*|days|tage') ? 'order_paid' : 'problem')
      const sides = ['2', '3'].map((n): Filter => [{ by: 'flow', is: flows.filter((x) => x.startsWith(n)) }])
      if (sides.every((x) => 'by' in x[0] && x[0].is.length)) return plan({ kind: 'compare', measures: [m, ...(m === 'order_paid' ? [] : ['order_paid' as const])], sides: sides as [Filter, Filter], where: rest.filter((x) => !('by' in x && x.by === 'flow')), ...(slow ? { claim: 'more' as const } : fast ? { claim: 'less' as const } : {}) })
    }
    // "Which vendor should I talk to first, and what do I ask them?"
    if (has(t, VENDOR, TALK) && has(t, `${FIRST}|(?:which|welche\\w*|who|whom|wen|wem) (?:\\w+ )?${VENDOR}`) && !share?.match(/^(?:changed|early|duties|prepaid|step:|rule:)/) && !h.names.some((x) => 'by' in x.cond && x.cond.by === 'vendor')) {
      const ask = has(t, 'frage?n?|fragst|ask|questions?|say|sagen|discuss|besprechen|about what|worueber')
      return plan({ kind: 'view', page: 'calls', where: stretch(where) ?? rest }, ...(ask ? [{ kind: 'write', what: 'questions', where: [{ by: 'vendor', is: ['*'] }] } as Step] : []))
    }
    // "What should I ask vendorID_0550?"
    const vendor = h.names.find((x) => 'by' in x.cond && x.cond.by === 'vendor' && !x.cond.not)
    if (vendor && !by.length && has(t, '(?:what|was|which questions?|welche fragen?)(?: \\w+){0,4} (?:ask|discuss|raise|bring up|talk|fragen|frage|ansprechen|besprechen|klaeren)')) return plan({ kind: 'write', what: 'questions', where: [vendor.cond], ...(share && ['early', 'changed', 'duties', 'prepaid'].includes(share) ? { measure: share } : {}) })
    if (has(t, 'auditors?|audit|internal control|pruefer\\w*|revision|wirtschaftspruef\\w*|compliance') && has(t, 'where|what|which|wo|was|worauf|welche\\w*') && has(t, 'look\\w*|check\\w*|focus|start|examine|care|schauen|hinschauen|pruefen|ansehen|anfangen|achten|interess\\w*') && !measure) return plan({ kind: 'view', page: 'duties', where: stretch(where) ?? rest })
    if (has(t, '(?:cash |early payment )?discounts?|skonto\\w*|skonti') && !share?.match(/^(?:early|changed|duties|prepaid)/)) return plan({ kind: 'missing', topic: 'terms', where: rest })
    // "Do we pay too early?" is one of the four checks; whether an invoice was due is not in the data.
    if (!by.length && !why && !measure?.match(/^(?:early|rule:|step:)/) && has(t, '(?:pay|paid|paying|payments?|bezahl\\w*|zahlen|zahlung\\w*)(?: \\w+){0,4} (?:too|zu) (?:early|soon|frueh)|(?:too|zu) (?:early|soon|fruehe?n?) (?:payments?|paid|zahlungen|bezahlt|gezahlt)') && !has(t, INVOICE, 'arriv\\w*|comes?|kommen|kommt')) return plan({ kind: 'count', measure: 'prepaid', stat: 'count', yesNo: YES.test(t) || undefined, where: stretch(where) ?? rest })
    // Several invoices for one item may be part deliveries. The number is there, the reason is not.
    if (!by.length && has(t, '(?:duplicate|double|doubled|duplicated|doppelte\\w*|mehrfache\\w*) (?:invoices?|bills?|rechnung(?:en)?)|(?:invoiced|billed) twice|doppelt (?:berechnet|abgerechnet|in rechnung|gebucht|bezahlt)|(?:pay|paid|paying|bezahl\\w*|zahlen)(?: \\w+){0,4} (?:twice|doppelt)|rechnung(?:en)?(?: \\w+){0,3} doppelt')) return plan({ kind: 'count', measure: 'items', stat: 'count', where: [...(stretch(where) ?? rest).filter((x) => !('step' in x)), { step: 'Record Invoice Receipt', times: 2 }] })
    // "What share of orders was approved?"
    if (!by.length && !share?.match(/^(?:early|changed|duties|prepaid|rule:)/) && has(t, 'how (?:many|much|often)|share|percent\\w*|wie (?:viele?n?|oft|hoch)|anteil|prozent|problems?|probleme?n?|issues?|work|funktionier\\w*') && has(t, 'approvals?|approved|freigaben?|freigegeben|genehmig\\w*')) {
      const w = (stretch(where) ?? rest).filter((x) => !('step' in x))
      return has(t, 'no|not|without|never|keine?n?|nicht|ohne|nie') ? plan({ kind: 'count', measure: 'items', stat: 'count', where: [...w, { step: 'Release Purchase Order', not: true }] }) : plan({ kind: 'count', measure: 'step:Release Purchase Order', stat: 'share', where: w })
    }
    for (const v of VIEWS) if (v.is(t, h)) return plan({ kind: 'view', page: v.page, ...(v.view ? { view: v.view } : {}), ...(v.page === 'blocks' && YES.test(t) ? { claim: 'more' as const } : {}), where: v.page === 'powerbi' ? [] : (stretch(where) ?? rest) })
  }
  if (whatIf) return null
  // The log says that a payment was held back, never why.
  if (why && measure === 'blocked' && !by.length && has(t, `${LONGER}|long|lange|slow\\w*|langsam\\w*`)) return plan({ kind: 'view', page: 'blocks', where: stretch(where) ?? rest })
  if (why && measure === 'blocked' && !by.length) return plan({ kind: 'why', measure, where: stretch(where) ?? rest, cause: true })
  // "Why is the quantity changed so often there: is it demand or the vendor?"
  const either = has(t, 'or|oder') && has(t, "demand|needs?|requirements?|planning|forecast\\w*|bedarf\\w*|planung|disposition|prognose\\w*|mistakes?|fehler\\w*|people|training|schulung|system|software|season\\w*|saison\\w*")
  if (why && either && measure && !isSpan(measure) && !by.some((x) => x !== 'vendor')) return plan({ kind: 'why', measure, where: stretch(where) ?? rest, cause: true })

  // ---- Two directions
  const quarters = has(t, QUARTERLY)
  // "Only in Sales and CAPEX, per quarter": the names are the rows.
  const named = rest.find((x): x is Extract<Condition, { by: unknown }> => 'by' in x && !x.not && x.is.length > 1 && x.by !== 'class')
  const rows: GroupId[] = by.filter((x) => !(quarters && x === 'month'))
  if (quarters && !rows.length && named) rows.push(named.by)
  const cols = quarters ? 'quarter' : rows.length > 1 ? (rows.includes('month') ? 'month' : rows[1]) : undefined
  const row = rows.find((x) => x !== cols)
  // "Which vendor is behind most of them, and in which area is it?" asks about the winner.
  const winner = by.includes('vendor') && has(t, '(?:and|und) (?:in |at |bei )?(?:which|what|welche\\w*)')
  const linked = !winner && has(t, `(?:by|per|each|every|je|pro|nach|for|fuer|across|split|aufgeteilt|together|zusammen|combination|kombination|and which|(?:and|und) (?:in |at |for |by |bei |fuer )?(?:which|what|welche\\w*)|x|vs|versus)|${HEAT}`)
  if (quarters && !row && !why && !periods.length) return plan({ kind: 'trend', measure: measure ?? (has(t, 'items?|orders?|positionen|bestellungen|volume|how many|wie viele') ? 'items' : 'problem'), where: rest, quarters: true })
  if (!why && row && cols && linked && !(h.names.length && periods.length > 1 && cols === 'month') && !has(t, 'biggest|largest|groesste\\w*|value|bestellwert\\w*|spend(?! area)')) {
    const count = !share && !measure && has(t, 'items?|orders?|positionen|bestellungen|how many|wie viele|anzahl|volume')
    const w = stretch(where)
    if (w) return plan({ kind: 'cross', measure: measure ?? (count ? 'items' : 'problem'), by: row, across: cols, where: w, ...(share && has(t, '(?:the )?most|(?:die )?meisten|number|anzahl|how many|wie viele|count') && !has(t, 'rates?|share|percent\\w*|[a-z]*quoten?|anteil\\w*|prozent\\w*|most often') ? { byNumber: true as const } : {}), ...(has(t, 'lowest|least|fewest|best|niedrigste\\w*|wenigste\\w*|am wenigsten|beste\\w*|seltenste\\w*') ? { least: true } : {}) })
  }
  if (!why && has(t, HEAT) && by.length < 2) {
    const area = by[0] && by[0] !== 'month' ? by[0] : 'area'
    if (by[0] === 'month') return plan({ kind: 'cross', measure: measure ?? 'problem', by: 'area', across: 'month', where: stretch(where) ?? rest })
    if (area === 'area' && (!share || ['problem', 'changed', 'early', 'duties', 'prepaid'].includes(share))) return plan({ kind: 'view', page: 'matrix', ...(share ? { view: { see: share as 'problem' } } : {}), where: stretch(where) ?? rest })
    return plan({ kind: 'cross', measure: measure ?? 'problem', by: area, across: 'month', where: stretch(where) ?? rest })
  }

  // ---- Better or worse from one period to another
  const worse = has(t, WORSE)
  if (!why && (worse || has(t, BETTER)) && by.length === 1 && by[0] !== 'month' && by[0] !== 'weekday' && (periods.length === 2 || (has(t, `${OVER}|${GOT}`) && periods.length < 2)) && !has(t, 'than|als')) {
    const [a, b] = periods.length === 2 ? [...periods].sort((x, y) => (x.ordered[0] < y.ordered[0] ? -1 : 1)).map((x) => x.ordered) : periods.length ? [monthsBefore(periods[0].ordered, items), periods[0].ordered] : []
    // Without a period in the question the answer compares the two halves of the finished months.
    return plan({ kind: 'shift', measure: measure ?? 'problem', by: by[0], ...(a && b ? { from: a, to: b } : {}), where: rest, ...(worse ? { worse: true as const } : {}), })
  }
  // "Are invoices before the order getting better or worse over the year?"
  if (!why && !by.length && !periods.length && measure && has(t, OVER) && !has(t, 'between|zwischen|from|von|correlat\\w*|korrel\\w*') && (worse || has(t, BETTER) || has(t, 'develop\\w*|entwickel\\w*|entwicklung|trend\\w*|change\\w*|veraender\\w*'))) return plan({ kind: 'trend', measure, where: rest, ...(worse || has(t, BETTER) ? { claim: worse ? ('more' as const) : ('less' as const) } : {}) })
  // "It says 29 days for December, before it was 80. Did we get faster?"
  const late = !periods.length ? null : items.times ? openMonths(items) : new Set(items.source === 'file' ? [] : UNFINISHED)
  if (!why && !by.length && late && periods.some((x) => late.has(x.ordered[1])) && has(t, '(?:got|get|getting|become|became|geworden|wurden|werden|sind wir|are we)') && has(t, 'faster|quicker|speed\\w*|schneller|kuerzer|shorter')) return plan({ kind: 'trend', measure: measure && isSpan(measure) ? measure : 'order_paid', where: rest, focus: 'end', claim: 'less' })

  // ---- What comes first
  const inv = new RegExp(` ${INVOICE} `).exec(t)?.index ?? -1
  const goods = new RegExp(` ${GOODS} `).exec(t)?.index ?? -1
  const sooner = / (?:before|bevor|vor|ehe|earlier than|ahead of|prior to|frueher als) /.exec(t)?.index ?? -1
  const after = / (?:after|nach|nachdem|later than|spaeter als) /.exec(t)?.index ?? -1
  if (inv >= 0 && goods >= 0 && !has(t, 'what happens|was passiert|what comes|was kommt') && (sooner >= 0 || after >= 0) && !why && !h.measures.some((m) => m === 'prepaid' || m === 'early' || isSpan(m)) && by.length < 2 && !has(t, 'paid|pay|payments?|bezahlt|zahlen|gezahlt|zahlung\\w*|dauert|lange|long|days|tage|order|orders|bestellung\\w*')) {
    // "The invoice before the goods" and "before the goods, the invoice" are the same order.
    const word = sooner >= 0 ? sooner : after
    const [x, y] = word < Math.min(inv, goods) ? (inv < goods ? ['Record Goods Receipt', 'Record Invoice Receipt'] : ['Record Invoice Receipt', 'Record Goods Receipt']) : inv < goods ? ['Record Invoice Receipt', 'Record Goods Receipt'] : ['Record Goods Receipt', 'Record Invoice Receipt']
    return plan({ kind: 'before', ...(sooner >= 0 ? { first: x, then: y } : { first: y, then: x }), ...(by[0] ? { by: by[0] } : {}), ...(YES.test(t) ? { yesNo: true } : {}), where: stretch(where) ?? rest })
  }

  // ---- Two kinds of change side by side
  const kinds = KIND.filter(([, re]) => has(t, re)).map(([x]) => x)
  if (kinds.length === 2 && !why && !by.length && has(t, 'or|oder|than|als|vs|versus') && has(t, `${CHANGED}|more often|haeufiger|oefter|more|mehr|which is|was ist`) && !has(t, 'fix\\w*|avoid\\w*|useful|worth|helps?|hilft|bringt|lohnt|nuetzlich\\w*|zuerst|first')) return plan({ kind: 'versus', steps: [kinds[0], kinds[1]], where: stretch(where) ?? rest })

  // "How many items had both the price and the quantity changed?"
  if (kinds.length === 2 && !why && !by.length && has(t, 'and|und|both|beides|sowohl|sowie|plus') && has(t, 'how (?:many|much|often)|share|percent\\w*|wie (?:viele?n?|oft|hoch)|anteil|prozent')) return plan({ kind: 'count', measure: 'items', stat: 'count', where: [...(stretch(where) ?? rest), { step: kinds[0] }, { step: kinds[1] }] })
  // "Do items that got changed get paid later?"
  if (!why && !by.length && !kinds.length && has(t, '(?:got|get|gets|were|are|was|been) (?:changed|corrected|edited|reworked)|geaendert\\w*|korrigiert\\w*|nachgearbeitet\\w*|(?:changed|corrected|reworked) (?:items?|orders?)|rework|nacharbeit|corrections?|korrekturen?') && has(t, '(?:paid|pay|settled|bezahlt|gezahlt)', LONGER)) return plan({ kind: 'compare', measures: ['order_paid'], sides: [[{ check: 'changed' }], [{ check: 'changed', not: true }]], where: stretch(where) ?? rest, claim: 'more' })

  // "How much longer do corrected items take?"
  if (!why && !by.length && !kinds.length && has(t, '(?:changed|corrected|reworked) (?:items?|orders?|ones)|(?:korrigierte\\w*|geaenderte\\w*|nachgearbeitete\\w*) (?:positionen|bestellungen)') && has(t, 'how long|how much longer|longer|slower|days|wie lang\\w*|laenger|langsamer|tage')) return plan({ kind: 'compare', measures: ['order_paid'], sides: [[{ check: 'changed' }], [{ check: 'changed', not: true }]], where: stretch(where) ?? rest, ...(YES.test(t) ? { claim: 'more' as const } : {}) })
  // "Do services take longer than goods?"
  const service = rest.length === 1 && 'by' in rest[0] && rest[0].by === 'type' && rest[0].is.includes('Service')
  if (service && !why && !by.length && has(t, 'than (?:the )?(?:goods|materials?|products?)|als (?:die )?(?:waren?|material\\w*|gueter|produkte)')) return plan({ kind: 'compare', measures: [measure ?? (has(t, 'longer|slower|faster|laenger|langsamer|schneller|dauer\\w*') ? 'order_paid' : 'problem')], sides: [rest, [{ by: 'type', is: ['Service'], not: true }]], where: periods.length === 1 ? periods : [], claim: has(t, 'faster|quicker|fewer|less|better|schneller|weniger|besser|seltener') ? 'less' : 'more' })

  // "What share is paid within 30 days?"
  const limit = / (?:within|inside|innerhalb(?: von)?|binnen|in (?:under|less than|at most|unter|weniger als|hoechstens|maximal)|(?:after|nach) (?:at most|spaetestens)) (\d+|one|a|einer|two|zwei|three|drei|four|vier) (days?|tagen?|weeks?|wochen?) /.exec(h.raw)
  if (limit && !why && !by.length && (measure === 'paid' || !measure || isSpan(measure)) && has(t, 'how (?:many|much|often)|share|percent\\w*|proportion|rate|wie (?:viele?|oft|hoch)|anteil|quote|prozent|most|mostly|usually|meisten?s?|normalerweise|ueblicherweise')) {
    const goods = has(t, `${GOODS}|arriv\\w*|deliver\\w*|geliefert|da`)
    return plan({ kind: 'within', span: goods && !has(t, 'paid|pay|payment|[a-z]*zahl\\w*') ? 'order_goods' : has(t, INVOICE) ? 'booked_paid' : 'order_paid', days: (+limit[1] || COUNT[limit[1]]) * (/^w/.test(limit[2]) ? 7 : 1), ...(YES.test(t) ? { yesNo: true } : {}), where: rest.filter((x) => !('took' in x)) })
  }
  // "Is it the standard way?" is about the path and not about standard items.
  if (has(h.raw, '(?:standard|normal|happy|planned|ideal|usual|expected|target|intended) ?(?:path|process|way|route|flow)|(?:standard|ideal|normal|soll|wunsch) ?(?:weg|prozess|ablauf|pfad)\\w*|(?:planned|geplanten?|normalen?|ueblichen?) (?:weg|ablauf|prozess)') && !why && !by.length) {
    const other = rest.filter((x) => !('by' in x && (x.by === 'type' || x.by === 'document') && x.is.some((y) => y.startsWith('Standard'))))
    if (has(t, 'deviat\\w*|abweich\\w*|differ\\w*|leave|verlass\\w*|exceptions?|ausnahmen?')) return plan({ kind: 'rank', by: 'check', measure: 'problem', stat: 'count', where: other })
    if (has(t, 'how (?:many|much|often)|share|percent\\w*|wie (?:viele?|oft|hoch)|anteil|prozent')) return plan({ kind: 'count', measure: 'clean', stat: 'share', where: other }, { kind: 'paths', where: other })
    return plan({ kind: 'paths', where: other })
  }
  // "Show me the items that took more than 200 days"
  const over = / (?:more than|over|longer than|at least|mehr als|ueber|laenger als|mindestens) (\d+) (days?|tagen?|weeks?|wochen?) /.exec(h.raw)
  if (over && !why && !by.length && has(t, 'show|list|give|zeig\\w*|nenn\\w*|gib|which items|welche positionen') && !measure) return plan({ kind: 'count', measure: 'items', stat: 'count', where: [...rest.filter((x) => !('took' in x)), { took: has(t, `${GOODS}|arriv\\w*|deliver\\w*|lieferzeit`) && !has(t, 'paid|pay|payment|[a-z]*zahl\\w*') ? 'order_goods' : 'order_paid', days: [+over[1] * (/^w/.test(over[2]) ? 7 : 1), Infinity] }] })
  // "How is the delivery time distributed?"
  if (!why && !by.length && has(t, 'distribut\\w*|spread|histogram\\w*|verteil\\w*|streu\\w*|range') && (has(t, '[a-z]*(?:zeit|zeiten|dauer)|times?|days|tage|how long|wie lange') || (measure && isSpan(measure)))) return plan({ kind: 'time', span: measure && isSpan(measure) ? measure : has(t, `${GOODS}|liefer[a-z]*|delivery`) ? 'order_goods' : 'order_paid', where: stretch(where) ?? rest })
  // "Do larger orders have more problems?"
  if (!why && !by.length && !rest.length && has(t, '(?:large|larger|big|bigger|long|longer|small|smaller|gross\\w*|groess\\w*|klein\\w*) (?:purchase )?(?:orders?|pos|bestellung(?:en)?)|(?:order|bestell) ?(?:size|groesse|umfang)|orders? with (?:many|more|several) items|bestellungen mit (?:vielen|mehr|mehreren) positionen') && (share || has(t, 'better|worse|besser|schlechter|matter|rolle')) && !has(t, 'value|wert')) return plan({ kind: 'size', measure: share ?? 'problem', where: periods.length === 1 ? periods : [], ...(has(t, 'large\\w*|big\\w*|long\\w*|gross\\w*|groess\\w*') ? { claim: has(t, 'fewer|less|better|weniger|besser|seltener') ? ('less' as const) : ('more' as const) } : {}) })
  // "Are large vendors more reliable than small ones?"
  if (!why && has(t, `(?:large|larger|big|bigger|main|gross\\w*|groess\\w*|wichtig\\w*) ${VENDOR}`) && has(t, '(?:than|als|vs|versus) (?:\\w+ )?(?:small\\w*|klein\\w*|minor|others?|andere|rest)') && (items.dims.class || items.source !== 'file')) return plan({ kind: 'compare', measures: [measure ?? 'problem', ...(measure ? [] : ['order_goods' as const])], sides: [[{ by: 'class', is: ['A'] }], [{ by: 'class', is: ['C'] }]], where: rest.filter((x) => !('by' in x && x.by === 'class')), claim: has(t, 'better|reliable|zuverlaessig\\w*|fewer|less|besser|weniger|faster|schneller|seltener|cleaner') ? 'less' : 'more' })
  // "When were the most payments made?"
  if (!why && has(t, 'when|wann|which month|in which month|welche[rm] monat') && has(t, '(?:most|meisten|viele|many) (?:payments?|zahlungen)|(?:most|am meisten) (?:paid|bezahlt|gezahlt)') && !share?.match(/^(?:early|changed|duties|prepaid)/)) return plan({ kind: 'rank', by: 'paymonth', measure: 'items', stat: 'count', where: rest })
  // "How many vendors have no problems at all?"
  if (by.length === 1 && by[0] === 'vendor' && !why && has(t, `(?:how many|wie viele|which|welche\\w*|share of|anteil der|percent\\w* of|there|gibt es|any|some|manche|einige|have we|haben wir) (?:\\w+ )?${VENDOR}`) && has(t, '(?:no|not a single|zero|without any|without|free of|never|keine?n?|ohne|null|nie|kein einziges) (?:\\w+ )?(?:problem|problems|probleme|issues?|errors?|fehler|rework|nacharbeit|corrections?|korrekturen?|early invoices?|changes?|aenderungen?|cases?)|(?:completely|perfectly|voellig|komplett|ganz) (?:clean|sauber)')) return plan({ kind: 'loyal', free: share && share !== 'clean' ? share : 'problem', where: stretch(where) ?? rest })
  // "Which vendor has the most purchase orders?"
  if (by.length === 1 && by[0] === 'vendor' && !why && !share && has(t, 'most (?:purchase )?(?:orders|pos)|(?:die )?meisten bestellungen|am haeufigsten bestellt|order(?:ed)? (?:from )?(?:the )?most often|most often ordered|am (?:meisten|oeftesten) bestellt')) return plan({ kind: 'loyal', where: stretch(where) ?? rest })
  // "Is the price changed after the goods arrived?"
  if (!why && !by.length && kinds.length && kinds.length < 3 && kinds.every((x) => x.startsWith('Change ')) && kinds[0] !== 'Change Approval for Purchase Order' && has(t, `(?:after|nach|nachdem) (?:\\w+ )?${GOODS}|when (?:the )?goods|wenn die ware|ware (?:schon|bereits) da`) && !rest.length) return plan({ kind: 'view', page: 'changes', step: kinds[0], where: periods.length === 1 ? periods : [] })
  // ---- Single numbers the general reader does not know
  if (has(t, VENDOR) && has(t, 'only once|just once|one single time|a single time|only one (?:order|purchase order|time)|(?:just|exactly) one (?:order|purchase order)|nur (?:ein ?mal|1 ?mal|ein einziges mal|eine (?:einzige )?bestellung)|ein einziges mal|genau (?:ein ?mal|eine bestellung)') && !share) return plan({ kind: 'loyal', orders: 1, where: stretch(where) ?? rest })
  if (!by.length && !measure && has(t, '(?:average|mean|typical|usual|normal|median|durchschnitt\\w*|mittlere\\w*|typische\\w*|uebliche\\w*|im schnitt|im mittel|gewoehnlich\\w*)') && has(t, '(?:order |item )?(?:values?|worth|size)|[a-z]*wert|[a-z]*werte|wert|teuer|betrag|betraege') && !has(t, 'items? per|positionen (?:pro|je)')) return plan({ kind: 'worth', where: stretch(where) ?? rest })
  // "By how many points is Packaging below the average?"
  if (has(t, 'percentage points?|prozentpunkte?n?|percent points?|pp') && rest.length === 1 && 'by' in rest[0] && rest[0].is.length === 1 && !by.length && has(t, 'average|mean|durchschnitt\\w*|schnitt|mittel|company|unternehmen|rest|others|overall|insgesamt|elsewhere|sonst')) return plan({ kind: 'count', measure: share ?? 'problem', stat: 'share', where, points: true })
  // "How long did we wait for Additives on average?"
  if (!by.length && !why && !measure && has(t, 'wait(?:ed|ing)? for|gewartet|warten|wartet|warteten|auf (?:die )?(?:ware|lieferung)') && rest.some((x) => 'by' in x) && has(t, 'how long|wie lang\\w*|average|schnitt|durchschnitt\\w*|days|tage') && !has(t, 'payment|paid|zahlung|bezahl\\w*|money|geld|than|als')) {
    const w = stretch(where)
    if (w) return plan({ kind: 'time', span: 'order_goods' satisfies SpanId, where: w, ...(has(t, 'average|mean|schnitt|durchschnitt\\w*') ? { stat: 'mean' as const } : {}) })
  }
  // "The three largest vendors in Logistics by order value, and what share do they have together?"
  // "… and what share of the area is that?": the area is named already and asks for no ranking of its own.
  const own = by.filter((x) => !rest.some((y) => 'by' in y && y.by === x))
  if (own.length === 1 && own[0] !== 'month' && own[0] !== 'weekday' && has(t, '(?:[a-z]+ )?(?:order ?|purchase )?values?|spend|spending|volume|bestellwert\\w*|wert|volumen|ausgaben|umsatz') && !share && rest.some((x) => 'by' in x && x.by !== own[0]) && (h.top || has(t, 'biggest|largest|highest|top|groesste\\w*|hoechste\\w*|staerkste\\w*'))) return plan({ kind: 'spend', by: own[0], ...(h.top ? { top: h.top } : {}), where: stretch(where) ?? rest })
  // "Rework for Sales in March and April by vendor": the two months are one stretch.
  if (!why && by.length === 1 && by[0] !== 'month' && share && periods.length > 1 && !has(t, 'than|als|vs|versus|compared?|vergleich\\w*|or|oder|difference|unterschied')) {
    const w = stretch(where)
    if (w) return plan({ kind: 'rank', by: by[0], measure: share, stat: 'count', where: w, ...(h.top ? { top: h.top } : {}) })
  }
  // "What share goes straight through without any manual change?"
  if (!why && !by.length && has(t, 'straight through|ohne (?:jede |jegliche |eine )?(?:manuelle\\w* )?(?:aenderung|korrektur|eingriff|nacharbeit)\\w*|without (?:any |a )?(?:manual )?(?:changes?|corrections?|rework|intervention|touch)|no ?touch|touchless|dunkel\\w*') && has(t, 'how (?:many|much|often)|share|percent\\w*|proportion|rate|wie (?:viele?|oft|hoch)|anteil|quote|prozent')) return plan({ kind: 'count', measure: 'clean', stat: 'share', where: stretch(where) ?? rest })
  return null
}

/** The months in which many orders were still open when the log ends; the exact list needs data that comes later. */
const UNFINISHED = ['2018-09', '2018-10', '2018-11', '2018-12', '2019-01']

/** The stretch of the same length right before, or as much of it as the data has. */
function monthsBefore([a, b]: [string, string], items: Items): [string, string] {
  const at = (x: string) => 12 * +x.slice(0, 4) + +x.slice(5) - 1
  const name = (n: number) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
  const first = items.times ? at(groups(items, 'month').names[0]) : at(a)
  return [name(Math.max(first, at(a) - (at(b) - at(a) + 1))), name(at(a) - 1)]
}
