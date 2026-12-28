# Architecture

```mermaid
flowchart TB
    subgraph Source
      X["BPI_Challenge_2019.xes<br/>4TU.ResearchData"]
    end
    subgraph Python["src/p2p (Python)"]
      D["download.py<br/>4TU API, MD5 check, licence record"]
      I["ingest.py<br/>lxml iterparse → Parquet"]
      E["export.py<br/>metrics.json, app tables, Power BI tables"]
    end
    subgraph dbt["dbt + DuckDB"]
      S["staging<br/>stg_items, stg_events"]
      M["intermediate<br/>milestones, variants, SoD conflicts"]
      F["marts<br/>fct_items, fct_events, dims, kpi_*"]
      T["45 data tests"]
    end
    X --> D --> I --> S --> M --> F --> E
    F --- T
    F --> K["itempack.py<br/>every item, in five parts"]
    K --> W["Web app<br/>counts in the browser"]
    E --> A["Streamlit dashboard<br/>and MCP tools"]
    E --> P["Power BI"]
    E --> R["numbers in the README"]
```

## Layers

| Layer | Grain | Purpose |
|---|---|---|
| `stg_items` | one purchase order item | rename XES keys, readable flow names, flags for what each flow expects |
| `stg_events` | one event | sequence number per item, resource kind (person / batch / none), date plausibility |
| `int_item_milestones` | item | first time of each key step, counts of receipts, invoices, rework |
| `int_item_variants` | item | the item's path with repeated steps collapsed |
| `int_sod_conflicts` | rule × item × person | one named person doing both steps of a rule |
| `fct_items` | item | every flag and duration; the table for analysis and Power BI |
| `fct_events` | event | process mining and drill-down |
| `kpi_*` | various | the same KPI macro grouped by flow, spend area, vendor, month; variants; process map |
| `kpi_vendor_pareto`, `kpi_spend_cube` | vendor; spend class × area | spend concentration and ABC classes |
| `vendor_risk` | vendor | watchlist score from three signals, weights in dbt vars (ADR 0006) |
| `kpi_cube`, `kpi_cube_cycle_days` | flow × spend area × month (× day) | additive counts and sums behind the dashboard filters |

## Web app

```text
data/warehouse.duckdb ──► p2p web ──► web/src/pack/*.bin ──┐
own CSV or Excel file ──► web/src/file (web worker) ───────┴─► Items: one column per property
                                                                 │
a question ──► web/src/question (rules) ──► plan ────────────────┤
          └─► web/src/ai ──► web/server ──► language model ──► plan
                                                                 ▼
                          web/src/engine: counts, spans, what-if, SQL and DAX for each number
                                                                 ▼
                          web/src/answer: headline, explanation, picture, next questions
                                                                 ▼
                          web/src/stage + crowd: where each of the 251,646 dots goes
```

| Folder in `web/src` | What it is responsible for |
|---|---|
| `data` | Reads the packed columns; the first file is enough for the first screen, the others follow |
| `engine` | A number is a `Query` (measure, statistic, filter). `measure.ts` counts it, `sql.ts` writes it as SQL and DAX, `whatif.ts` takes problems away item by item, `why.ts` finds the groups that explain a rate |
| `question` | English and German rules: words → plan. `tested.ts` lists questions with a known reading |
| `answer` | One function per kind of step (count, rank, compare, why, fix, ...) returns text, picture and table |
| `stage`, `crowd` | Pictures give every item a place; the crowd flies there, on the graphics card or the processor |
| `file` | Finds out what an unknown file contains and builds the same `Items` from it |
| `ai` | What the language model is told, what it may answer, and the check of each sentence it writes |
| `app`, `story`, `text` | Screens, the five steps of the story, all words in both languages |

`web/server` is one Node.js file without packages for the pages and one for the language model. It
keeps no list of questions. The page is complete HTML before any script runs, so the first words
are there at once. Reasons: [ADR 0010](decisions/0010-every-item-in-the-browser.md).

How the numbers are kept equal:

| Check | Compares |
|---|---|
| `tests/test_sql_trace.py` | the SQL shown next to a number, run in DuckDB, with what the app counted |
| `web/tests/numbers.test.ts` | the app with `reports/metrics.json` and with `app/kpi_core.py` for many filters |
| `tests/test_itempack.py` | packed and unpacked items |
| `tests/test_readme_numbers.py`, `web/tests/readme.test.ts` | the README with both |
| workflow *Reproduce* | everything with a fresh download of the log |

## Dashboard (version 1)

`app/streamlit_app.py` (navigation, filters, filters kept in the address bar) →
`app/dashboard_views.py` (five pages) → `app/dashboard_sections.py` (month chart with open
months, control trend, drivers, process explorer, score breakdown) → `app/dashboard_ui.py`
(cards, callouts, charts; every value HTML-escaped) and `app/process_map.py` (process map as
DOT, slowest hand-overs). `app/dashboard_data.py` is a thin facade over `app/kpi_core.py`,
which holds all KPI arithmetic and has no Streamlit import. Everything reads only `reports/`.

## AI tools (MCP)

```text
reports/ ──► app/kpi_core.py ──┬──► dashboard (Streamlit)
                               └──► app/kpi_tools.py ──► app/mcp_server.py ──► any MCP client
```

Eleven read-only tools return aggregates with their caveats; no SQL, no files, no item-level rows
(ADR 0008). `make mcp` starts the server over stdio.

## Why these tools
See the decision records in [`decisions/`](decisions).
