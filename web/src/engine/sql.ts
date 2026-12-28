// The SQL and the DAX behind a number. tests/test_sql_trace.py runs the SQL of many numbers
// against the packed items and checks that it returns exactly what the app shows.

import { conditions, isPercentile, isSpan, partOf, type Measure, type Query } from './query.ts'
import type { SpanId } from './measure.ts'
import { GOODS_IN, WEEKDAYS, type Condition, type Filter } from './select.ts'
import type { Fix } from './whatif.ts'
import { CHECKS, type Check, type DimensionId } from '../data/items.ts'

const COLUMN: Record<Exclude<DimensionId, 'class'>, string> = {
  vendor: 'vendor_id',
  area: 'spend_area',
  type: 'item_type',
  flow: 'flow',
  subarea: 'sub_spend_area',
  document: 'document_type',
  company: 'company_id',
}
const FLAG: Record<Check, string> = {
  changed: 'has_rework',
  early: 'invoice_before_po',
  duties: 'has_sod_conflict',
  prepaid: 'paid_before_goods_receipt',
}
const TIME: Record<string, string> = {
  po: 'po_created_at',
  goods: 'first_goods_receipt_at',
  bill: 'first_vendor_invoice_at',
  booked: 'first_invoice_booked_at',
  paid: 'first_cleared_at',
}
const SPAN_TIMES: Record<SpanId, [string, string]> = {
  order_paid: ['po', 'paid'],
  order_goods: ['po', 'goods'],
  goods_booked: ['goods', 'booked'],
  order_booked: ['po', 'booked'],
  booked_paid: ['booked', 'paid'],
  goods_paid: ['goods', 'paid'],
  bill_paid: ['bill', 'paid'],
  bill_order: ['bill', 'po'],
}

const isFlag = (m: string): m is Check => m in FLAG

/** At least one of the four checks, on two lines, so that it can be read without scrolling. */
const ANY = (indent: string) => {
  const f = Object.values(FLAG)
  return `${indent}${f.slice(0, 2).join(' or ')} or\n${indent}${f.slice(2).join(' or ')}`
}
const q = (s: string) => `'${s.replaceAll("'", "''")}'`
const inList = (column: string, names: string[], not?: boolean) =>
  names.length === 1 ? `${column} ${not ? '<>' : '='} ${q(names[0])}` : `${column} ${not ? 'not in' : 'in'} (${names.map(q).join(', ')})`
const withStep = (names: string[], times = 1) =>
  times > 1
    ? `case_id in (\n    select case_id from fct_events where ${inList('activity', names)}\n    group by case_id having count(*) >= ${times})`
    : `case_id in (select case_id from fct_events where ${inList('activity', names)})`
/** Monday is 1, Sunday 7. */
const dayNumbers = (c: Extract<Condition, { weekday: unknown }>) => c.weekday.map((d) => WEEKDAYS.indexOf(d) + 1).join(', ')
const nextMonth = (ym: string) => {
  const m = +ym.slice(0, 4) * 12 + +ym.slice(5, 7)
  return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`
}

function condition(c: Condition): string {
  if ('by' in c) return c.by === 'class' ? `vendor_id ${c.not ? 'not ' : ''}in (\n    select vendor_id from kpi_vendor_pareto where ${inList('abc_class', c.is)})` : inList(COLUMN[c.by], c.is, c.not)
  if ('check' in c) {
    if (c.check !== 'any') return `${c.not ? 'not ' : ''}${FLAG[c.check]}`
    const any = `(\n${ANY('    ')})`
    return c.not ? `not ${any}` : any
  }
  if ('rule' in c) return `case_id in (select case_id from int_sod_conflicts where rule_id = 'SOD-${c.rule}')`
  if ('paid' in c) return `first_cleared_at is ${c.paid ? 'not ' : ''}null`
  if ('step' in c) return `${c.not ? 'not ' : ''}${withStep([c.step], c.times)}`
  if ('weekday' in c) return `isodow(po_created_at) ${c.not ? 'not ' : ''}in (${dayNumbers(c)})`
  if ('corrected' in c)
    return `case_id in (\n    select case_id from fct_events group by case_id\n    having min(event_seq) filter (where is_rework)\n         ${c.corrected === 'before' ? '<' : '>'} min(event_seq) filter (where activity = ${q(GOODS_IN)}))`
  if ('path' in c) return `variant_id in (select variant_id from kpi_variants where variant_rank in (${c.path.join(', ')}))`
  if ('ordered' in c) return `po_created_at >= date '${c.ordered[0]}-01' and po_created_at < date '${nextMonth(c.ordered[1])}-01'`
  const [a, b] = SPAN_TIMES[c.took].map((t) => TIME[t])
  const days = `date_diff('minute', ${a}, ${b}) / 1440.0`
  const [low, high] = c.days
  return `${c.took === 'order_paid' ? 'is_completed and ' : ''}${days} >= ${low}${Number.isFinite(high) ? ` and ${days} < ${high}` : ''}`
}

/** Which rows count, and which rows could count. */
function flag(m: Measure): { hit: string; base?: string } {
  if (isFlag(m)) {
    const base = m === 'early' ? 'expects_invoice' : m === 'prepaid' ? 'needs_goods_receipt and first_cleared_at is not null' : undefined
    return { hit: FLAG[m], base }
  }
  if (m === 'problem') return { hit: `(\n${ANY('         ')})` }
  if (m === 'clean') return { hit: 'is_clean', base: 'is_completed' }
  if (m === 'paid') return { hit: 'is_completed', base: 'expects_invoice' }
  if (m === 'unpaid') return { hit: 'expects_invoice and not is_completed', base: 'expects_invoice' }
  if (m === 'blocked') return { hit: withStep(['Remove Payment Block']), base: 'expects_invoice' }
  if (m.startsWith('rule:')) return { hit: condition({ rule: Number(m.slice(5)) }) }
  if (m.startsWith('all:')) return { hit: m.slice(4).split('+').map((c) => FLAG[c as Check]).join(' and ') }
  return { hit: withStep(m.slice(5).split('|')) }
}

export function toSql(q: Query): string {
  const { measure, stat, where = [], within = [] } = q
  const filters = ['in_scope', ...conditions(q).map(condition)]
  const tail = `from fct_items\nwhere ${filters.join('\n  and ')}`
  if (measure === 'items' && stat === 'value') {
    const some = where.map(condition).join('\n         and ')
    return `select sum(item_value_units)${some ? ` filter (where ${some})` : ''}\n     / sum(item_value_units)\nfrom fct_items\nwhere ${['in_scope', ...within.map(condition)].join('\n  and ')}`
  }
  if (measure === 'items') return `select count(*)\n${tail}`
  if (isSpan(measure)) {
    const [a, b] = SPAN_TIMES[measure].map((t) => TIME[t])
    const days = `date_diff('minute', ${a}, ${b}) / 1440.0`
    const what =
      isPercentile(stat) ? `quantile_cont(${days}, ${partOf(stat)})` : stat === 'mean' ? `avg(${days})` : stat === 'sd' ? `stddev_samp(${days})` : stat === 'median' ? `median(${days})` : `count(*)`
    const need = measure === 'order_paid' ? 'is_completed' : `${b} >= ${a}`
    return `select ${what}\n${tail}\n  and ${need}`
  }
  const { hit, base } = flag(measure)
  if (stat === 'value') return `select sum(item_value_units) filter (where ${hit})\n     / sum(item_value_units)\n${tail}`
  if (stat === 'base') return `select count(*)\n${tail}${base ? `\n  and ${base}` : ''}`
  if (stat === 'count') return `select count(*)\n${tail}${base ? `\n  and ${base}` : ''}\n  and ${hit}`
  return `select count(*) filter (where ${hit})\n     / count(*)\n${tail}${base ? `\n  and ${base}` : ''}`
}

/**
 * "What if" as one statement: the items with a problem today, those that would still have one, and
 * the difference. It asks whatif.ts for nothing; the tests compare the two.
 */
export function recountSql(fixes: Fix[], within: Filter = []): string {
  const parts: string[] = []
  const gone: Record<Check, string[]> = { changed: [], early: [], duties: [], prepaid: [] }
  fixes.forEach((x, k) => {
    const cases = x.where.map((c) => condition(c).replaceAll('\n', '\n    '))
    if (x.steps?.length) cases.push(`case_id in (\n      select case_id from fct_events where is_rework\n      group by case_id having bool_and(${inList('activity', x.steps)}))`)
    const { part } = x
    if (part === undefined || part === 1) {
      gone[x.check].push(cases.length > 1 ? `(${cases.join(' and ')})` : (cases[0] ?? 'true'))
      return
    }
    // Only a part of the cases goes away.
    const { hit, base } = flag(x.check)
    const place = x.where.map((c) => condition(c).replaceAll('\n', '\n    '))
    const rows = (more: string[]) => (more.length ? ` where ${more.join('\n      and ')}` : '')
    const name = `solved_${k + 1}`
    const like = typeof part === 'object' ? part.like.map((c) => condition(c).replaceAll('\n', '\n    ')) : []
    const goal =
      typeof part !== 'number'
        ? `(select round(count(*) filter (where ${hit}) - count(*)${base ? ` filter (where ${base})` : ''}\n               * (select avg(${hit}::int) from items${rows([...(base ? [base] : []), ...like])}))\n       from items${rows(place)}) as goal`
        : `round(count(*) over () * ${part}) as goal`
    const much = part === 'usual' ? 'Down to the average rate.' : typeof part === 'object' ? 'Down to the rate of the others named here.' : `${Math.round(100 * part)}% of the cases.`
    const order = CHECKS.filter((c) => c !== x.check).map((c) => FLAG[c]).join(', ')
    parts.push(`${name} as (
  -- ${much} Which ${typeof part === 'number' ? 'ones' : 'items'}? Spread evenly over those with
  -- and without a second problem.
  select case_id from (
    select case_id,
      row_number() over (order by ${order}, case_id) as nr,
      count(*) over () as cases,
      ${goal}
    from items${rows([hit, ...cases])}
  )
  where floor(nr * goal / cases) > floor((nr - 1) * goal / cases)
)`)
    gone[x.check].push(`case_id in (select case_id from ${name})`)
  })
  const left = CHECKS.flatMap((c) => (gone[c].includes('true') ? [] : [gone[c].length ? `${FLAG[c]} and not (${gone[c].join(' or ')})` : FLAG[c]]))
  return `with items as (
  select * from fct_items where ${['in_scope', ...within.map((c) => condition(c).replaceAll('\n', '\n    '))].join('\n    and ')}
)${parts.map((p) => `, ${p}`).join('')}
select
  count(*) filter (where today) as today,
  count(*) filter (where still) as still,
  count(*) filter (where today and not still) as back_in_line
from (
  select
    ${CHECKS.map((c) => FLAG[c]).join('\n      or ')} as today,
    ${left.length ? left.join('\n      or ') : 'false'} as still
  from items
)`
}

// ---- The same in DAX, for the Power BI model that `p2p export --powerbi` fills

const D = (column: string) => `fct_items[${column}]`
const d = (s: string) => `"${s.replaceAll('"', '""')}"`
const daxStep = (names: string[], times = 1) =>
  times > 1
    ? `FILTER(\n        VALUES(${D('case_id')}),\n        CALCULATE(COUNTROWS(fct_events), fct_events[activity] IN {${names.map(d).join(', ')}}) >= ${times}\n    )`
    : `CALCULATETABLE(\n        VALUES(${D('case_id')}),\n        TREATAS(CALCULATETABLE(VALUES(fct_events[case_id]), fct_events[activity] IN {${names.map(d).join(', ')}}), ${D('case_id')})\n    )`

function daxCondition(c: Condition): string {
  if ('by' in c) {
    const list =
      c.by === 'class'
        ? `CALCULATETABLE(VALUES(kpi_vendor_pareto[vendor_id]), kpi_vendor_pareto[abc_class] IN {${c.is.map(d).join(', ')}})`
        : `${D(COLUMN[c.by])} IN {${c.is.map(d).join(', ')}}`
    // A filter of CALCULATE may not look into another table, so that is said as a table of its own.
    if (c.by === 'class') return c.not ? `EXCEPT(VALUES(${D('vendor_id')}), ${list})` : `TREATAS(${list}, ${D('vendor_id')})`
    return c.not ? `NOT ${list}` : list
  }
  if ('check' in c) {
    if (c.check !== 'any') return `${D(FLAG[c.check])} = ${c.not ? 'FALSE' : 'TRUE'}()`
    const any = Object.values(FLAG).map(D).join(' || ')
    return c.not ? `NOT (${any})` : any
  }
  if ('rule' in c) return `TREATAS(CALCULATETABLE(VALUES(sod_conflicts[case_id]), sod_conflicts[rule_id] = "SOD-${c.rule}"), ${D('case_id')})`
  if ('paid' in c) return `${c.paid ? 'NOT ' : ''}ISBLANK(${D('first_cleared_at')})`
  if ('step' in c) return c.not ? `EXCEPT(VALUES(${D('case_id')}), ${daxStep([c.step], c.times)})` : daxStep([c.step], c.times)
  if ('weekday' in c) return `${c.not ? 'NOT ' : ''}WEEKDAY(${D('po_created_at')}, 2) IN {${dayNumbers(c)}}`
  if ('corrected' in c) {
    const first = (which: string) => `CALCULATE(MIN(fct_events[event_seq]), ${which})`
    const goods = first(`fct_events[activity] = ${d(GOODS_IN)}`)
    // A missing step is BLANK, and BLANK counts as 0 in a comparison.
    return `FILTER(\n        VALUES(${D('case_id')}),\n        VAR fixed = ${first('fct_events[is_rework] = TRUE()')}\n        VAR came = ${goods}\n        RETURN NOT ISBLANK(fixed) && NOT ISBLANK(came) && fixed ${c.corrected === 'before' ? '<' : '>'} came\n    )`
  }
  if ('path' in c) return `TREATAS(CALCULATETABLE(VALUES(kpi_variants[variant_id]), kpi_variants[variant_rank] IN {${c.path.join(', ')}}), ${D('variant_id')})`
  if ('ordered' in c) {
    const date = (ym: string) => `DATE(${+ym.slice(0, 4)}, ${+ym.slice(5, 7)}, 1)`
    return `${D('po_created_at')} >= ${date(c.ordered[0])} && ${D('po_created_at')} < ${date(nextMonth(c.ordered[1]))}`
  }
  const [a, b] = SPAN_TIMES[c.took].map((t) => D(TIME[t]))
  const days = `DATEDIFF(${a}, ${b}, MINUTE) / 1440`
  const [low, high] = c.days
  // DATEDIFF of a missing date is BLANK, and BLANK counts as 0 days.
  return `${c.took === 'order_paid' ? `${D('is_completed')} = TRUE() && ` : ''}NOT ISBLANK(${a}) && NOT ISBLANK(${b}) && ${days} >= ${low}${Number.isFinite(high) ? ` && ${days} < ${high}` : ''}`
}

function daxFlag(m: Measure): { hit: string; base?: string } {
  const f = flag(m)
  const yes = (column: string) => `${D(column)} = TRUE()`
  const base =
    f.base === undefined
      ? undefined
      : m === 'prepaid'
        ? `${yes('needs_goods_receipt')} && NOT ISBLANK(${D('first_cleared_at')})`
        : yes(f.base)
  if (m === 'problem') return { hit: Object.values(FLAG).map(D).join(' || '), base }
  if (m === 'unpaid') return { hit: `${D('is_completed')} = FALSE()`, base }
  if (m === 'blocked') return { hit: daxStep(['Remove Payment Block']), base }
  if (m.startsWith('rule:')) return { hit: daxCondition({ rule: Number(m.slice(5)) }) }
  if (m.startsWith('step:')) return { hit: daxStep(m.slice(5).split('|')) }
  if (m.startsWith('all:')) return { hit: m.slice(4).split('+').map((c) => yes(FLAG[c as Check])).join(' && ') }
  return { hit: yes(f.hit), base }
}

export function toDax(q: Query): string {
  const { measure, stat, within = [] } = q
  const filters = [`${D('in_scope')} = TRUE()`, ...conditions(q).map(daxCondition)]
  const calc = (what: string, more: (string | undefined)[] = []) =>
    `CALCULATE(\n    ${[what, ...filters, ...more.filter((x): x is string => !!x)].join(',\n    ')}\n)`
  if (measure === 'items' && stat === 'value') {
    const all = `CALCULATE(\n      ${['SUM(fct_items[item_value_units])', `${D('in_scope')} = TRUE()`, ...within.map(daxCondition)].join(',\n      ')}\n  )`
    return `DIVIDE(\n  ${calc('SUM(fct_items[item_value_units])').replaceAll('\n', '\n  ')},\n  ${all}\n)`
  }
  if (measure === 'items') return calc('COUNTROWS(fct_items)')
  if (isSpan(measure)) {
    const [a, b] = SPAN_TIMES[measure].map((t) => D(TIME[t]))
    const days = `DATEDIFF(${a}, ${b}, MINUTE) / 1440`
    const x = isPercentile(stat) ? `PERCENTILEX.INC(fct_items, ${days}, ${partOf(stat)})` : stat === 'mean' ? `AVERAGEX(fct_items, ${days})` : stat === 'sd' ? `STDEVX.S(fct_items, ${days})` : `MEDIANX(fct_items, ${days})`
    return calc(x, [measure === 'order_paid' ? `${D('is_completed')} = TRUE()` : `${b} >= ${a}`])
  }
  const { hit, base } = daxFlag(measure)
  if (stat === 'value') return `DIVIDE(\n  ${calc('SUM(fct_items[item_value_units])', [hit]).replaceAll('\n', '\n  ')},\n  ${calc('SUM(fct_items[item_value_units])').replaceAll('\n', '\n  ')}\n)`
  if (stat === 'base') return calc('COUNTROWS(fct_items)', [base])
  if (stat === 'count') return calc('COUNTROWS(fct_items)', [base, hit])
  return `DIVIDE(\n  ${calc('COUNTROWS(fct_items)', [base, hit]).replaceAll('\n', '\n  ')},\n  ${calc('COUNTROWS(fct_items)', [base]).replaceAll('\n', '\n  ')}\n)`
}
