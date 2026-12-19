# 0006: What was taken from the earlier p2p-spend-analytics project

**Context.** On 17 Dec 2026 an AI agent built *p2p-spend-analytics* on synthetic SAP-style
data (2024–2025) with real ECB exchange rates. Its code was delivered as a ZIP and never pushed
to GitHub (the GitHub repository of that name is empty). This decision is based on the ZIP's
code and documentation (release commit acba720) and its delivery report. The two projects are merged
into this one so there is one strong portfolio piece, built on real data.

**Taken over (rebuilt on the real BPI 2019 log):**
- Spend concentration with ABC classes (`kpi_vendor_pareto`).
- Spend cube by spend class and area (`kpi_spend_cube`).
- A transparent, weighted vendor risk score with a minimum sample size (`vendor_risk`); the
  idea of 50/30/20 weights is kept, the signals are ones this log really contains.
- A CSV export of exceptions (watchlist download in the app), a Streamlit deploy guide,
  a GitHub profile README draft, and a walk-through of one real item in the learning notes.
- Dashboard details: line icons in the KPI cards (same embedding trick, because Streamlit
  strips inline SVG), escaping every value that goes into HTML, short eyebrow labels on the
  findings, and charts without the Plotly toolbar.
- Documentation: a metric-definitions page with formulas and a worked example
  (`docs/METRICS.md`), Power BI modelling rules (single-direction star, no double paths, grain
  warning), and interview questions on join grain and taking the work into a real company.
- CI: a job timeout.

**Second pass (the whole code base, on Brian's request to combine the best of both):**
- *Five pages with sidebar navigation and filters.* The old app filtered item-level data in the
  browser. Here the app still ships no item-level data: filters work on an additive cube
  (`kpi_cube`, `kpi_cube_cycle_days`), and every section is labelled "follows filters" or
  "all items".
- *Generated findings with accessible SVG charts* (`make report`, `analysis/insights.md`) and a
  CI step that fails when the committed report no longer matches the metrics.
- *README structure:* decision-first opening, link row, process diagram, data model diagram,
  command table, project structure, data quality and limitations, next steps.
- *Learning and interview material:* a 45-second pitch, more German interview questions, CV
  lines with verifiable counts, `make ci`.

**Looked at and not taken:** the Playwright browser test and screenshots (needs a browser
download that this build environment blocks; a later step on a normal machine), pinned action
SHAs (could not be verified from here), the fictional company branding, and German number
formatting (the app is in English).

**Weights and threshold** are dbt variables (`risk_weight_*`, `vendor_min_items`), so a
reviewer can change them without touching SQL.
