# 0011: Views behind the story, one filter, and Power BI as text

**Context.** Version 3 told one story in five pictures and left out much of what version 2 could do:
the process map, paths, vendor profiles, a heatmap, a dashboard, an action plan. A menu with all of
that would bury the story again.

## Views stand behind the chapters

**Decision.** The story stays the first minute. Each chapter has a short row of views, drawn with the
same dots, and the dashboard and the Power BI report are one click away from everywhere. Left out
from version 2: the blue start page, the list of forty findings and the field for a key.

**Price.** More to load and to test. The data comes in parts (`core`, `times`, `paths`, `values`,
`steps`), and a view waits only for the parts it needs ([`pages.ts`](../../web/src/story/pages.ts)).

## One filter for everything

**Decision.** A filter makes a smaller company out of the items it keeps
([`narrow.ts`](../../web/src/engine/narrow.ts)), and every view, headline and what-if runs on that.
No view knows that there is a filter, so none can forget it. It stands in the address, so a link
carries it. A question that names something else itself replaces the filter for that point only.

**Price.** The items are copied for each choice, which takes less than a tenth of a second.

## Power BI as text

**Decision.** `make powerbi` writes the tables as Parquet; the model (TMDL) and the report (PBIR) are
text in this repository. Tests calculate the DAX measures with a small reader and compare them with
`reports/metrics.json`.

**Price.** Power BI Desktop runs only on Windows, so no test sees the pages. The page *Check* in the
report does the comparison again inside Power BI.

**Not chosen.** An embedded report: publishing one needs a paid licence, and a visitor would wait for
it to start.
