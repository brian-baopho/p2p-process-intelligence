# Metric definitions

Scope for every KPI: items with `in_scope = true` (no event dated before 2017-01-01 or on or
after 2019-02-01). What is wrong with an item is decided once, in
[`fct_items.sql`](../dbt/models/marts/fct_items.sql), and the rates are defined once, in
[`kpi_columns.sql`](../dbt/macros/kpi_columns.sql). The web app counts the same columns in the
browser, and tests compare its results with both. This page says the same in words.

**Grain first.** One row of `fct_items` is one purchase order item. An item can have many goods
receipts, invoices and payments (a rent contract has twelve). Never join `fct_events` to
`fct_items` and then sum `item_value_units`: every event would repeat the item's value.

| KPI | Numerator | Denominator | Notes |
|---|---|---|---|
| Straight-through rate | paid items with no issue | paid items (`is_completed`) | Issue = rework, invoice before order, paid before goods receipt, or SoD conflict |
| Invoice before order rate | items whose first *Vendor creates invoice* is earlier than *Create Purchase Order Item* | items that expect an invoice (not consignment) | Value share uses the item value at order creation |
| Paid before goods receipt rate | 3-way items whose first *Clear Invoice* is earlier than the first *Record Goods Receipt*, or with no receipt | paid 3-way items | 2-way items need no receipt, so they are left out |
| Rework rate | items with at least one activity flagged `is_rework` in the catalogue | all items | ADR 0003 explains the catalogue |
| SoD conflict items | items where one `user_` resource did both activities of a rule | — | Four rules in `dbt/seeds/sod_rules.csv`; batch jobs and `NONE` never count |
| Order to payment (days) | first *Clear Invoice* minus *Create Purchase Order Item* | paid items | Median and 90th percentile; open items have no value |
| Invoice to payment (days) | first *Clear Invoice* minus first *Record Invoice Receipt* | items with both, clearing not earlier | Much of this can be agreed payment terms, which the log does not contain |
| ABC class | vendors sorted by order value; class by cumulative share *before* the vendor | — | Below 80% A, below 95% B, else C; the vendor that crosses 80% stays A |
| Vendor risk score | 50 × after-the-fact rate + 30 × rework rate + 20 × payment-block rate, each rescaled 0–1 between the lowest and highest scored vendor | vendors with ≥ 30 invoiced items | A review priority, not a probability; weights are dbt vars |

## What the web app adds

The web app counts all of the above itself, item by item, and adds these. Tapping a number shows
its definition, its SQL and the rows behind it.

| Measure | Definition | Notes |
|---|---|---|
| Item out of line | at least one of the four problems: corrected after ordering (rework), invoiced before the order, one person doing two jobs (SoD conflict), paid before the goods | 51,696 of 251,646 items, 20.5%. An item can have several problems and counts once |
| Item in line | none of the four problems, paid or not | The straight-through rate above looks at paid items only, so the two differ |
| Corrected before the delivery | first corrected step comes before the first *Record Goods Receipt* in the item's order of steps | 23,926 of the 32,277 corrected items that were delivered |
| Waiting time | first *Record Goods Receipt* minus *Create Purchase Order Item*, in bands of 0–7, 7–14, 14–21, 21–28, 28–42, 42–56, 56–70, 70–91 and more days | Only items with a goods receipt |
| Everywhere else | rate of all items outside the chosen group | A group is not compared with itself |
| Change, in full or in part | the chosen problem goes away for all, half or a quarter of the cases it reaches | Which cases go is fixed: they are taken evenly from cases with and without a second problem, so the same change always gives the same number |
| Change, down to the average | as many cases as needed go away until the group has the rate of the whole company | Never below it |
| Back in line | items that had a problem and have none after *all* changes | Two changes that cure one half each of the same item only count together: 5,191 + 3,428 + 1,190 one by one, 10,053 together |

## Measures behind the dashboard and its tools

These are computed by the dashboard and the MCP tools from the exported aggregates
([`app/kpi_core.py`](../app/kpi_core.py)), not in dbt, because they depend on the user's filters.

| Measure | Definition | Notes |
|---|---|---|
| Paid share of an order month | items paid by the end of the log ÷ items that expect an invoice | Per order month, on the filtered flows and spend areas |
| Open month | paid share < 0.9 × the median month's paid share | Its times and rates look too good; ADR 0007 |
| Settled months only | first month up to the last settled month before the first open one | Sidebar switch; applies to every filtered number |
| Expected cases (drivers) | segment base × overall rate of the issue | Base = the issue's denominator, e.g. invoiced items |
| Excess cases (drivers) | observed cases − expected cases | Sums to zero over all segments; positive = where extra cases come from |
| Framework what-if | items avoided = invoice-before-order items × share held by the top N vendors × adoption | N ∈ {1, 3, 5, 10, 25}; an assumption to discuss, not a forecast |
| Finding, extra cases | cases − base × overall rate (for a month: × the group's usual rate), for groups that pass the limits in ADR 0009 | Findings are sorted by this number |
| Times as high (finding) | rate of the group ÷ rate of all other groups | Unlike the drivers, the group itself is not in the comparison |
| Plan: rework | excess cases of the chosen groups × share that goes away | Never below the overall rate; measures are not added up, because one item can be in several |
| Plan: duties | conflicts of the busiest person for each chosen rule | Capped at all conflict items, because rules overlap |
| Score points | weight × rescaled signal (0–1) per signal | The three points add up to the vendor's risk score |

**Worked example (drivers).** Two spend areas: A with 10 of 100 items reworked, B with 10 of
300. Overall rate 20 / 400 = 5%. Expected: A 100 × 5% = 5, B 300 × 5% = 15. Excess: A +5,
B −5, sum 0. B has as many reworked items as A but is not a driver: it is simply bigger.
`tests/test_insights.py` asserts these values.

## Worked example (the test fixture)

The 11-item fixture in `tests/fixtures/make_fixture.py` has eight paid items with 5, 9, 10, 14,
15, 20, 30 and 40 days from order to payment. The median is (14 + 15) / 2 = **14.5 days** and the
90th percentile, interpolated, is 30 + 0.3 × (40 − 30) = **33 days**. Four of the eight are clean,
so the straight-through rate is **50%**. `tests/test_kpis.py` asserts exactly these values.

## Worked example (one real item)

Item `4507001369_00010`: vendor invoice dated 2017-12-04, order created 2018-01-08, goods receipt
and invoice booked 2018-01-11, cleared 2018-01-25. Invoice before order by 34.4 days, so not
straight-through; order to payment 17.3 days.

```sql
select event_seq, activity, resource, event_ts
from fct_events
where case_id = '4507001369_00010'
order by event_seq;
```
