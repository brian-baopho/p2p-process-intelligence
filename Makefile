# One command per step. `make all` rebuilds every number from the raw log.
PY ?= python

.PHONY: install data ingest model export powerbi powerbi-pack report all demo test lint ci app pack web web-test mcp docs clean

install:            ## install the project, dev tools and the MCP server
	$(PY) -m pip install -e ".[dev,mcp]"

data:               ## download the BPI Challenge 2019 log from 4TU (~730 MB, checksum verified)
	$(PY) -m p2p.cli download

ingest:             ## XES -> data/processed/{items,events}.parquet
	$(PY) -m p2p.cli ingest

model:              ## dbt: build the warehouse and run all data tests
	$(PY) -m p2p.cli build

export:             ## reports/metrics.json + small tables for the app
	$(PY) -m p2p.cli export

powerbi:            ## also write the tables of the Power BI report to powerbi/data/
	$(PY) -m p2p.cli export --powerbi
	$(PY) -m p2p.powerbi

powerbi-pack:       ## the Power BI project as the web app offers it, after a change in powerbi/
	$(PY) -m p2p.powerbi

report:             ## analysis/insights.md + SVG charts, from reports/metrics.json
	$(PY) -m p2p.report

all: data ingest model export report   ## everything, from download to findings

demo:               ## run the whole pipeline on the 11-item test fixture (no download)
	$(PY) -m p2p.cli demo

test:               ## pytest (runs the pipeline on the fixture) + lint
	$(PY) -m pytest
	$(PY) -m ruff check .
	$(PY) -m ruff format --check .

lint:
	$(PY) -m ruff check .
	$(PY) -m ruff format --check .

ci: lint test         ## what CI runs, plus: the committed report must match the metrics
	$(PY) -m p2p.report
	git diff --exit-code -- analysis

app:                ## start the first dashboard (Streamlit) on http://localhost:8501
	streamlit run app/streamlit_app.py

pack:               ## items and sample files for the web app, from data/warehouse.duckdb
	$(PY) -m p2p.cli web

web:                ## web app on http://localhost:5173, needs Node 22.18 or newer
	cd web && npm ci && npm run dev

web-test:           ## web app: types, unit tests, build and browser tests
	cd web && npm ci && npm test && npm run build && npx playwright install chromium && npm run e2e

mcp:                ## MCP server (stdio): read-only KPI tools for AI assistants (ADR 0008)
	$(PY) app/mcp_server.py

docs:               ## dbt docs with lineage graph on http://localhost:8080
	cd dbt && P2P_DUCKDB=../data/warehouse.duckdb dbt docs generate --profiles-dir . && dbt docs serve --profiles-dir .

clean:
	rm -rf data/processed data/demo data/warehouse.duckdb dbt/target dbt/logs
