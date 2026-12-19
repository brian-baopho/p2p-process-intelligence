# 0001: DuckDB and dbt instead of pandas scripts

**Context.** 1.6 million events, analysis that must be explainable and checked, and an
owner who wants SQL skills to show (SQL appears in most target job ads).

**Options.** (a) pandas notebooks, (b) Postgres + dbt, (c) DuckDB + dbt.

**Decision.** DuckDB + dbt. DuckDB runs in-process with no server, reads Parquet directly,
and builds the whole warehouse in seconds. dbt gives layered models, lineage, documentation
and data tests, which is how analytics teams at large companies work.

**Consequences.** Every KPI is plain SQL that can be read in a review. The same SQL would
move to Snowflake or Databricks with small changes.
