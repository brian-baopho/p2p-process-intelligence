# 0004: Leaving out items with impossible dates

**Context.** The log covers orders created in 2018 (382 in January 2019), extracted early
2019. Some events are dated 1948, 1993, 2001, 2008 or 2020.

**Decision.** An item with any event before 2017-01-01 or on/after 2019-02-01 is kept in the
warehouse with `in_scope = false` and left out of every KPI. The window is a dbt variable.

**Consequences.** 88 of 251,734 items (0.03%) are left out, and the number is reported on the
dashboard. Without this rule a 1948 invoice date would count as "invoice 70 years before the order".
