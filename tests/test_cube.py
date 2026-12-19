"""The dashboard recomputes KPIs from an additive cube. Unfiltered, the cube must give
exactly the numbers in kpi_overview; filtered, it must equal the same SQL run on a subset."""

import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))
import dashboard_data as dd  # noqa: E402


@pytest.fixture
def cube(pipeline):
    base = pipeline["reports"] / "app_data"
    return pd.read_parquet(base / "kpi_cube.parquet"), pd.read_parquet(
        base / "kpi_cube_cycle_days.parquet"
    )


def test_cube_adds_up_to_overview(cube, overview):
    k = dd.kpis(*cube)
    for key in (
        "n_items",
        "n_completed",
        "n_invoice_before_po",
        "n_rework",
        "n_sod_conflict_items",
    ):
        assert k[key] == overview[key], key
    for key in (
        "clean_rate",
        "invoice_before_po_rate",
        "paid_before_goods_receipt_rate",
        "rework_rate",
    ):
        assert k[key] == pytest.approx(overview[key]), key


def test_filtered_cube_matches_sql(cube, db):
    f = dd.Filters(flows=("3-way, invoice after GR",))
    k = dd.kpis(dd.apply(cube[0], f), dd.apply(cube[1], f))
    n, clean = db.execute(
        "select count(*), avg(is_clean::int) filter (where is_completed) from fct_items"
        " where in_scope and flow = '3-way, invoice after GR'"
    ).fetchone()
    assert k["n_items"] == n == 6  # C01 C02 C05 C06 C07 C11
    assert k["clean_rate"] == pytest.approx(clean)


def test_binned_median_is_close():
    days = pd.DataFrame({"day": [5, 9, 10, 14, 15, 20, 30, 40], "n_items": [1] * 8})
    # Exact median 14.5; the binned estimate interpolates inside the 14-day bin.
    assert dd.weighted_median(days) == pytest.approx(14.5, abs=1)
    assert dd.weighted_median(days.iloc[0:0]) is None
