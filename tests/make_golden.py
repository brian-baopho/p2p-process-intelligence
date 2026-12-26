"""Reference answers for the web app's tests, computed by the Python side.

``python tests/make_golden.py`` rewrites them; ``tests/test_web_contract.py`` fails when the
committed files no longer match, so the code in the browser is always tested against current
results.

- ``real.json``: KPIs for 27 combinations of filters on the real results in ``reports/``.
- ``fixture.json``: what dbt counts in the 11-item fixture log. The browser reads the same XES
  file, as if a visitor had dropped it, and must arrive at the same numbers.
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

GOLDEN = ROOT / "web" / "tests" / "golden"
COUNTS = [
    "n_items",
    "n_completed",
    "n_clean",
    "n_invoice_before_po",
    "n_paid_before_goods_receipt",
    "n_rework",
    "n_sod_conflict_items",
]


def real() -> dict:
    reports = str(ROOT / "reports")
    cube = core.read_table("kpi_cube", reports)
    days = core.read_table("kpi_cube_cycle_days", reports)
    flows = [(), ("3-way, invoice after GR",), ("2-way", "Consignment")]
    areas = [(), ("Packaging",), ("Trading & End Products", "Sales")]
    months = [None, ("2018-02", "2018-06"), ("2018-11", "2019-01")]
    slices = []
    for f, a, m in product(flows, areas, months):
        window = tuple(pd.Timestamp(x + "-01") for x in m) if m else None
        flt = core.Filters(f, a, window)
        maturity = core.month_maturity(core.apply(cube, flt.without_months()))
        slices.append(
            {
                "flows": list(f),
                "areas": list(a),
                "months": list(m) if m else None,
                "kpis": core.kpis(core.apply(cube, flt), core.apply(days, flt)),
                "open": [
                    x.strftime("%Y-%m") for x in maturity.loc[maturity["is_open"], "po_month"]
                ],
            }
        )
    return {"slices": slices}


def fixture(reports: Path) -> dict:
    def table(name: str) -> pd.DataFrame:
        return pd.read_parquet(reports / "app_data" / f"{name}.parquet")

    def rows(df: pd.DataFrame) -> list[dict]:
        return json.loads(df.to_json(orient="records"))

    days = table("kpi_cube_cycle_days")
    return {
        "flows": rows(table("kpi_cube").groupby("flow", as_index=False)[COUNTS].sum()),
        "days": sorted(int(d) for d in days["day"].repeat(days["n_items"])),
        "variants": rows(table("kpi_variants")[["variant", "n_items"]]),
        "follows": rows(table("kpi_dfg")[["from_activity", "to_activity", "n_transitions"]]),
    }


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
