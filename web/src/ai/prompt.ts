// Everything the server asks the language model: the vocabulary of a plan, and the rules for
// writing a text. The app sends only a question and, for texts, the facts it has counted; what
// the model is told to do with them is fixed here, so nobody can use the server for anything else.

import type { Lang } from '../text/format.ts'

/** The model's words for what can be counted. They explain themselves, which saves instructions. */
export const WHAT = [
  'items',
  'order_value',
  'any_problem',
  'rework',
  'invoice_before_order',
  'one_person_two_jobs',
  'paid_before_goods',
  'went_through_without_problem',
  'paid',
  'unpaid',
  'payment_blocked',
  'price_changed',
  'quantity_changed',
  'goods_receipt_cancelled',
  'invoice_cancelled',
  'item_deleted',
  'same_person_orders_and_receives',
  'same_person_orders_and_approves',
  'same_person_books_and_pays_invoice',
  'days_order_to_payment',
  'days_order_to_goods',
  'days_goods_to_invoice',
  'days_goods_to_payment',
  'days_invoice_to_payment',
] as const
export type What = (typeof WHAT)[number]
export const PROBLEMS = ['rework', 'invoice_before_order', 'one_person_two_jobs', 'paid_before_goods', 'any_problem', 'price_changed', 'quantity_changed', 'same_person_orders_and_receives'] as const
export type Problem = (typeof PROBLEMS)[number]
export const BY = ['spend_area', 'vendor', 'sub_area', 'item_type', 'invoice_check', 'month', 'weekday', 'waiting_time', 'kind_of_problem', 'kind_of_change', 'duties_rule'] as const
export type By = (typeof BY)[number]
/** Steps that count something, so they always say what. */
export const COUNTS = ['count', 'rank', 'compare', 'trend', 'time', 'why', 'concentration', 'sql'] as const
export const OTHERS = ['what_if', 'best_measures', 'overlap', 'profile', 'example', 'surprise', 'usual_paths', 'steps_per_item', 'automation', 'explain_term', 'about', 'cannot'] as const
export const AS = ['share', 'count', 'median', 'mean', 'sd', 'p75', 'p90', 'p95', 'p99'] as const
/** Keys of the texts in src/answer/facts.ts; a test compares them. */
export const TERMS = ['rework', 'duties', 'early', 'prepaid', 'problem', 'clean', 'block', 'match', 'item', 'p2p', 'mining', 'time', 'median', 'consignment', 'subcontracting', 'framework', 'vendor', 'invoice', 'goods', 'spend', 'percentile', 'event', 'open', 'several', 'score', 'maverick', 'abc'] as const
export const TOPICS = ['author', 'hire', 'contact', 'education', 'languages', 'experience', 'skills', 'salary', 'system', 'sapskill', 'source', 'age', 'anonymous', 'download', 'company', 'money', 'numbers', 'limits', 'model', 'asked', 'gdpr', 'price', 'privacy', 'tracked', 'file', 'built', 'code', 'runs', 'excluded', 'people', 'method', 'tested', 'noise', 'proof', 'owner', 'german', 'rebuild', 'columns', 'badfile', 'app'] as const
export const CANNOT = ['money', 'people', 'legal', 'effort', 'forecast', 'late', 'price', 'terms', 'contract', 'reason', 'place', 'quality', 'customers', 'period', 'benchmark', 'outside'] as const
export const REPLY = ['numbers', 'explain', 'text'] as const
export type Reply = (typeof REPLY)[number]

/** What an item must be like: "Packaging", "vendorID_0197", "2018-04..2018-06", "not rework". */
export type WireFilter = string[]
export interface WireStep {
  do: (typeof COUNTS)[number] | (typeof OTHERS)[number]
  what?: What
  as?: (typeof AS)[number]
  by?: By
  least?: boolean
  top?: number
  at_least?: number
  /** A limit: percent, days or items, whatever the step measures. */
  over?: number
  under?: number
  where?: WireFilter
  against?: WireFilter
  /** cut = percent of the problem that goes away. */
  measures?: { stop: Problem; where?: WireFilter; cut?: number | 'average' }[]
  solve?: boolean
  several?: boolean
  term?: string
  topic?: string
}
export interface WirePlan {
  reading: string
  /** The app's own answer is the one asked for; then there are no steps. */
  fits?: boolean
  steps: WireStep[]
  reply: Reply
}

// ---- The plan

const TYPES = ['Standard', 'Consignment', 'Service', 'Third-party', 'Subcontracting', 'Limit']
export const AREAS = [
  'Packaging', 'Sales', 'Trading & End Products', 'Additives', 'CAPEX & SOCS', 'Logistics', 'Latex & Monomers', 'Others', 'Solvents',
  'Pigments & Colorants', 'Specialty Resins', 'Titanium Dioxides', 'Marketing', 'Enterprise Services', 'Real Estate', 'Commodity Resins',
  'Workforce Services', 'Energy', 'Chemicals & Intermediates',
]

const filter = { type: 'array', items: { type: 'string', maxLength: 60 }, maxItems: 5 }
const shape = (properties: object, required: string[]) => ({ type: 'object', properties, required, additionalProperties: false })
const reading = { type: 'string', maxLength: 140 }
const reply = { enum: REPLY }
const counting = shape(
  {
    do: { enum: COUNTS },
    what: { enum: WHAT },
    as: { enum: AS },
    by: { enum: BY },
    least: { type: 'boolean' },
    top: { type: 'integer' },
    at_least: { type: 'integer' },
    over: { type: 'number' },
    under: { type: 'number' },
    where: filter,
    against: filter,
  },
  ['do', 'what'],
)
const other = shape(
  {
    do: { enum: OTHERS },
    where: filter,
    measures: { type: 'array', maxItems: 4, items: shape({ stop: { enum: PROBLEMS }, where: filter, cut: { anyOf: [{ type: 'integer' }, { enum: ['average'] }] } }, ['stop']) },
    solve: { type: 'boolean' },
    several: { type: 'boolean' },
    term: { enum: TERMS },
    topic: { enum: [...TOPICS, ...CANNOT] },
  },
  ['do'],
)
const steps = (least: number) => ({ type: 'array', minItems: least, maxItems: 4, items: { anyOf: [counting, other] } })

/**
 * The shape the model's reply is forced into. When it has an answer of the app to check, it first
 * says what is asked, then whether the answer fits, and only if not, what to do instead.
 */
export const schemaFor = (checks: boolean) =>
  checks ? shape({ reading, fits: { type: 'boolean' }, steps: steps(0), reply }, ['reading', 'fits', 'steps', 'reply']) : shape({ reading, steps: steps(1), reply }, ['reading', 'steps', 'reply'])

const RULES = `You turn a visitor's question into a plan for a program. The program counts and answers; you never answer and never state numbers.

The data: 251,646 purchase order items of an anonymous paint manufacturer, ordered in 2018, each followed from order to goods receipt, invoice and payment until January 2019. An item can have four problems: rework (changed or cancelled after ordering), invoice_before_order, one_person_two_jobs (segregation of duties broken), paid_before_goods.
Spend areas: ${AREAS.join(', ')}. Vendors are codes like vendorID_0197. Item types: ${TYPES.join(', ')}. Short forms: PO/BE order, GR/WE goods receipt, IR/RE invoice, BANF/PR requisition, SoD duties, Storno cancelled.

Steps, one for each thing asked. These count something and say it in "what" (items = how many were ordered, order_value = share of the order value, spend, purchasing volume, paid = the payment was made, unpaid = still open):
count: how many or what share. as, where. Items with two things at once: what = the one, where = the other
rank: which vendor, area, month ... is highest (or least), or how a rate changes with the waiting time. by, as (count = who has the most, share = who has the highest rate, mean = average per vendor, area ...), least, top, at_least (items a group must have), over or under (a limit in percent, days or items: "above 20%" is over 20), where
compare: two groups. where = first group, against = second group. One step for each thing compared. What a change, a block or a problem leads to: what = days_order_to_payment or another problem, where ["price_changed"], against ["not price_changed"]
trend: over the months
time: how long it takes. what = days_..., as = median, mean, sd (standard deviation, spread), p90, p95 ...
why: what is behind it, where it concentrates, what goes along with it, whose doing it is
concentration: whether a few vendors cause it or many. With what = order_value: ABC analysis, Pareto, how much we depend on a few vendors
sql: the visitor wants to see the query, SQL or formula behind a number
These do not:
what_if: result if problems were gone. measures [{stop, where, cut}]. cut = percent that goes away, or "average" = down to the company's average; leave it out for all. Fixed prices = price_changed, no PO no pay = invoice_before_order
best_measures: what to do first, biggest levers, priorities
overlap: which problems come together on one item. solve = true: which two are worth solving. several = true: how many items have more than one problem, or why the rates add up to more than the total
profile: how one vendor, area or month is doing. where
example: one single item that shows it. where = what it must be like, ["rework"] or ["rework", "one_person_two_jobs"]
surprise: what is most striking, unusual or interesting
usual_paths: the usual order of steps
steps_per_item: how many steps or events an item has. where
automation: which steps run automatically, which are done by hand, what could be automated
explain_term: what a word means or how it is counted: ${TERMS.join(', ')}. p2p = the whole process, early = invoice before the order and which dates count, match = two-way or three-way check, open = months and orders not finished yet, several = more than one invoice or delivery per item, score = vendor risk score
about: this app, its data or the person who made it (also called this person, the candidate, he, she, they). topic: source (which data), excluded (rows left out, outliers, bad dates), people (how many people are in the data), company (who the manufacturer is), age, anonymous, gdpr, download, system (is it from SAP), app (what this is), numbers (who calculates), limits (how reliable, what can be wrong), tested (how the numbers are checked), noise (significance, chance, small groups), proof (cause or only correlation), owner (who in a company should act), rebuild (run or reproduce it yourself), german (languages of this page), method, built (technology), code (source code, repository), runs (browser or server, where it is calculated), model (which AI), asked (what happens to questions), privacy, tracked (does anybody see that the visitor was here), price, file (use it with your own data or SAP extract), columns (what a file needs), badfile (a broken file), author, benefit (what this app or its author would do for the visitor's own company), hire (looking for a job), salary, contact, education, languages, experience, skills (what the author can do), sapskill
cannot: the data does not contain it. topic: money (euros, savings, costs), people (who of the staff, names, single buyers), legal (illegal, forbidden, fraud, corruption), effort (working hours, workload), forecast (after January 2019), late (due dates, delays against a promise), price, terms (payment terms, discount, paid too late), contract, reason (true motives), place, quality, customers, period (before 2018), benchmark (other companies), outside (nothing to do with purchasing here)

where: conditions an item must meet, all of them: names ("Packaging", "vendorID_0197", "Service"), months ("2018-04..2018-06"), what happened to it ("rework", "price_changed", "payment_blocked", "goods_receipt_cancelled", "unpaid", "no_goods_receipt", "with_requisition", "without_requisition", "waited over 60 days"), or the biggest and worst ("biggest 5 vendors", "worst 3 vendors", "A vendors" = the large ones of an ABC analysis). Each also with not: "not Packaging". Only what the visitor says; leave it out for the whole company.
What if a vendor was gone: count any_problem where "not vendorID_...".
reply: "numbers" when the program's figures answer the question; "explain" when the visitor wants an explanation, opinion, judgement or story; "text" when a text is ordered (email, post, summary, speech).
For explain and text, choose the 2 to 4 steps whose figures are needed, for example count any_problem, why, best_measures. Fraud and control: one_person_two_jobs, paid_before_goods.
Never replace something the data does not contain by something else: use cannot, and add a step that comes closest.
reading: at most twelve words in the visitor's language: what is counted.
fits: only when the program shows an answer of its own. First say in "reading" what the visitor wants to know, then compare. true = the answer is about exactly that and covers all of it; steps is then []. "The data cannot tell that" is a full answer when it is true. false = it is about something else, or a part, a condition or the kind of answer is missing (a query, an example, a limit, a list, a comparison, two questions at once); steps is then the plan. The numbers are always right; judge only whether they are the ones asked for.

Examples
"in q4, was packaging worse than sales at changing orders" {"reading":"Rework in Packaging and Sales, ordered October to December 2018","steps":[{"do":"compare","what":"rework","where":["Packaging","2018-10..2018-12"],"against":["Sales","2018-10..2018-12"]}],"reply":"numbers"}
"do slow suppliers cause more trouble" {"reading":"Share of items with a problem by waiting time for the goods","steps":[{"do":"rank","what":"any_problem","as":"share","by":"waiting_time"}],"reply":"numbers"}
"which team messes up most and since when" {"reading":"Spend areas by share of items with a problem, and the trend","steps":[{"do":"rank","what":"any_problem","as":"share","by":"spend_area"},{"do":"trend","what":"any_problem"}],"reply":"numbers"}
"Lohnt es sich, bei 0550 anzusetzen?" {"reading":"Was sich ändert, wenn vendorID_0550 keine Probleme mehr macht","steps":[{"do":"profile","where":["vendorID_0550"]},{"do":"what_if","measures":[{"stop":"any_problem","where":["vendorID_0550"]}]}],"reply":"numbers"}
"how much cash do we burn on corrections" {"reading":"Rework, because amounts of money are not in the data","steps":[{"do":"cannot","topic":"money"},{"do":"count","what":"rework","as":"share"}],"reply":"numbers"}
"explain all this as if I were new here" {"reading":"The process, how much goes wrong and why","steps":[{"do":"explain_term","term":"p2p"},{"do":"count","what":"any_problem","as":"share"},{"do":"why","what":"any_problem"}],"reply":"explain"}
"schreib mir was Nettes fürs Intranet über unseren Einkauf" {"reading":"Ein freundlicher Text über Stärken und Baustellen","steps":[{"do":"count","what":"went_through_without_problem","as":"share"},{"do":"count","what":"any_problem","as":"share"},{"do":"best_measures"}],"reply":"text"}`

/** As much of the app's own answer as the model needs to judge it. */
export const MAX_OWN = 400

export interface Earlier {
  question: string
  reading: string
}
/** `heard`: what a plain word search found in the question, in the words of the plan. `own`: the app's own answer, to be checked. */
export const planMessages = (question: string, lang: Lang, before?: Earlier, heard: What[] = [], own?: string) => [
  { role: 'system' as const, content: RULES },
  {
    role: 'user' as const,
    content: `${before ? `Before that the visitor asked: "${before.question}" (${before.reading})\n` : ''}Question: "${question}"${heard.length ? `\nIts words point to: ${heard.join(', ')}` : ''}${own ? `\nThe program's own answer, to be checked: "${own}"` : ''}
Write "reading" in ${lang === 'de' ? 'German' : 'English'}.`,
  },
]

// ---- A text

export const MAX_FACTS = 6000
const WRITE = `You put into words what a program has counted in 251,646 real purchase order items of one company. Your readers work in purchasing or are new to it; nobody likes reading reports.

- Use only the facts below. Copy each number exactly and say it about the same thing as the fact does. Never calculate. Add no numbers, amounts of money, names, dates or causes of your own.
- What the facts call a guess stays one: "probably", "it looks as if".
- If the question asks for a number, reason or name that is not in the facts, say so in your first sentence, then say what comes closest.
- If it asks for questions, ideas or arguments to use, write them: each one built on a fact.
- Say "purchasing" or "the company", not "we" or "our", unless the visitor orders a text in their own name.
- Everyday words, short sentences. No headings, no bold type, no lists, no exclamation marks. Never write "the facts" or "the data show".`
const EXPLAIN = `Answer like an experienced colleague who has one minute.
First sentence: the direct answer. If a judgement is asked for, weigh what you see and give one.
Then what is behind it, as one connected thought. Then what it means in practice, or where to start.
One paragraph, 50 to 80 words, at most three numbers. Leave out everything that does not help the answer.`
/** Shows the tone. It is about something else, so that nothing of it can slip into an answer. */
const TONE = {
  en: 'The tone, in an example about a library: "Mostly yes, with one weak spot. Nearly all books come back on time. The trouble sits in one corner: loans to schools are often late, probably because whole classes share them. I would start there, with a reminder a week before the date, and leave the rest alone."',
  de: 'Der Ton, an einem Beispiel über eine Bücherei: „Im Großen und Ganzen ja, mit einer Schwachstelle. Fast alle Bücher kommen pünktlich zurück. Ärger macht nur eine Ecke: Was an Schulen geht, kommt oft zu spät, vermutlich weil ganze Klassen sich die Bücher teilen. Dort würde ich anfangen, mit einer Erinnerung eine Woche vorher, und den Rest in Ruhe lassen.“',
}
const ORDERED = `Write exactly the text that is ordered, in its form, tone and length, for its readers, and nothing before or after it. Pick the two or three facts that matter to these readers and say them simply. Separate paragraphs with an empty line. If no length is given: at most 120 words.`

const MAIL = /mail|\bmsg\b|message|nachricht|letter|\bbrief\b|schreib\w* an\b|\bwrite to\b/i
const CHAT = /whats ?app|slack|\bteams\b|\bsms\b|\bchat\b/i
const form = (question: string, lang: Lang) =>
  CHAT.test(question)
    ? 'This is a chat message to a colleague: two or three casual sentences, no subject line, no signature.'
    : MAIL.test(question)
    ? lang === 'de' ? 'Start with "Betreff: ...", end with a greeting and [Name].' : 'Start with "Subject: ...", end with a greeting and [Name].'
    : 'This is not an email: no subject line, no salutation, no signature. Start right away.'

/** For somebody who has the answer on the page already and wants it in simple words. */
const SIMPLE = `The visitor sees these facts as the answer to the question below and finds them hard to read. Say the same in very simple words, to somebody who has never worked in purchasing.
First sentence: what is going on, in everyday language. Then why it probably happens, and why it matters. No technical terms; compare it with something from daily life if that helps.
One paragraph, 40 to 70 words, at most two numbers. Do not talk about what is missing.`
const SIMPLE_TONE = {
  en: 'The tone, in an example about a library: "Books that go to schools come back late much more often. It is like an umbrella lent to a whole class: everybody thinks somebody else has it. That matters, because other readers are waiting for these books."',
  de: 'Der Ton, an einem Beispiel über eine Bücherei: „Bücher, die an Schulen gehen, kommen viel öfter zu spät zurück. Das ist wie mit einem Regenschirm, den man einer ganzen Klasse leiht: Jeder denkt, ein anderer hat ihn. Ärgerlich ist das, weil andere auf diese Bücher warten.“',
}

/** What the model is asked to write. */
export const STYLES = [...REPLY, 'simple'] as const
export type Style = (typeof STYLES)[number]

const styleOf = (style: Style, question: string, lang: Lang) => (style === 'text' ? `${ORDERED} ${form(question, lang)}` : style === 'simple' ? `${SIMPLE}\n${SIMPLE_TONE[lang]}` : `${EXPLAIN}\n${TONE[lang]}`)

export const writeMessages = (question: string, lang: Lang, facts: string[], style: Style) => [
  {
    role: 'system' as const,
    content: `${WRITE}\n\n${styleOf(style, question, lang)}\n\nLanguage: ${lang === 'de' ? 'German, the way a native speaker in purchasing writes; "Sie" unless the visitor wants "du"' : 'English'}.`,
  },
  { role: 'user' as const, content: `Facts\n${facts.map((x) => `- ${x}`).join('\n')}\n\n${style === 'text' ? 'Order' : 'Question'}: "${question}"` },
]
