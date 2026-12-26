# Power BI model

The same items as a star schema for Power BI, with the relationships and measures that give the
same numbers as the app. This folder holds the recipe, not a finished report: a `.pbix` can only be
made in Power BI Desktop, which runs on Windows. Everything it needs is produced on any machine:

```bash
make all       # or: make model, if the warehouse already exists
make powerbi   # writes data/powerbi/*.parquet and *.csv
```

Copy `data/powerbi/` to the Windows PC (it is about 370 MB with the CSVs; the Parquet files
alone are much smaller and Power BI reads them with *Get data → Parquet*).

## 1. Load the tables
| Table | Grain | Role |
|---|---|---|
| `fct_items` | purchase order item | main fact |
| `fct_events` | event | drill-down, process steps |
| `dim_vendor` | vendor | dimension |
| `dim_company` | company code | dimension |
| `activity_catalog` | activity | dimension (stage, rework flag) |
| `sod_rules` | rule | dimension |
| `sod_conflicts` | rule × item × person | fact for the compliance page |
| `kpi_vendor_pareto` | vendor | ABC class and cumulative share, for the vendor page |
| `vendor_risk` | vendor | watchlist score and its three signals |

In Power Query, filter `fct_items[in_scope] = true` (the KPIs in this repo do the same), and
add a Date table from `po_month`.

## 2. Relationships (star schema, single direction)
- `dim_vendor[vendor_id]` 1 → * `fct_items[vendor_id]`
- `dim_company[company_id]` 1 → * `fct_items[company_id]`
- `fct_items[case_id]` 1 → * `fct_events[case_id]`
- `activity_catalog[activity]` 1 → * `fct_events[activity]`
- `sod_rules[rule_id]` 1 → * `sod_conflicts[rule_id]`
- `fct_items[case_id]` 1 → * `sod_conflicts[case_id]`
- `dim_vendor[vendor_id]` 1 → 1 `kpi_vendor_pareto[vendor_id]` and 1 → 0..1 `vendor_risk[vendor_id]`
- `Date[Date]` 1 → * `fct_items[po_month]`

Good practice for this model (adapted from the earlier p2p-spend-analytics guide):
- Mark the Date table as a date table, and keep every relationship single-direction, dimension to fact.
- Do not create a second path between two tables (for example vendor → items and vendor →
  events); slicers would then filter twice or not at all.
- `fct_events` has many rows per item. Sum item values only from `fct_items`, never after
  expanding to events (see `docs/METRICS.md`, "Grain first").
- Pick one format per table (Parquet or CSV). Keep IDs as text and flags as true/false.

## 3. Measures (same definitions as `dbt/macros/kpi_columns.sql`)
```DAX
Items = COUNTROWS ( fct_items )

Paid Items = CALCULATE ( [Items], fct_items[is_completed] = TRUE () )

Straight-Through Rate =
DIVIDE ( CALCULATE ( [Items], fct_items[is_clean] = TRUE () ), [Paid Items] )

Invoice Before PO Rate =
DIVIDE (
    CALCULATE ( [Items], fct_items[invoice_before_po] = TRUE () ),
    CALCULATE ( [Items], fct_items[expects_invoice] = TRUE () )
)

Invoice Before PO Value Share =
DIVIDE (
    CALCULATE ( SUM ( fct_items[item_value_units] ), fct_items[invoice_before_po] = TRUE () ),
    SUM ( fct_items[item_value_units] )
)

Paid Before GR Rate =
DIVIDE (
    CALCULATE ( [Items], fct_items[paid_before_goods_receipt] = TRUE () ),
    CALCULATE ( [Items], fct_items[needs_goods_receipt] = TRUE (),
                NOT ISBLANK ( fct_items[first_cleared_at] ) )
)

Rework Rate = DIVIDE ( CALCULATE ( [Items], fct_items[has_rework] = TRUE () ), [Items] )

SoD Conflict Items = CALCULATE ( [Items], fct_items[has_sod_conflict] = TRUE () )

Median Days PO to Payment = MEDIAN ( fct_items[days_po_to_first_payment] )
```

**Check before you trust it:** compare a filtered value too, for example spend area *Logistics*
in `reports/app_data/kpi_by_spend_area.parquet`. Then: with no filters, the card values must equal
`reports/metrics.json` (for example Straight-Through Rate 82.2%, SoD Conflict Items 9,473).

The app shows a measure like these next to every number (*Definition, SQL and DAX*). A test checks
that all their columns are in the exported tables; the DAX itself has not been run by a test.

## 4. Pages
1. **Overview for the head of procurement:** KPI cards, monthly trend of straight-through
   rate, items by flow, top three findings as text boxes.
2. **Compliance:** invoice before PO by spend area and vendor (top 10), paid before goods
   receipt, SoD matrix of rules × people with drill-through to items.
3. **Vendors and rework:** rework by activity, vendors by after-the-fact share, cycle time
   distribution.
