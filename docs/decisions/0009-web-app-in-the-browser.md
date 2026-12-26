# 0009: A web app that computes in the browser, finds problems itself and may ask a language model

> Version 2. [ADR 0010](0010-every-item-in-the-browser.md) replaced the web app described here; the
> four rules for findings are still used by the tools of ADR 0008.

**Context.** The Streamlit dashboard answers questions for someone who already knows where to
click. It sleeps on the free tier, needs a Python server for every visitor, and can only show
the one log it was built for. Version 2 should open at once, say what is wrong without being
asked, and work with a visitor's own export.

## Where the numbers are computed

**Decision.** `web/` is a static TypeScript app. `p2p web` writes one JSON file with the same
additive aggregates the dashboard reads, and every filter, rate and chart is computed from it in
the browser. Own logs (CSV or XES) are read in a web worker with a TypeScript version of the
dbt models. The file never leaves the browser tab.

**Price.** The KPI rules now exist in SQL, Python and TypeScript. To keep them equal,
`tests/make_golden.py` writes results from dbt and Python, and the web tests compare against
them: the engine rebuilds the fixture log from the raw XES file, and KPIs, findings and tool
answers must match for a set of slices.

**Not chosen.** DuckDB-WASM would run the real dbt SQL, but it adds tens of megabytes to the
first visit. An upload to a server would need a data processing agreement before anyone could
try it with company data.

## Automatic findings

**Decision.** Four fixed rules run on every load, in `app/signals.py` and
`web/src/core/signals.ts`:

| Rule | Fires when |
|---|---|
| Segment (spend area × flow) | issue rate at least 1.5 times the rate of all other segments |
| Month | a settled month lies 3 sigma above the segment's own level on a Laney p′-chart |
| Vendor | far more invoices before the order than the vendor's size explains |
| Person | one user holds at least 25% of the conflicts under one duty rule |

Every finding needs at least 20 cases (above normal, except for the person rule). Segments,
months and vendors must also reach 1.5 times the comparison rate; segments and vendors need a gap
of 4 standard errors, segments and months at least 100 items. With 250,000 items nearly every
difference is significant, so the minimum effect does most of the filtering. Findings are sorted
by the number of cases above normal. An ordinary p-chart would flag nearly every month here,
because its limits ignore the normal variation between months. No user is named in the app.

## Questions in plain language

**Decision.** The question box works without a language model: a parser for English and German
picks one of the eleven read-only tools of ADR 0008, and the sentence is built from its result.
A language model is optional, for questions the parser does not cover:

- It can only call the same tools. They run in the browser, so only their small results are
  sent, never the log.
- Every figure in its answer is compared with the tool results and the question. One that
  cannot be traced is marked in the text. This catches invented numbers; it does not check
  whether a sentence interprets a correct number well.
- There are three ways to connect: the visitor's own key (kept in memory until the tab closes),
  the small server in `web/server`, or an account the visitor already has with the provider. The
  server fixes model, rules, tools and answer length, checks the shape of
  every request, and has limits per visitor and per day.
- An own log is only used with the model after a separate notice, because names from the file can
  appear in the results.

**Still open.** The loop, the server and the number check are tested with scripted replies.
Before the language model is offered to a wider audience it needs an evaluation set of real
questions with expected answers.
