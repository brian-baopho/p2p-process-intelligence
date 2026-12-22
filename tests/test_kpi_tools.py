"""The AI tools must give the same numbers as the dashboard and never leak item-level data."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))
import kpi_core as core  # noqa: E402
import kpi_tools as tools  # noqa: E402

# Keys that would mean money amounts or single items reached an assistant.
FORBIDDEN_KEYS = {"value_units", "case_id", "item_id", "purchase_order", "user", "person"}


@pytest.fixture(autouse=True)
def fixture_reports(pipeline, monkeypatch):
    monkeypatch.setenv("P2P_REPORTS_DIR", str(pipeline["reports"]))


def _keys(obj) -> set[str]:
    if isinstance(obj, dict):
        return set(obj) | set().union(*(_keys(v) for v in obj.values()))
    if isinstance(obj, list):
        return set().union(*(_keys(v) for v in obj)) if obj else set()
    return set()


def _sample_calls() -> list[dict]:
    dims = tools.list_dimensions()
    return [
        dims,
        tools.get_kpis(),
        tools.get_kpis(flows=dims["flows"][:1], settled_only=True),
        *(tools.issue_drivers(issue) for issue in core.ISSUES),
        tools.month_trend(),
        tools.list_findings(),
        tools.vendor_watchlist(),
        tools.framework_what_if(10, 0.8),
        tools.top_paths(),
        tools.sod_rules(),
        tools.slowest_handovers(),
    ]


def test_unfiltered_kpis_match_the_exported_metrics(pipeline):
    o = pipeline["metrics"]["overview"]
    k = tools.get_kpis()
    assert k["n_items"] == o["n_items"]
    assert k["n_paid_items"] == o["n_completed"]
    assert k["straight_through_rate"] == round(o["clean_rate"], 4)
    assert k["rework_rate"] == round(o["rework_rate"], 4)
    assert k["median_days_order_to_payment"] == round(o["median_days_po_to_payment"], 1)


def test_filtered_kpis_are_sums_over_the_cube():
    flow = tools.list_dimensions()["flows"][0]
    cube = core.read_table("kpi_cube", str(core.reports_dir()))
    part = cube[cube["flow"] == flow]
    k = tools.get_kpis(flows=[flow])
    assert k["n_items"] == int(part["n_items"].sum())
    assert k["filters"]["flows"] == [flow]


def test_unknown_values_are_rejected_with_the_allowed_list():
    with pytest.raises(ValueError, match="allowed"):
        tools.get_kpis(flows=["no such flow"])
    with pytest.raises(ValueError, match="allowed"):
        tools.issue_drivers("no such issue")
    with pytest.raises(ValueError):
        tools.get_kpis(month_from="2030-01")
    with pytest.raises(ValueError):
        tools.framework_what_if(7, 0.5)


def test_drivers_list_only_positive_excess():
    for issue in core.ISSUES:
        out = tools.issue_drivers(issue, by="spend_area", settled_only=False)
        assert all(s["excess_cases"] > 0 for s in out["segments"])
        assert sum(s["share_of_all_excess"] for s in out["segments"]) <= 1 + 1e-6


def test_open_months_get_no_rates():
    for m in tools.month_trend()["months"]:
        if m["is_open"]:
            assert m["straight_through_rate"] is None and m["rework_rate"] is None


def test_what_if_matches_the_core_arithmetic(pipeline):
    s = core.framework_scenario(pipeline["metrics"], 10, 0.8)
    out = tools.framework_what_if(10, 0.8)
    assert out["items_avoided"] == round(s["items_avoided"])
    assert out["rate_after"] == round(s["rate_after"], 4)


def test_no_tool_returns_amounts_or_items():
    for out in _sample_calls():
        assert not (_keys(out) & FORBIDDEN_KEYS), _keys(out) & FORBIDDEN_KEYS
        json.dumps(out)  # plain JSON, nothing a client cannot read


def test_every_tool_explains_itself():
    for fn in tools.TOOLS:
        assert fn.__doc__ and len(fn.__doc__.strip()) > 40, fn.__name__


def test_mcp_server_offers_the_same_read_only_tools():
    pytest.importorskip("mcp")
    import mcp_server

    server = mcp_server.build()

    async def run():
        listed = await server.list_tools()
        result = await server.call_tool("framework_what_if", {"n_vendors": 10, "adoption": 0.8})
        return listed, result

    listed, result = asyncio.run(run())
    assert [t.name for t in listed] == [fn.__name__ for fn in tools.TOOLS]
    assert all(t.annotations.read_only_hint for t in listed)
    assert json.loads(result.content[0].text) == tools.framework_what_if(10, 0.8)
