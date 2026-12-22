"""Reference answers for the web app's tests, computed by the Python side.

``python tests/make_golden.py`` rewrites them; ``tests/test_web_contract.py`` fails when the
committed files no longer match, so the browser code is always tested against current results.

- ``real.json``: KPIs for many filter combinations, drivers, findings, what-if and tool answers
  on the real results in ``reports/``.
- ``fixture.json``: the whole bundle dbt produces for the 11-item fixture log. The browser
  engine must rebuild it from the same XES file.
"""

from __future__ import annotations

import json
import sys
from itertools import product
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app"))

import pandas as pd  # noqa: E402

import kpi_core as core  # noqa: E402
import kpi_tools as tools  # noqa: E402
import signals  # noqa: E402
from p2p import webdata  # noqa: E402

GOLDEN = ROOT / "web" / "tests" / "golden"


def real() -> dict:
    reports = str(ROOT / "reports")
    cube, days = (
        core.read_table("kpi_cube", reports),
        core.read_table("kpi_cube_cycle_days", reports),
    )
    metrics, risk = core.read_metrics(reports), core.read_table("vendor_risk", reports)
    flows = [(), ("3-way, invoice after GR",), ("2-way", "Consignment")]
    areas = [(), ("Packaging",), ("Trading & End Products", "Sales")]
    months = [None, ("2018-02", "2018-06"), ("2018-11", "2019-01")]
    slices = []
    for f, a, m in product(flows, areas, months):
        window = tuple(pd.Timestamp(x + "-01") for x in m) if m else None
        flt = core.Filters(f, a, window)
        maturity = core.month_maturity(core.apply(cube, flt.without_months()))
        span = core.settled_range(maturity)
        slices.append(
            {
                "flows": list(f),
                "areas": list(a),
                "months": list(m) if m else None,
                "kpis": core.kpis(core.apply(cube, flt), core.apply(days, flt)),
                "open": [
                    x.strftime("%Y-%m") for x in maturity.loc[maturity["is_open"], "po_month"]
                ],
                "settled": [x.strftime("%Y-%m") for x in span] if span else None,
            }
        )
    drivers = {}
    for issue in core.ISSUES:
        g = core.excess_by(cube, issue, ["spend_area", "flow"]).head(12)
        g = g[g["excess"] > 0]
        drivers[issue] = [
            [r.spend_area, r.flow, int(r.observed), int(r.base), float(r.excess)]
            for r in g.itertuples()
        ]
    settled = signals.settled_cube(cube)
    area = core.apply(settled, core.Filters(spend_areas=("Sales", "Logistics")))
    return {
        "slices": slices,
        "drivers": drivers,
        "findings": signals.find(settled, risk, metrics),
        "findings_filtered": signals.find(area, None, None),
        "scenarios": [
            core.framework_scenario(metrics, n, a)
            for n, a in product(core.FRAMEWORK_STEPS, (0.0, 0.5, 1.0))
        ],
        "tools": {
            "get_kpis": tools.get_kpis(),
            "get_kpis_settled": tools.get_kpis(spend_areas=["Packaging"], settled_only=True),
            "issue_drivers": tools.issue_drivers("rework", by="spend_area"),
            "month_trend": tools.month_trend(),
            "vendor_watchlist": tools.vendor_watchlist(3),
            "vendor_profile": tools.vendor_profile("vendorID_0550"),
            "framework_what_if": tools.framework_what_if(5, 0.6),
            "top_paths": tools.top_paths(3),
            "sod_rules": tools.sod_rules(),
            "slowest_handovers": tools.slowest_handovers(),
            "list_findings": tools.list_findings(limit=5),
            "list_dimensions": tools.list_dimensions(),
        },
    }


def fixture(reports: Path) -> dict:
    return webdata.build(reports, vendor_min_items=1, name="mini_bpic2019.xes")


def dumps(data: dict) -> str:
    return json.dumps(data, indent=1, ensure_ascii=False) + "\n"


def main() -> None:
    import tempfile

    from p2p import export, ingest
    from p2p.cli import FIXTURE, FIXTURE_VARS, run_dbt

    GOLDEN.mkdir(parents=True, exist_ok=True)
    (GOLDEN / "real.json").write_text(dumps(real()), encoding="utf-8")
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        ingest.ingest(FIXTURE, work / "processed")
        run_dbt(work / "processed", work / "warehouse.duckdb", dbt_vars=FIXTURE_VARS)
        export.export(db=work / "warehouse.duckdb", out=work / "reports")
        (GOLDEN / "fixture.json").write_text(dumps(fixture(work / "reports")), encoding="utf-8")


if __name__ == "__main__":
    main()
