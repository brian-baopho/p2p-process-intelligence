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

**Looked at and not taken:** the five-page layout with sidebar filters (this app ships only
small aggregates, so per-item filters would mean publishing item-level data), the Playwright
browser test and screenshots (a later step; needs a browser in CI), and German number
formatting (the app is in English).

**Not taken over, and why:**
- *Currency conversion with ECB rates:* the log has one anonymised currency, so there is
  nothing to convert.
- *Purchase price variance and savings opportunity:* the log's value field does not change
  when a price is changed (checked: 7 of 12,423 price-change events change it), so a price
  variance cannot be measured honestly.
- *On-time delivery:* the log has no delivery due dates.
- *Off-contract spend:* the log has no contract table; after-the-fact invoices are the honest proxy.
- *Every synthetic number.* None of the old results appear here.

**Weights and threshold** are dbt variables (`risk_weight_*`, `vendor_min_items`), so a
reviewer can change them without touching SQL.
