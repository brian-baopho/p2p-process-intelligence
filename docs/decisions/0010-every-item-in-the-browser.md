# 0010: Every item in the browser, one picture, and a language model that never counts

**Context.** Version 2 was a dashboard like many others: a navigation bar, tables, filters and a
flat list of forty findings. It knew where problems are but not why. Its three measures could not
be combined, because it only had totals. In a test with 60 harder questions its question box got 7
right, and the language model behind it needed a key that no visitor has. Version 3 should be
understood in five seconds, lead from the largest problem to its likely cause to a first step, and
answer questions nobody prepared.

## Every item instead of totals

**Decision.** `make pack` writes all 251,646 items into five small binary files, 2.3 MB when
compressed, 19 KB of which are enough for the first screen. The browser counts every number from
the items. The same code runs on a file a visitor drops in.

**Price.** The rules exist in dbt and in TypeScript. To keep them equal, a number is described
once ([`query.ts`](../../web/src/engine/query.ts)) and can write its own SQL
([`sql.ts`](../../web/src/engine/sql.ts)). `tests/test_sql_trace.py` runs those statements in
DuckDB on the packed items, and the main numbers are compared with `reports/metrics.json`.

**Not chosen.** DuckDB-WASM: several megabytes before the first number, and the picture needs
every item in memory anyway. More totals: with overlapping measures the combinations explode.

## One picture that everybody belongs to

**Decision.** Each item is one dot, and every page is the same crowd in another formation: the line
from order to payment, towers per spend area, bars by waiting time. The graphics card moves the
dots with WebGL 2, written without a library in
[`crowd.ts`](../../web/src/crowd/crowd.ts).

**Price.** A second renderer with the same formulas for machines without a graphics card, which
moves only part of the crowd. Dots show how many and where, not exact values, so the numbers stand
next to them and every chart has a table.

**Not chosen.** A chart library: it would draw the same bars as everybody else. A 3D library:
several hundred kilobytes for one kind of point.

## What-if, counted item by item

**Decision.** A measure takes one kind of problem away from the items it reaches. An item is back
in line when no problem is left. Measures can therefore be combined, and the total is more or less
than the sum of its parts, as it would be in reality. "Down to the average" picks the items by a
fixed hash, so the same plan always gives the same number.

**Price.** It is a recount of the past, not a forecast, and it cannot say what a measure costs. The
app says so next to the result.

## Questions

**Decision.** Rules in English and German translate a question into a plan: what to count, for
which items, compared with what. The app runs the plan and writes the answer around the numbers.
Questions the rules know are answered on the device. For others the visitor is asked first; then a
language model (Gemma 4 at Cloudflare, free of charge) gets the wording and what the app understood,
and either confirms the plan or writes another one from the same closed list of steps. It never sees
the data and never supplies a number. When it writes a summary or an e-mail, each sentence with a
number that the app did not count is left out.

**Price.** Rules for two languages are much detailed work. The free allowance can run out; the app
then says how it read the question and carries on alone.

**Not chosen.** Letting the model write SQL: a query with the wrong denominator looks as right as
any other. A model in the browser: hundreds of megabytes, and too slow on a phone. A paid service:
it would need a budget and a guard for it.

## Files of a visitor

**Decision.** CSV and Excel files are read in a web worker by code of this repository. It recognises
columns by title and by content, in English and German, tells an event log from a list of items and
from an SAP order history (EKBE), and asks at most three questions when it is not sure. The file
never leaves the browser, and with a file open no question goes to the language model.

**Price.** Formats nobody tried may still fail. The app then says which column it is missing, and
shows how it read all others.

## What stays from earlier decisions

The KPI definitions, the open months (ADR 0007), no person named in the app (ADR 0005), and the
dashboard with its tools (ADR 0008). The automatic findings of ADR 0009 live on in those tools;
the app itself now shows one story instead of a list.
