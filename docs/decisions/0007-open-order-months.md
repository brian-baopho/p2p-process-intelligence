# 0007: Order months that were still open when the log ended

**Context.** The log stops in early 2019. Items ordered in the last months of 2018 had only a
few weeks to be invoiced, paid or changed. Their order-to-payment times only contain the fast
cases, and their rework and invoice-before-order rates are counted on items that have not yet
had the chance to go wrong. A month chart therefore shows the process "getting better" at the
end, which is an artefact of where the log was cut, not an improvement. Process mining calls
this *right-censoring* or *incomplete cases* (van der Aalst; Fluxicon, "Incomplete cases").

**Decision.** For every order month, compute the *paid share*: items paid by the end of the log
divided by items that expect an invoice. A month is **open** when its paid share is below
`OPEN_MONTH_RATIO = 0.9` times the median month's paid share (`app/kpi_core.py`,
`month_maturity`). The median month is the reference, so the rule adapts to the slice the user
has filtered (flow, spend area) instead of using one fixed percentage.

- The month chart hatches open months and draws no straight-through rate for them.
- The control trend draws open months as a dotted, faded tail.
- A sidebar switch **Settled months only** limits every filtered number to the months up to
  the last settled month before the first open one (`settled_range`).
- The AI tools return a caveat whenever the window contains open months
  (`kpi_tools.get_kpis`), and give no rates for open months (`month_trend`).
- Headline numbers on all items are not changed: they are the pipeline's numbers, and the
  overview says in a notice which months are open.

**Why 0.9 and the median.** Settled months sit close together; open months fall away steeply.
A ratio of 0.9 separates the two groups on the real log without flagging the ordinary
month-to-month noise of settled months. The median, not the mean, keeps the open months
themselves from pulling the reference down. `tests/test_insights.py` checks the rule on a
hand-worked example.

**Not chosen.** Dropping late cases inside dbt would change the published headline numbers and
hide the effect instead of explaining it. A fixed cut-off date would be wrong for slices with
slower flows.
