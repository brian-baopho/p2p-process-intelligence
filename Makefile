# One command per step. `make all` rebuilds every number from the raw log.
PY ?= python

.PHONY: install data ingest model export powerbi all demo test lint app docs clean

install:            ## install the project and dev tools
	$(PY) -m pip install -e ".[dev]"

data:               ## download the BPI Challenge 2019 log from 4TU (~730 MB, checksum verified)
	$(PY) -m p2p.cli download

ingest:             ## XES -> data/processed/{items,events}.parquet
	$(PY) -m p2p.cli ingest

model:              ## dbt: build the warehouse and run all data tests
	$(PY) -m p2p.cli build

export:             ## reports/metrics.json + small tables for the app
	$(PY) -m p2p.cli export

powerbi:            ## also write the star schema for Power BI to data/powerbi/
	$(PY) -m p2p.cli export --powerbi

all: data ingest model export   ## everything, from download to metrics

demo:               ## run the whole pipeline on the 11-item test fixture (no download)
	$(PY) -m p2p.cli demo

test:               ## pytest (runs the pipeline on the fixture) + lint
	$(PY) -m pytest
	$(PY) -m ruff check .
	$(PY) -m ruff format --check .

lint:
	$(PY) -m ruff check .

app:                ## start the dashboard on http://localhost:8501
	streamlit run app/streamlit_app.py

docs:               ## dbt docs with lineage graph on http://localhost:8080
	cd dbt && P2P_DUCKDB=../data/warehouse.duckdb dbt docs generate --profiles-dir . && dbt docs serve --profiles-dir .

clean:
	rm -rf data/processed data/demo data/warehouse.duckdb dbt/target dbt/logs
