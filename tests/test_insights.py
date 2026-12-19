"""Hand-worked checks for the decision features: open months, drivers, what-if, score parts.

Each expected value below was worked out on paper first (see the comments), as for the KPIs.
"""

import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))
import kpi_core as core  # noqa: E402


def _months(paid: list[float]) -> pd.DataFrame:
    """A cube with one row per month, 100 payable items each, `paid` share of them paid."""
    return pd.DataFrame(
        {
            "po_month": pd.date_range("2018-01-01", periods=len(paid), freq="MS"),
            "n_items": 100,
            "n_invoiced_items": 100,
            "n_completed": [round(p * 100) for p in paid],
        }
    )


def test_open_months_are_the_late_ones():
    # Paid shares 92, 90, 91, 70, 10 %. Median month = 90 %; threshold 0.9 x 90 % = 81 %.
    # So April (70 %) and May (10 %) are open; January to March are settled.
    m = core.month_maturity(_months([0.92, 0.90, 0.91, 0.70, 0.10]))
    assert m["is_open"].tolist() == [False, False, False, True, True]
    assert core.settled_range(m) == (pd.Timestamp("2018-01-01"), pd.Timestamp("2018-03-01"))


def test_months_with_nothing_to_pay_are_not_called_open():
    cube = _months([0.9, 0.9]).assign(n_invoiced_items=0, n_completed=0)
    assert not core.month_maturity(cube)["is_open"].any()


def test_excess_shows_where_extra_cases_come_from():
    # A: 10 of 100 items reworked; B: 10 of 300. Overall 20 / 400 = 5 %.
    # Expected A = 100 x 5 % = 5, so excess +5; expected B = 15, so excess -5. Sum is zero.
    cube = pd.DataFrame(
        {
            "spend_area": ["A", "B"],
            "n_items": [100, 300],
            "n_rework": [10, 10],
            "n_completed": [0, 0],
            "n_clean": [0, 0],
        }
    )
    g = core.excess_by(cube, "rework", "spend_area").set_index("spend_area")
    assert g.loc["A", "excess"] == pytest.approx(5)
    assert g.loc["B", "excess"] == pytest.approx(-5)
    assert g["excess"].sum() == pytest.approx(0)
    assert g.loc["A", "rate"] == pytest.approx(0.10)


def test_excess_on_the_fixture_cube_adds_up_to_zero(pipeline):
    cube = pd.read_parquet(pipeline["reports"] / "app_data" / "kpi_cube.parquet")
    for issue in core.ISSUES:
        g = core.excess_by(cube, issue, ["flow", "spend_area"])
        assert g["excess"].sum() == pytest.approx(0, abs=1e-9), issue


def test_framework_scenario_arithmetic():
    # 1,000 invoice-before-order items, 60 % of them at the top ten vendors, half moved to
    # framework orders: 1,000 x 0.6 x 0.5 = 300 avoided, 700 left. With 50,000 invoiced items
    # the rate falls from 2.0 % to 1.4 %.
    m = {
        "invoice_before_po_vendors": {"top10_vendor_share": 0.6},
        "overview": {"n_invoice_before_po": 1000, "n_invoiced_items": 50_000},
    }
    s = core.framework_scenario(m, 10, 0.5)
    assert s["items_avoided"] == pytest.approx(300)
    assert s["items_after"] == pytest.approx(700)
    assert s["rate_today"] == pytest.approx(0.02)
    assert s["rate_after"] == pytest.approx(0.014)
    with pytest.raises(ValueError):
        core.framework_scenario(m, 7, 0.5)


def test_framework_scenario_on_real_metrics():
    m = core.read_metrics(str(Path(__file__).resolve().parents[1] / "reports"))
    full = core.framework_scenario(m, 10, 1.0)
    assert full["items_avoided"] == pytest.approx(
        m["overview"]["n_invoice_before_po"] * m["invoice_before_po_vendors"]["top10_vendor_share"]
    )
    assert core.framework_scenario(m, 10, 0.0)["items_avoided"] == 0


def test_risk_breakdown_adds_up_to_the_score():
    # Scaled signals 1, 0.5, 0 with weights 50/30/20 give 50 + 15 + 0 = 65 points.
    row = pd.Series({"after_the_fact_scaled": 1.0, "rework_scaled": 0.5, "payment_block_scaled": 0})
    parts = core.risk_breakdown(row, {"after_the_fact": 50, "rework": 30, "payment_block": 20})
    assert parts == {"after_the_fact": 50, "rework": 15, "payment_block": 0}


def test_breakdown_matches_the_scores_in_the_watchlist():
    risk = pd.read_parquet(
        Path(__file__).resolve().parents[1] / "reports" / "app_data" / "vendor_risk.parquet"
    )
    weights = core.risk_settings()
    total = risk.apply(lambda r: sum(core.risk_breakdown(r, weights).values()), axis=1)
    # The score is rounded to one decimal in SQL, so the parts may differ by up to 0.05.
    assert (total - risk["risk_score"]).abs().max() <= 0.05 + 1e-9


def test_settings_and_catalogue_come_from_the_dbt_project():
    w = core.risk_settings()
    assert w["after_the_fact"] + w["rework"] + w["payment_block"] == 100
    cat = core.activity_catalog()
    assert len(cat) >= 42  # every activity in the log, plus catalogue rows it may not use
    assert cat["Change Quantity"] == {"stage": "order", "is_rework": True}
    assert core.variant_steps("A > B > C") == ["A", "B", "C"]
