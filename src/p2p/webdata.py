"""Pack the exported results into one JSON file for the web app.

``web/src/data/p2p.json`` holds the same small aggregates the Streamlit app reads, nothing
more: no events, no items. The cube and the day bins are stored by column with short lookup
lists, which keeps the file small enough to load with the page.

``tests/test_web_contract.py`` fails if the committed file no longer matches ``reports/``.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

import pandas as pd
import yaml

from p2p.paths import ROOT, reports_dir

WEB_DATA = ROOT / "web" / "src" / "data" / "p2p.json"

CUBE_COLUMNS = [
    "n_items",
    "value_units",
    "n_invoiced_items",
    "n_completed",
    "n_clean",
    "n_invoice_before_po",
    "invoice_before_po_value_units",
    "n_paid_3way",
    "n_paid_before_goods_receipt",
    "n_rework",
    "n_sod_conflict_items",
]
VARIANT_COLUMNS = [
    "variant_rank",
    "variant",
    "n_items",
    "share_of_items",
    "cumulative_share",
    "clean_rate",
    "avg_days_po_to_payment",
]
RISK_COLUMNS = [
    "vendor_id",
    "risk_rank",
    "risk_score",
    "n_items",
    "n_invoiced_items",
    "after_the_fact_rate",
    "rework_rate",
    "payment_block_rate",
    "after_the_fact_scaled",
    "rework_scaled",
    "payment_block_scaled",
]


def _records(df: pd.DataFrame, columns: list[str]) -> list[dict]:
    """Rows as plain dicts, with None for missing values and whole numbers as int."""
    return json.loads(df[columns].to_json(orient="records", double_precision=15))


def _numbers(series: pd.Series) -> list:
    return [int(x) if float(x).is_integer() else float(x) for x in series]


def _packed(df: pd.DataFrame, dims: dict[str, list[str]], measures: list[str]) -> dict:
    """Columns instead of rows; each dimension becomes an index into its lookup list."""
    out: dict[str, list] = {}
    for name, values in dims.items():
        where = {v: i for i, v in enumerate(values)}
        out[name] = [where[v] for v in df[name]]
    for m in measures:
        out[m] = _numbers(df[m])
    return out


def build(
    reports: Path | None = None,
    vendor_min_items: int | None = None,
    name: str = "BPI Challenge 2019",
) -> dict:
    """The bundle for one reports folder. Same shape as the browser engine produces."""
    reports = reports or reports_dir()
    table = {p.stem: pd.read_parquet(p) for p in (reports / "app_data").glob("*.parquet")}
    metrics = json.loads((reports / "metrics.json").read_text())
    # When the file was written says nothing about the data and would change on every run.
    metrics.pop("generated_at", None)

    cube, days = table["kpi_cube"].copy(), table["kpi_cube_cycle_days"].copy()
    for df in (cube, days):
        df["month"] = pd.to_datetime(df["po_month"]).dt.strftime("%Y-%m")
    dims = {
        "flow": sorted(cube["flow"].unique()),
        "spend_area": sorted(cube["spend_area"].unique()),
        "month": sorted(cube["month"].unique()),
    }
    with (ROOT / "dbt" / "seeds" / "activity_catalog.csv").open(newline="") as fh:
        catalog = {
            r["activity"]: {"stage": r["stage"], "rework": r["is_rework"] == "true"}
            for r in csv.DictReader(fh)
        }
    dbt_vars = yaml.safe_load((ROOT / "dbt" / "dbt_project.yml").read_text())["vars"]
    pareto = table["kpi_vendor_pareto"].sort_values("value_rank")
    return {
        "name": name,
        "dims": dims,
        "cube": _packed(cube, dims, CUBE_COLUMNS),
        "days": _packed(days, dims, ["day", "n_items"]),
        "dfg": _records(
            table["kpi_dfg"],
            ["from_activity", "to_activity", "n_transitions", "n_items", "median_hours"],
        ),
        "variants": _records(table["kpi_variants"], VARIANT_COLUMNS),
        "sod": _records(table["kpi_sod"], ["rule_id", "n_items", "n_people", "value_units"]),
        "rework": _records(
            table["kpi_rework"], ["activity", "n_items", "median_days_po_to_payment"]
        ),
        "risk": _records(table["vendor_risk"].sort_values("risk_rank"), RISK_COLUMNS),
        "pareto": {
            "cumulative_share": [round(float(x), 6) for x in pareto["cumulative_share"]],
            "abc_class": "".join(pareto["abc_class"]),
        },
        "settings": {
            "vendor_min_items": vendor_min_items or int(dbt_vars["vendor_min_items"]),
            "weights": {
                "after_the_fact": float(dbt_vars["risk_weight_after_the_fact"]),
                "rework": float(dbt_vars["risk_weight_rework"]),
                "payment_block": float(dbt_vars["risk_weight_payment_block"]),
            },
        },
        "catalog": catalog,
        "metrics": metrics,
    }


def dumps(bundle: dict) -> str:
    return json.dumps(bundle, separators=(",", ":"), ensure_ascii=False) + "\n"


def write(path: Path | None = None) -> Path:
    path = path or WEB_DATA
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(dumps(build()), encoding="utf-8")
    return path


if __name__ == "__main__":
    out = write()
    print(f"Wrote {out.relative_to(ROOT)} ({out.stat().st_size / 1024:.0f} KB)")
