# P2P Process Intelligence

**Where does a real purchase-to-pay process lose time and break its own controls?**
Process mining and compliance analytics on 1,595,923 ERP events from a multinational
coatings company (BPI Challenge 2019), built with Python, SQL/dbt and DuckDB.

[![CI](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.12-4F46E5)
![dbt](https://img.shields.io/badge/dbt-DuckDB-0D9488)
![Data](https://img.shields.io/badge/data-CC%20BY%204.0-D97706)

## Three findings

| | Finding | What a procurement manager can do |
|---|---|---|
| **4.2%** | **of order value was invoiced before the order existed.** 3,619 purchase order items carry a vendor invoice dated before the item was created: the order is raised only to pay a bill. One vendor accounts for 34% of these items and ten vendors for 57%. | Start with those ten vendors: framework contracts or catalogue orders would remove most after-the-fact buying. |
| **9,473** | **items (3.8%) where one named person did two controlled steps.** 73 people are involved. One user ordered and received the same goods on 1,320 items; another booked invoices and lifted their payment block on 1,074 items. | Review the two or three users who hold most conflicts, then add the four rules to role design in the ERP. |
| **+14 days** | **median delay when an item is reworked.** 17.2% of items were changed, cancelled or reversed after creation. Their median time from order to payment is 87 days, against 73 days for the rest. Quantity changes are the most common rework (17,584 items). | Find out why quantities change after ordering (planning, minimum order sizes) before automating anything. |

Also measured: 82.2% of paid items went straight through with no rework or issue;
the most common path covers 20.3% of items, and 38 of the 7,415 distinct paths cover 80%.
The median order-to-payment time is 77 days (90% within 126 days). On the spend side, 222 of
1,972 vendors (class A) hold 80% of order value, and a vendor watchlist scores the 568
vendors with at least 30 invoiced items on after-the-fact invoices, rework and payment
blocks (weights 50/30/20, see [ADR 0006](docs/decisions/0006-ideas-from-p2p-spend-analytics.md)).
Every number on this
page comes from [`reports/metrics.json`](reports/metrics.json), which the code writes, and a
test fails if the README and that file disagree.

## How it works

```mermaid
flowchart LR
    A["4TU.ResearchData<br/>BPI_Challenge_2019.xes<br/>730 MB, MD5 checked"] -->|"p2p download"| B["Streaming XES parser<br/>(lxml, constant memory)"]
    B -->|"items.parquet<br/>events.parquet"| C["dbt + DuckDB<br/>staging → intermediate → marts<br/>45 data tests"]
    C --> D["reports/metrics.json<br/>every headline number"]
    C --> E["Streamlit dashboard"]
    C --> F["Power BI star schema<br/>(fct_items, fct_events, dims)"]
```

* **Rules are data, not code.** Each of the 42 activities is mapped to a process stage and a
  rework flag in [`activity_catalog.csv`](dbt/seeds/activity_catalog.csv), and the four
  segregation-of-duties rules live in [`sod_rules.csv`](dbt/seeds/sod_rules.csv). A dbt test
  fails if the log ever contains an activity the catalogue does not know.
* **KPIs are defined once** in a dbt macro ([`kpi_columns.sql`](dbt/macros/kpi_columns.sql)),
  so "straight-through rate" means the same thing in every table, slice and chart.
* **Process mining in SQL**: variants (the sequence of steps per item) and the
  directly-follows graph with waiting times are plain DuckDB window functions.
* **Hand-checked tests**: an 11-item fixture log in the real XES layout, where each item is
  built to trigger one rule. Every KPI was worked out by hand first; pytest runs the full
  pipeline on it and compares ([`tests/test_kpis.py`](tests/test_kpis.py)).
* **Spend analytics without invented numbers**: ABC classes, a spend cube and a weighted,
  sample-size-guarded vendor risk score, all on the real log. Currency conversion, price
  variance and on-time delivery are left out because the log has no data for them.
* **Reproducible**: the [`Reproduce`](.github/workflows/reproduce.yml) workflow downloads the
  real log, rebuilds everything and fails if any number differs from the committed one.

Design decisions and the reasons for them are in [`docs/decisions`](docs/decisions); every KPI
is defined in words, with formulas and a worked example, in [`docs/METRICS.md`](docs/METRICS.md).
This project also absorbs the useful parts of my earlier synthetic-data project
p2p-spend-analytics, rebuilt on the real log ([ADR 0006](docs/decisions/0006-ideas-from-p2p-spend-analytics.md)).

## The data

van Dongen, B. F. (2019). *BPI Challenge 2019*. 4TU.ResearchData.
[doi:10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1](https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1),
licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Each case is one purchase order *item*. Items follow one of four flows: 3-way match with
invoice after goods receipt, 3-way match with invoice before goods receipt (88% of items),
2-way match, and consignment. Company, vendor and user names are anonymised by the data
owner, and money values are multiplied by a fixed factor, so **shares of value are real but
amounts are not euros**. 88 items with impossible dates (for example 1948 or 2020) are kept
in the warehouse but left out of every KPI. The raw file is not in this repository; it is
downloaded and checksum-verified by `make data`.

## Run it

```bash
make install        # Python 3.11+
make demo           # whole pipeline on the 11-item fixture, no download (seconds)
make all            # download the real log, ingest, dbt build + tests, export (~3 minutes)
make app            # dashboard on http://localhost:8501
make test           # pytest + ruff
make powerbi        # star schema as Parquet/CSV for Power BI Desktop (see powerbi/)
```

To put the dashboard online for free, follow [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Repository map

```text
src/p2p/          download (4TU API + MD5), ingest (XES → Parquet), export, compare, cli
dbt/models/       staging/ → intermediate/ → marts/ (fct_items, fct_events, kpi_*)
dbt/seeds/        activity catalogue and segregation-of-duties rules
app/              Streamlit dashboard (reads only small aggregates)
reports/          metrics.json and the aggregates the app reads
powerbi/          how to build the management report in Power BI Desktop
docs/             architecture, decisions (ADRs), findings memo
tests/            fixture log + hand-checked KPI tests, app smoke test
```

## Roadmap

- [x] MVP: ingest, dbt models, compliance and efficiency KPIs, dashboard, CI
- [x] Spend analytics: ABC classes, spend cube, vendor watchlist with CSV export
- [ ] Conformance checking per flow and bottleneck analysis by stage
- [ ] Power BI report: overview, compliance, vendors (built from `make powerbi`)
- [ ] AI assistant that answers KPI questions with traceable, read-only SQL, plus an MCP server
- [ ] Two-page findings memo and a three-minute demo video

## Kurzfassung (Deutsch)

Dieses Projekt analysiert einen echten Purchase-to-Pay-Prozess (BPI Challenge 2019, rund
1,6 Millionen ERP-Ereignisse eines Lack- und Farbenherstellers) mit Process Mining, SQL/dbt
und Python. Drei Ergebnisse: 4,2 % des Bestellwerts wurden in Rechnung gestellt, bevor die
Bestellung angelegt war, und zehn Lieferanten verursachen 57 % dieser Fälle. Bei 9.473
Positionen hat dieselbe Person zwei Schritte ausgeführt, die getrennt sein sollten
(Funktionstrennung). Nacharbeit wie Mengen- oder Preisänderungen verlängert die Zeit von der
Bestellung bis zur Zahlung im Median um 14 Tage. Alle Zahlen werden vom Code erzeugt und
automatisch getestet.

## How this was built

I built this project with Claude Code as my coding assistant. I chose the business
questions, defined the rules (what counts as rework, which steps must be separated, which
dates are implausible), checked the results against the data and wrote the conclusions.
Where the data surprised me, the decision is written down in [`docs/decisions`](docs/decisions).

Code: MIT licence. Data: CC BY 4.0, © the data owner, via 4TU.ResearchData.
