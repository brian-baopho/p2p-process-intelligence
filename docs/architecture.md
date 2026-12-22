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
    E --> A["Streamlit app"]
    E --> W["Web app (version 2)<br/>web/src/data/p2p.json"]
    E --> P["Power BI"]
    E --> R["README numbers"]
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

## Dashboard

`app/streamlit_app.py` (navigation, filters, filters kept in the address bar) →
`app/dashboard_views.py` (five pages) → `app/dashboard_sections.py` (month chart with open
months, control trend, drivers, process explorer, score breakdown) → `app/dashboard_ui.py`
(cards, callouts, charts; every value HTML-escaped) and `app/process_map.py` (process map as
DOT, slowest hand-overs). `app/dashboard_data.py` is a thin facade over `app/kpi_core.py`,
which holds all KPI arithmetic and has no Streamlit import. Everything reads only `reports/`.

## Web app (version 2)

```text
reports/ ──► p2p web ──► web/src/data/p2p.json ──┐
own CSV/XES ──► web/src/engine (web worker) ─────┴─► web/src/core ──┬──► pages and charts
                                                                    ├──► findings and plan
                                                                    └──► web/src/ask/tools.ts ──► question box
```

`engine` is the dbt logic in TypeScript, `core` is `app/kpi_core.py` and `app/signals.py` in
TypeScript, and `ask/tools.ts` mirrors `app/kpi_tools.py`. Golden files written by
`tests/make_golden.py` keep both sides equal. `web/server` serves the built app and, when a key
is set, the `/api/ask` route. Reasons: ADR 0009.

## AI tools (MCP)

```text
reports/ ──► app/kpi_core.py ──┬──► dashboard (Streamlit)
                               └──► app/kpi_tools.py ──► app/mcp_server.py ──► any MCP client
```

Eleven read-only tools return aggregates with their caveats; no SQL, no files, no item-level rows
(ADR 0008). `make mcp` starts the server over stdio.

## Why these tools
See the decision records in [`decisions/`](decisions).
