# 0002: A small streaming XES parser instead of pm4py for ingestion

**Context.** The log is a 728 MB XES (XML) file. pm4py can read XES, but it loads the whole
log into Python objects, and it is a large dependency for one step.

**Decision.** Parse with `lxml.iterparse`, clear each finished trace, and write Parquet in
batches. It reads the full file in about 35 seconds with flat memory use. The ingest writes
a profile of every attribute key it saw; this is how the key `Purch. Doc. Category name`
(the documentation says `Doc. Category name`) was found and mapped.

**Consequences.** Process-mining algorithms (for example discovery) can still use pm4py
later on the Parquet output. The counts were checked against the dataset description:
251,734 items and 1,595,923 events, both exact.
