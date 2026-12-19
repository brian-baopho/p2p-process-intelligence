# data/

Nothing in this folder is committed except this file.

| Path | Made by | What |
|---|---|---|
| `raw/BPI_Challenge_2019.xes` | `make data` | The original log from 4TU.ResearchData (728,558,522 bytes, MD5 `4eb909242351193a61e1c15b9c3cc814`) |
| `raw/source.json` | `make data` | Title, DOI and licence as returned by the 4TU API at download time |
| `processed/*.parquet` | `make ingest` | `items` (251,734 rows) and `events` (1,595,923 rows) |
| `processed/ingest_profile.json` | `make ingest` | Attribute keys seen in the file, so nothing is silently dropped |
| `warehouse.duckdb` | `make model` | The dbt warehouse |
| `powerbi/` | `make powerbi` | Star schema for Power BI Desktop |
| `demo/` | `make demo` | Same pipeline on the 11-item test fixture |

**Licence.** BPI Challenge 2019 by B. F. van Dongen, 4TU.ResearchData,
doi:10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1, CC BY 4.0. You may share and adapt it
with attribution.
