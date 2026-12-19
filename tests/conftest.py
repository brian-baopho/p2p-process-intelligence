"""Shared fixtures. The whole pipeline (XES -> Parquet -> dbt -> export) runs once per
test session on the hand-made fixture log, in a temporary folder."""

from __future__ import annotations

import json
from pathlib import Path

import duckdb
import pytest

from p2p import export, ingest
from p2p.cli import FIXTURE, FIXTURE_VARS, run_dbt


@pytest.fixture(scope="session")
def pipeline(tmp_path_factory) -> dict:
    work = tmp_path_factory.mktemp("pipeline")
    processed = work / "processed"
    warehouse = work / "warehouse.duckdb"
    reports = work / "reports"
    profile = ingest.ingest(FIXTURE, processed)
    run_dbt(processed, warehouse, dbt_vars=FIXTURE_VARS)
    metrics = export.export(db=warehouse, out=reports)
    return {
        "processed": processed,
        "warehouse": warehouse,
        "reports": reports,
        "profile": profile,
        "metrics": metrics,
    }


@pytest.fixture(scope="session")
def db(pipeline):
    con = duckdb.connect(str(pipeline["warehouse"]), read_only=True)
    yield con
    con.close()


@pytest.fixture(scope="session")
def overview(pipeline) -> dict:
    return pipeline["metrics"]["overview"]


def item(db, case: str) -> dict:
    """Return one fct_items row for a fixture scenario, found by its 'Scenario Cxx' label."""
    cur = db.execute("select * from fct_items where sub_spend_area = ?", [f"Scenario {case}"])
    cols = [d[0] for d in cur.description]
    row = cur.fetchone()
    assert row is not None, case
    return dict(zip(cols, row, strict=True))


@pytest.fixture
def get_item(db):
    return lambda case: item(db, case)


def read_json(path: Path) -> dict:
    return json.loads(path.read_text())
