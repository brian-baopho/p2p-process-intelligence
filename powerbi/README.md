# The Power BI report

The numbers of the app as a Power BI project: a star schema, 31 measures and five pages.
Everything is text, so every change shows up in Git.

| File | What it is |
|---|---|
| `P2P Process Intelligence.pbip` | Open this one in Power BI Desktop |
| `P2P Process Intelligence.SemanticModel` | Tables, relationships and measures (TMDL) |
| `P2P Process Intelligence.Report` | Pages and visuals (PBIR) |
| `data/*.parquet` | The tables, written from the warehouse by `make powerbi` |

## Open it

1. Power BI Desktop runs on Windows (on a Mac: in a virtual machine).
2. Open `P2P Process Intelligence.pbip`. It holds no data yet, so press **Refresh**.
3. When asked how to connect to `raw.githubusercontent.com`, choose **Anonymous**.
4. The page **Check** compares the numbers with the official ones in
   [`reports/metrics.json`](../reports/metrics.json). Every row must say *equal*.

The parameter `DataFolder` says where the tables are. Point it to `powerbi\data\` of a copy of this
repository to work without the internet (then the source is `File.Contents` in place of
`Web.Contents`).

## The model

```
dim_month        ┐                         ┌ activity_catalog
dim_spend_area   │              fct_events ┘
dim_flow         ├── fct_items ┤
dim_company      │              sod_conflicts ┐
dim_vendor       │                            └ sod_rules
kpi_variants     ┘
```

* One row of `fct_items` is one purchase order item. What is wrong with it was decided once, in dbt.
* Filters flow one way, from the dimensions to the facts. Only `kpi_vendor_pareto` (ABC class) goes
  with `dim_vendor` one to one.
* Never sum item values over `fct_events`: an item has many events.
* No table names a person.
* The app shows a DAX expression next to its numbers. In the DAX query view, put it into
  `EVALUATE ROW("Number", …)`. Its tables and columns are the ones of this model.

## How it is tested

Power BI runs only on Windows, so automated tests check what can be checked without it:

* Every column has a file behind it with the right type, and every relationship finds its rows.
* A small DAX calculator ([`tests/dax.py`](../tests/dax.py)) runs the measures in DuckDB and
  compares them with the official numbers, with and without filters. It is not Microsoft's engine.
* Every field on a page exists in the model.
* Not tested here: how the pages look in Power BI Desktop, and the refresh in the Power BI service.

## Pages

1. **Overview**: the key figures, months, vendors, spend areas by invoice check, kinds of change
2. **Vendors**: who has more problems than their size explains, and all vendors with their numbers
3. **Process**: days by month, the most frequent steps and paths
4. **Controls**: one person with two jobs, invoices before the order, payments before the goods
5. **Check**: the official numbers next to those of the report
