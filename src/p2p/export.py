"""Export results from the DuckDB warehouse.

* ``reports/metrics.json``  - every headline number, so the README never contains a
  number typed by hand. ``tests/test_readme_numbers.py`` checks the README against it.
* ``reports/app_data/*.parquet`` - small pre-aggregated tables for the Streamlit app
  (a few thousand rows in total, no event-level data).
* ``data/powerbi/*.parquet`` (with ``--powerbi``) - the star schema for Power BI Desktop.
"""

from __future__ import annotations

import json
import math
import sys
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

import duckdb

from p2p.paths import data_dir, reports_dir, warehouse_path

APP_TABLES = {
    "kpi_overview": "select * from kpi_overview",
    "kpi_by_flow": "select * from kpi_by_flow order by n_items desc",
    "kpi_by_spend_area": "select * from kpi_by_spend_area order by n_items desc",
    "kpi_monthly": "select * from kpi_monthly order by po_month",
    "kpi_variants": "select * from kpi_variants where variant_rank <= 50 order by variant_rank",
    "kpi_sod": "select * from kpi_sod order by rule_id",
    "kpi_rework": "select * from kpi_rework order by n_items desc",
    "kpi_cycle_time_hist": "select * from kpi_cycle_time_hist order by flow, days_bin",
    "kpi_dfg": "select * from kpi_dfg order by n_transitions desc, from_activity, to_activity",
    "kpi_top_vendors": "select * from kpi_by_vendor order by n_items desc, vendor_id limit 200",
    "kpi_vendor_pareto": "select * from kpi_vendor_pareto order by value_rank",
    "kpi_spend_cube": "select * from kpi_spend_cube order by value_units desc",
    "vendor_risk": "select * from vendor_risk order by risk_rank",
    "kpi_cube": "select * from kpi_cube order by flow, spend_area, po_month",
    "kpi_cube_cycle_days": (
        "select * from kpi_cube_cycle_days order by flow, spend_area, po_month, day"
    ),
}

POWERBI_TABLES = [
    "fct_items",
    "fct_events",
    "dim_vendor",
    "dim_company",
    "activity_catalog",
    "sod_rules",
    "sod_conflicts",
    "kpi_vendor_pareto",
    "kpi_variants",
    "vendor_risk",
]

DATASET = {
    "name": "BPI Challenge 2019",
    "author": "Boudewijn van Dongen",
    "publisher": "4TU.ResearchData",
    "year": 2019,
    "doi": "10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1",
    "licence": "CC BY 4.0",
}


def _clean(value):
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return None
    if isinstance(value, Decimal):
        return float(value)
    return value


def _one(con: duckdb.DuckDBPyConnection, sql: str) -> dict:
    """Run a query that returns one row and give it back as a plain dict."""
    rows = _rows(con, sql)
    return rows[0] if rows else {}


def _rows(con: duckdb.DuckDBPyConnection, sql: str) -> list[dict]:
    cur = con.execute(sql)
    cols = [d[0] for d in cur.description]
    return [{c: _clean(v) for c, v in zip(cols, row, strict=True)} for row in cur.fetchall()]


def build_metrics(con: duckdb.DuckDBPyConnection) -> dict:
    o = _one(con, "select * from kpi_overview")
    variants = _one(
        con,
        "select count(*) as n_variants,"
        " count(*) filter (where cumulative_share <= 0.8) + 1 as variants_for_80pct,"
        " max(share_of_items) filter (where variant_rank = 1) as top_variant_share,"
        " max(cumulative_share) filter (where variant_rank = 2) as top2_variant_share"
        " from kpi_variants",
    )
    sod = _rows(con, "select rule_id, n_items, n_people, value_units from kpi_sod order by rule_id")
    rework = _rows(
        con,
        "select activity, n_items, median_days_po_to_payment from kpi_rework"
        " order by n_items desc limit 5",
    )
    by_flow = _rows(
        con,
        "select flow, n_items, n_completed, clean_rate, invoice_before_po_rate,"
        " n_invoice_before_po, median_days_po_to_payment from kpi_by_flow order by n_items desc",
    )
    top_sod_person = _one(
        con,
        "select person, rule_id, count(*) as n_items from sod_conflicts where in_scope"
        " group by all order by n_items desc limit 1",
    )

    sod_people = _one(
        con, "select count(distinct person) as n_people from sod_conflicts where in_scope"
    )["n_people"]
    sod_top_by_rule = _rows(
        con,
        "select * from (select rule_id, person, count(*) as n_items from sod_conflicts"
        " where in_scope group by rule_id, person)"
        " qualify row_number() over (partition by rule_id order by n_items desc, person) = 1"
        " order by rule_id",
    )
    vendors = _one(
        con,
        "with r as (select vendor_id, n_items, n_invoice_before_po,"
        " row_number() over (order by n_invoice_before_po desc, vendor_id) as rk"
        " from kpi_by_vendor)"
        " select any_value(vendor_id) filter (where rk = 1) as top_vendor,"
        " max(n_invoice_before_po) filter (where rk = 1) as top_vendor_n_invoice_before_po,"
        " max(n_items) filter (where rk = 1) as top_vendor_n_items,"
        " sum(n_invoice_before_po) filter (where rk <= 1) / nullif(sum(n_invoice_before_po), 0)"
        "   as top_vendor_share,"
        " sum(n_invoice_before_po) filter (where rk <= 3) / nullif(sum(n_invoice_before_po), 0)"
        "   as top3_vendor_share,"
        " sum(n_invoice_before_po) filter (where rk <= 5) / nullif(sum(n_invoice_before_po), 0)"
        "   as top5_vendor_share,"
        " sum(n_invoice_before_po) filter (where rk <= 10) / nullif(sum(n_invoice_before_po), 0)"
        "   as top10_vendor_share,"
        " sum(n_invoice_before_po) filter (where rk <= 25) / nullif(sum(n_invoice_before_po), 0)"
        "   as top25_vendor_share"
        " from r",
    )
    blocks = _rows(
        con,
        "select flow, avg((n_payment_block_releases > 0)::int) as blocked_share,"
        " median(days_invoice_to_payment) filter (where n_payment_block_releases > 0)"
        "   as median_days_invoice_to_payment_blocked,"
        " median(days_invoice_to_payment) filter (where n_payment_block_releases = 0)"
        "   as median_days_invoice_to_payment_unblocked"
        " from fct_items where in_scope and is_completed and needs_goods_receipt"
        " group by flow order by flow",
    )
    pareto = _one(
        con,
        "select count(*) as n_vendors,"
        " count(*) filter (where abc_class = 'A') as n_class_a,"
        " count(*) filter (where abc_class = 'B') as n_class_b,"
        " count(*) filter (where abc_class = 'C') as n_class_c,"
        " max(cumulative_share) filter (where value_rank = 10) as top10_value_share,"
        " sum(value_share) filter (where abc_class = 'A') as class_a_value_share"
        " from kpi_vendor_pareto",
    )
    spend_class = _rows(
        con,
        "select spend_class, sum(value_units) / (select sum(value_units) from kpi_spend_cube)"
        " as value_share, sum(n_items) as n_items from kpi_spend_cube"
        " group by spend_class order by value_share desc",
    )
    risk = _one(
        con,
        "select count(*) as n_scored_vendors,"
        " any_value(vendor_id) filter (where risk_rank = 1) as top_vendor,"
        " max(risk_score) as top_score from vendor_risk",
    )
    return {
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "dataset": DATASET,
        "overview": o,
        "derived": {
            "invoice_before_po_value_share": _clean(
                o["invoice_before_po_value_units"] / o["value_units"] if o["value_units"] else None
            ),
            "rework_extra_median_days": _clean(
                o["median_days_po_to_payment_rework"] - o["median_days_po_to_payment_no_rework"]
                if o["median_days_po_to_payment_rework"] is not None
                and o["median_days_po_to_payment_no_rework"] is not None
                else None
            ),
            "sod_item_share": _clean(o["n_sod_conflict_items"] / o["n_items"]),
        },
        "variants": variants,
        "by_flow": by_flow,
        "sod_rules": sod,
        "top_sod_person": top_sod_person,
        "n_sod_people": sod_people,
        "sod_top_person_by_rule": sod_top_by_rule,
        "top_rework": rework,
        "invoice_before_po_vendors": vendors,
        "payment_blocks": blocks,
        "vendor_pareto": pareto,
        "spend_by_class": spend_class,
        "vendor_risk": risk,
    }


def export(db: Path | None = None, out: Path | None = None, powerbi: bool = False) -> dict:
    db = db or warehouse_path()
    out = out or reports_dir()
    app_dir = out / "app_data"
    app_dir.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect(str(db), read_only=True)
    try:
        for name, sql in APP_TABLES.items():
            con.sql(sql).write_parquet(str(app_dir / f"{name}.parquet"), compression="zstd")
        metrics = build_metrics(con)
        (out / "metrics.json").write_text(json.dumps(metrics, indent=2, default=str) + "\n")
        if powerbi:
            pbi = data_dir() / "powerbi"
            pbi.mkdir(parents=True, exist_ok=True)
            for table in POWERBI_TABLES:
                con.sql(f"select * from {table}").write_parquet(str(pbi / f"{table}.parquet"))
                con.sql(f"select * from {table}").write_csv(str(pbi / f"{table}.csv"))
    finally:
        con.close()
    return metrics


if __name__ == "__main__":
    m = export(powerbi="--powerbi" in sys.argv)
    print(json.dumps(m["overview"], indent=2, default=str))
