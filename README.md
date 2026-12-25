# P2P Process Intelligence

I mined **1,595,923 real ERP events** from the purchase-to-pay process of a multinational
coatings company to show its procurement lead where the process breaks its own controls,
which vendors to talk to first, and what rework costs in days.

[**Open the web app (GitHub Pages)**](https://brian-baopho.github.io/p2p-process-intelligence/) · [**Frankfurt (Cloud Run)**](https://p2p-process-intelligence-169729417523.europe-west3.run.app/) · [Auf Deutsch öffnen](https://brian-baopho.github.io/p2p-process-intelligence/?lang=de) · [Dashboard (version 1)](https://p2p-process-intelligence.streamlit.app) · [Seven findings with charts](analysis/insights.md) ·
[Metric definitions](docs/METRICS.md) · [Run it](#run-it) · [Kurzfassung](#kurzfassung-deutsch)

[![CI](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/ci.yml)
[![Reproduce](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/reproduce.yml/badge.svg)](https://github.com/brian-baopho/p2p-process-intelligence/actions/workflows/reproduce.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-React-1C2BB3)
![Python](https://img.shields.io/badge/Python-3.12-4F46E5)
![dbt](https://img.shields.io/badge/dbt-DuckDB-0D9488)
![Data](https://img.shields.io/badge/data-real%20ERP%20log%2C%20CC%20BY%204.0-D97706)

[![The web app: 82 of 100 paid items go straight through, the other 18 take a detour](docs/img/web-briefing.jpg)](https://brian-baopho.github.io/p2p-process-intelligence/)

**251,646 purchase order items** · **76,330 purchase orders** · **1,972 vendors** ·
**607 people** · **42 activities** · four matching flows

## Three findings for the procurement lead

| | Finding | What to do first |
|---|---|---|
| **4.2%** | **of order value was invoiced before the order existed.** 3,619 purchase order items carry a vendor invoice dated before the item was created: the order is raised only to pay a bill. One vendor accounts for 34% of these items and ten vendors for 57%. | Start with those ten vendors: framework contracts or catalogue orders would remove most after-the-fact buying. |
| **9,473** | **items (3.8%) where one named person did two controlled steps.** 73 people are involved. One user ordered and received the same goods on 1,320 items; another booked invoices and lifted their payment block on 1,074 items. | Review the two or three users who hold most conflicts, then add the four rules to role design in the ERP. |
| **+14 days** | **median delay when an item is reworked.** 17.2% of items were changed, cancelled or reversed after creation. Their median time from order to payment is 87 days, against 73 days for the rest. Quantity changes are the most common rework (17,584 items). | Find out why quantities change after ordering (planning, minimum order sizes) before automating anything. |

Also measured: 82.2% of paid items went straight through with no rework or issue; the most
common path covers 20.3% of items, and 38 of the 7,415 distinct paths cover 80%. The median
order-to-payment time is 77 days (90% within 126 days). On the spend side, 222 of 1,972
vendors (class A) hold 80% of order value, and a vendor watchlist scores the 568 vendors with
at least 30 invoiced items on after-the-fact invoices, rework and payment blocks (weights
50/30/20). Every number on this page comes from [`reports/metrics.json`](reports/metrics.json),
which the code writes, and a test fails if the README and that file disagree.

## The web app (version 2)

Version 2 opens with the answer: how many items go straight through, which groups of items
do not, and what to do first. It runs entirely in the browser, in English and German, on a
phone or a large screen: [GitHub Pages](https://brian-baopho.github.io/p2p-process-intelligence/)
or [Cloud Run in Frankfurt](https://p2p-process-intelligence-169729417523.europe-west3.run.app/)
([deploy notes](docs/DEPLOY.md)).

| Page | What it does |
|---|---|
| Briefing | Lists what stands out, found by fixed statistical rules on every load. Each finding has its evidence and a drafted action with owner, first step and goal, ready to copy or email. |
| Process | A process map with adjustable detail. Items move along their real paths and slow down where they wait; a click on a path follows it. |
| Controls | One check at a time as a heat map of spend area by flow, with its drivers, its trend and the duty rules behind it |
| Vendors | The watchlist, and for each vendor the figures and questions for the conversation |
| Plan | Three measures with sliders, the effect in cases, and a one-page plan to copy or print |
| Your log | Reads a CSV or XES export from another system, recognises its columns and steps, and shows the same analysis for it. The file stays in the browser tab. |

[![Process map with the most common paths](docs/img/web-process.jpg)](https://brian-baopho.github.io/p2p-process-intelligence/#process)

**Ask a question** takes questions such as "Where does rework come from?" or "Wie lange dauert
es bis zur Zahlung?". The built-in answers use no language model. For open questions Claude can
be switched on: it may only call the same eleven read-only tools as the MCP server, and every
figure in its answer is compared with what those tools returned. A figure that cannot be traced is
marked. The reasons and the limits are in
[ADR 0009](docs/decisions/0009-web-app-in-the-browser.md).

The browser computes the same KPIs as dbt and Python. Tests rebuild the fixture log from the raw
XES file in TypeScript and compare every number with the dbt result.

## The dashboard (version 1)

Five pages, three filters (flow, spend area, order month) and nothing hidden: every section
says whether it follows the filters or shows all items.

| Page | Question it answers |
|---|---|
| Overview | How healthy is the process, and what should we do first? Three findings, each with an owner and a first step. |
| Process | Which paths do items really take, and where do they wait? Process explorer (frequency or waiting time, adjustable detail) and the top paths. |
| Compliance | Invoices before the order, payment before receipt, segregation of duties, the trend of each, and which segments drive them |
| Vendors | Spend concentration (ABC), a framework-contract what-if, and the vendor watchlist with the reason behind each score (CSV download) |
| Efficiency | Rework, payment blocks and the time from order to payment, with the segments that drive rework |

Built for decisions, not only for looking:

- **Honest about the end of the log.** Order months that were still open when the log ended are
  marked; their times and rates would look too good. One switch leaves them out (ADR 0007).
- **Drivers.** For each issue, the segments with more cases than the overall rate predicts,
  so the first conversation goes to the right team.
- **What-if.** How many after-the-fact orders framework contracts with the top vendors would
  remove, under an adoption rate you choose.
- **Shareable views.** The filters live in the address bar: copy the link to share exactly
  what you see.

The app reads only small aggregates (`reports/app_data`), never item-level data. Filtered KPIs
come from an additive cube and are always computed as sum of numerators over sum of
denominators; a test checks that the cube reproduces the headline numbers exactly.

## The process in the data

Each item follows one of four flows. 3-way match with invoice before goods receipt is the
largest (88% of items); its invoices are blocked until goods arrive.

```mermaid
flowchart LR
    R["Purchase requisition<br/>(optional)"] --> P["Create purchase<br/>order item"]
    P --> F{"Item category"}
    F -->|"3-way, invoice after GR"| G1["Goods receipt"] --> I1["Invoice receipt"]
    F -->|"3-way, invoice before GR"| I2["Invoice receipt<br/>payment blocked"] --> G2["Goods receipt"] --> U["Remove payment block"]
    F -->|"2-way"| I3["Invoice receipt"]
    F -->|"Consignment"| G4["Goods receipt<br/>(invoiced elsewhere)"]
    I1 --> C(("Clear invoice"))
    U --> C
    I3 --> C
    V["Vendor creates invoice"] -.->|"should come after the order"| I1
    V -.-> I2
    V -.-> I3
```

The three compliance checks test this picture: is the vendor's invoice dated after the order,
is a 3-way invoice cleared only after goods receipt, and are the controlled steps done by
different people?

## How it works

```mermaid
flowchart LR
    A["4TU.ResearchData<br/>BPI_Challenge_2019.xes<br/>730 MB, MD5 checked"] -->|"p2p download"| B["Streaming XES parser<br/>(lxml, constant memory)"]
    B -->|"items.parquet<br/>events.parquet"| C["dbt + DuckDB<br/>staging → intermediate → marts<br/>45 data tests"]
    C --> D["reports/metrics.json<br/>every headline number"]
    C --> E["Five-page Streamlit dashboard"]
    C --> W["Web app: findings, map, plan,<br/>own logs, questions"]
    C --> F["Power BI star schema"]
    D --> G["analysis/insights.md<br/>generated findings + SVG charts"]
```

```mermaid
erDiagram
    DIM_VENDOR ||--o{ FCT_ITEMS : supplies
    DIM_COMPANY ||--o{ FCT_ITEMS : orders
    FCT_ITEMS ||--o{ FCT_EVENTS : "has steps"
    ACTIVITY_CATALOG ||--o{ FCT_EVENTS : classifies
    FCT_ITEMS ||--o{ SOD_CONFLICTS : flags
    SOD_RULES ||--o{ SOD_CONFLICTS : defines
    DIM_VENDOR ||--|| KPI_VENDOR_PARETO : ranks
    DIM_VENDOR ||--o| VENDOR_RISK : scores
```

| Table | Grain | What it holds |
|---|---|---|
| [`fct_items`](dbt/models/marts/fct_items.sql) | purchase order item | every flag and duration; the table for analysis and Power BI |
| [`fct_events`](dbt/models/marts/fct_events.sql) | event | process steps with stage and rework flag |
| [`kpi_*`](dbt/models/marts) | flow, spend area, vendor, month | the same KPI macro in every slice, variants, process map, cube |
| [`vendor_risk`](dbt/models/marts/vendor_risk.sql) | vendor | watchlist score from three observable signals |

* **Rules are data, not code.** The 42 activities are mapped to a stage and a rework flag in
  [`activity_catalog.csv`](dbt/seeds/activity_catalog.csv); the four segregation-of-duties
  rules live in [`sod_rules.csv`](dbt/seeds/sod_rules.csv). A dbt test fails if the log ever
  contains an activity the catalogue does not know.
* **KPIs are defined once** in a dbt macro ([`kpi_columns.sql`](dbt/macros/kpi_columns.sql)),
  and in words with a worked example in [`docs/METRICS.md`](docs/METRICS.md).
* **Hand-checked tests.** An 11-item fixture log in the real XES layout, each item built to
  trigger one rule; every KPI was worked out by hand first ([`tests/test_kpis.py`](tests/test_kpis.py)).
* **Spend analytics without invented numbers.** ABC classes, a spend cube and a weighted,
  sample-size-guarded vendor risk score, all on the real log.
* **Reproducible.** The [`Reproduce`](.github/workflows/reproduce.yml) workflow downloads the real
  log, rebuilds everything and fails if any number differs from the committed one.

Design decisions and their reasons are in [`docs/decisions`](docs/decisions). This project also
absorbs the best parts of my earlier synthetic-data project p2p-spend-analytics, rebuilt on
the real log ([ADR 0006](docs/decisions/0006-ideas-from-p2p-spend-analytics.md)).

## Run it

Python 3.12 (tested in CI; also run on 3.13), on macOS, Linux or WSL.

```bash
python -m venv .venv && . .venv/bin/activate
make install
make demo     # whole pipeline on the 11-item fixture, no download (seconds)
make all      # download the real log, ingest, dbt build + tests, export (~3 minutes)
make app      # dashboard on http://localhost:8501
```

| Command | Result |
|---|---|
| `make data` | Download the log from 4TU.ResearchData and verify its MD5 checksum |
| `make ingest` | Stream the XES file into `items` and `events` Parquet files |
| `make model` | dbt build: all models plus 45 data tests |
| `make export` | `reports/metrics.json` and the small tables the app reads |
| `make report` | Regenerate `analysis/insights.md` and its charts from the metrics |
| `make test` | pytest (pipeline on the fixture, every dashboard page, README numbers) + ruff |
| `make ci` | What CI runs: lint, tests and a check that the report is up to date |
| `make powerbi` | Star schema as Parquet/CSV for Power BI Desktop ([guide](powerbi/README.md)) |
| `make web` | Start the web app (version 2) on http://localhost:5173, needs Node 22.18 or newer |
| `make web-test` | Web app: types, unit tests, build, browser and accessibility tests |
| `make app` | Start the five-page dashboard |
| `make mcp` | Start the MCP server: read-only KPI tools for AI assistants (ADR 0008) |

The dashboard alone needs only `pip install -r requirements.txt` and a clone: the data it
reads is committed. It runs live at
[p2p-process-intelligence.streamlit.app](https://p2p-process-intelligence.streamlit.app);
[`docs/DEPLOY.md`](docs/DEPLOY.md) shows how it is deployed.

**Ask the KPIs from an AI assistant.** `make install` includes the MCP server. To connect
Claude Code, run this in the repository folder:

```bash
claude mcp add p2p-kpis -- .venv/bin/python app/mcp_server.py
```

Any other MCP client starts the same command (`python app/mcp_server.py`, stdio). The assistant
then gets eleven read-only tools, such as `get_kpis`, `issue_drivers` and `vendor_profile`, that
return the dashboard's numbers with their caveats and never item-level data.

## Project structure

| Location | Contents |
|---|---|
| [`src/p2p/`](src/p2p) | download (4TU API + MD5), ingest (XES → Parquet), export, report, compare, CLI |
| [`dbt/`](dbt) | staging → intermediate → marts, seeds (activity catalogue, SoD rules), macros, tests |
| [`app/`](app) | Streamlit dashboard (five pages), the shared KPI core, and the MCP server with its read-only tools |
| [`web/`](web) | Web app (version 2): KPI core, findings and own-log engine in TypeScript, pages, question box, small server, tests |
| [`reports/`](reports) | `metrics.json` and the aggregates the app reads |
| [`analysis/`](analysis) | generated findings with SVG charts |
| [`docs/`](docs) | metrics, architecture, decisions, deploy guide |
| [`powerbi/`](powerbi) | how to build the management report in Power BI Desktop |
| [`tests/`](tests) | fixture log, hand-checked KPI tests, dashboard and report tests |

## The data

van Dongen, B. F. (2019). *BPI Challenge 2019*. 4TU.ResearchData.
[doi:10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1](https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1),
licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Data quality and limitations

* Each case is one purchase order *item*, not an order. Counts were checked against the dataset
  description: 251,734 items and 1,595,923 events, both exact.
* Company, vendor and user names are anonymised, and money values are multiplied by a fixed
  factor, so **shares of value are real but amounts are not euros**.
* 88 items with impossible dates (for example 1948 or 2020) are kept in the warehouse but left out
  of every KPI ([ADR 0004](docs/decisions/0004-implausible-dates.md)).
* The documented attribute `Doc. Category name` is called `Purch. Doc. Category name` in the
  file; the ingest profile found it ([ADR 0002](docs/decisions/0002-own-xes-parser.md)).
* One company code holds almost all items, so slices use spend areas and vendors.
* The log has no contracts, unit prices, payment terms or delivery due dates. Savings, price
  variance and on-time delivery are therefore **not** claimed, and part of the wait between
  invoice and payment may simply be agreed payment terms.

## What I would do next

1. Agree the KPI definitions with purchasing, goods receipt and accounts payable, then rebuild
   the event log from SAP tables (EKKO/EKPO, EKBE, RBKP/RSEG, BSAK, CDHDR/CDPOS) with payment terms.
2. Build the management report in Power BI from the exported star schema.
3. Build an evaluation set of real questions with expected answers for the Claude mode and run it
   in CI before anyone relies on it.
4. Rebuild the log as an object-centric event log (order, item, invoice, vendor as objects),
   so invoices that cover several items are no longer copied onto each item.

## Kurzfassung (Deutsch)

Dieses Projekt analysiert einen echten Purchase-to-Pay-Prozess (BPI Challenge 2019, rund
1,6 Millionen ERP-Ereignisse eines Lack- und Farbenherstellers) mit Process Mining, SQL/dbt
und Python. Drei Ergebnisse: 4,2 % des Bestellwerts wurden in Rechnung gestellt, bevor die
Bestellung angelegt war, und zehn Lieferanten verursachen 57 % dieser Fälle. Bei 9.473
Positionen hat dieselbe Person zwei Schritte ausgeführt, die getrennt sein sollten
(Funktionstrennung). Nacharbeit wie Mengen- oder Preisänderungen verlängert die Zeit von der
Bestellung bis zur Zahlung im Median um 14 Tage. Eine Web-App auf
Deutsch und Englisch findet Auffälligkeiten selbst, entwirft Maßnahmen, beantwortet Fragen und
analysiert auch eigene Ereignisprotokolle direkt im Browser. Alle Zahlen werden vom Code erzeugt
und automatisch getestet.

## My approach

I chose the business questions, defined the rules (what counts as rework, which steps must be separated, which dates are
implausible), checked the results against the data and wrote the conclusions. Where the data
surprised me, the decision is written down in [`docs/decisions`](docs/decisions).

Code: MIT licence. Data: CC BY 4.0, © the data owner, via 4TU.ResearchData.

**Pho Duc Gia Bao (Brian)** · M.Sc. International Information Systems student at
FAU Erlangen-Nürnberg · [GitHub](https://github.com/brian-baopho)
