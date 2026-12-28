"""The data of the Power BI report: ``powerbi/data/*.parquet``.

The report in ``powerbi/`` is a Power BI project (text files). It loads these tables from GitHub,
so it opens on any Windows computer without a database. Tables and columns have the names of the
warehouse, so the DAX that the app shows next to every number runs in this model too.

Only items that count (``in_scope``) are in it. No table names a person.
"""

from __future__ import annotations

import json
import re
import zipfile
from pathlib import Path

import duckdb

from p2p.paths import ROOT

FOLDER = Path("powerbi") / "data"

TABLES = {
    # One row per item. What is wrong with it was decided in dbt.
    "fct_items": """
        select case_id, company_id, vendor_id, spend_area, flow, item_type, document_type,
            variant_id,
            po_month, po_created_at, first_vendor_invoice_at, first_invoice_booked_at,
            first_goods_receipt_at, first_cleared_at,
            days_po_to_first_payment, days_invoice_to_payment, item_value_units,
            in_scope, expects_invoice, needs_goods_receipt, is_completed, is_clean,
            has_rework, invoice_before_po, has_sod_conflict, paid_before_goods_receipt,
            has_rework or invoice_before_po or has_sod_conflict or paid_before_goods_receipt
                as has_problem,
            n_payment_block_releases > 0 as was_blocked
        from fct_items where in_scope order by case_id""",
    # One row per step of an item, in order.
    "fct_events": """
        select e.case_id, e.event_seq::int as event_seq, e.activity, e.is_rework
        from fct_events e join fct_items i using (case_id)
        where i.in_scope order by e.case_id, e.event_seq""",
    "sod_conflicts": """
        select distinct case_id, rule_id from sod_conflicts
        where in_scope order by case_id, rule_id""",
    "dim_vendor": """
        select vendor_id, 'Vendor ' || right(vendor_id, 4) as vendor
        from dim_vendor order by vendor_id""",
    "kpi_vendor_pareto": """
        select vendor_id, value_rank::int as value_rank, cumulative_share, abc_class
        from kpi_vendor_pareto order by value_rank""",
    "dim_company": "select company_id from dim_company order by company_id",
    "dim_spend_area": """
        select distinct spend_area,
            case when spend_area = '' then 'No spend area' else spend_area end as area
        from fct_items where in_scope order by area""",
    "dim_flow": """
        select * from (values
            ('3-way, invoice before GR', 'Invoice may come first', 1),
            ('3-way, invoice after GR', 'Goods must come first', 2),
            ('2-way', 'No goods receipt', 3),
            ('Consignment', 'Consignment', 4)) as t(flow, invoice_check, sort)
        where flow in (select flow from fct_items where in_scope) order by sort""",
    # A month is open while clearly fewer of its items are paid than usual (ADR 0007).
    "dim_month": """
        with m as (
            select po_month, sum(is_completed::int) / nullif(sum(expects_invoice::int), 0) as paid
            from fct_items where in_scope group by po_month)
        select po_month, strftime(po_month, '%b %Y') as month,
            coalesce(paid, 0) < 0.9 * (select median(paid) from m where paid is not null) as is_open
        from m order by po_month""",
    "activity_catalog": """
        select activity, stage, stage_order, is_rework, description
        from activity_catalog order by stage_order, activity""",
    "sod_rules": "select rule_id, rule_name, why_it_matters from sod_rules order by rule_id",
    "kpi_variants": """
        select variant_id, variant_rank::int as variant_rank, variant
        from kpi_variants order by variant_rank""",
}

# What the report must show with no filter: its page "Check" puts both side by side.
OFFICIAL = {
    "Items": "n_items",
    "Paid Items": "n_completed",
    "Straight-Through Rate": "clean_rate",
    "Corrected Items": "n_rework",
    "Corrected Rate": "rework_rate",
    "Invoiced Too Early Items": "n_invoice_before_po",
    "Invoiced Too Early Rate": "invoice_before_po_rate",
    "Paid Too Early Items": "n_paid_before_goods_receipt",
    "Paid Too Early Rate": "paid_before_goods_receipt_rate",
    "One Person Two Jobs Items": "n_sod_conflict_items",
    "Median Days Order to Payment": "median_days_po_to_payment",
    "Median Days Invoice to Payment": "median_days_invoice_to_payment",
}


def export_powerbi(con: duckdb.DuckDBPyConnection, overview: dict, folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for name, sql in TABLES.items():
        # Snappy is the one compression every version of Power BI reads.
        con.sql(sql).write_parquet(str(folder / f"{name}.parquet"), compression="snappy")
    rows = ", ".join(
        f"({k}, '{name}', {float(overview[key])!r}::double)"
        for k, (name, key) in enumerate(OFFICIAL.items(), 1)
        if overview.get(key) is not None
    )
    con.sql(f"select * from (values {rows}) as t(sort, measure, official)").write_parquet(
        str(folder / "official.parquet"), compression="snappy"
    )


def read_model(home: Path) -> dict:
    """Columns with their types, and measures, of every table in the model (its TMDL files)."""
    out = {}
    for file in sorted(home.glob("*.SemanticModel/definition/tables/*.tmdl")):
        columns, measures, about, now = {}, {}, "", None
        for line in file.read_text(encoding="utf-8").splitlines():
            if line.startswith("\t/// "):
                about = line[5:]
            elif m := re.match(r"\tcolumn (.+)$", line):
                now = _bare(m[1])
            elif m := re.match(r"\tmeasure ('(?:[^']|'')+'|\w+) =\s?(.*)$", line):
                now = _bare(m[1])
                measures[now] = {"about": about, "dax": m[2]}
            elif m := re.match(r"\t\tdataType: (\w+)", line):
                columns[now] = m[1]
            elif line.startswith("\t\t\t") and now in measures:
                measures[now]["dax"] += "\n" + line[3:]
            elif re.match(r"\t\t?\w", line):
                now = None if now in measures else now
        for m in measures.values():
            m["dax"] = m["dax"].strip("\n")
        out[file.stem] = {"columns": columns, "measures": measures}
    return out


def _bare(name: str) -> str:
    return name[1:-1].replace("''", "'") if name.startswith("'") else name


def pack(root: Path) -> None:
    """What the web app shows and offers: a summary of the model, and the project as one file."""
    home = root / "powerbi"
    con = duckdb.connect()
    model = read_model(home)
    links = re.findall(
        r"fromColumn: (\w+)\..+\s+toColumn: (\w+)\.",
        next(home.glob("*.SemanticModel/definition/relationships.tmdl")).read_text("utf-8"),
    )
    summary = {
        "tables": {
            t: con.execute(f"select count(*) from '{home / 'data' / t}.parquet'").fetchone()[0]
            for t in model
        },
        "links": links,
        "measures": [{"name": n, **m} for t in model.values() for n, m in t["measures"].items()],
    }
    text = json.dumps(summary, indent=1, ensure_ascii=False) + "\n"
    (root / "web" / "src" / "story" / "powerbi.json").write_text(text, encoding="utf-8")
    # The report loads its data from GitHub, so the file stays small. The dates in it are fixed,
    # so the same project always gives the same file.
    with zipfile.ZipFile(root / "web" / "public" / "power-bi.zip", "w") as z:
        for file in sorted(home.rglob("*")):
            if file.is_file() and file.parent.name != "data" and file.suffix != ".pbix":
                entry = zipfile.ZipInfo(f"P2P Process Intelligence/{file.relative_to(home)}")
                entry.compress_type = zipfile.ZIP_DEFLATED
                entry.external_attr = 0o644 << 16
                z.writestr(entry, file.read_bytes())


if __name__ == "__main__":
    pack(ROOT)
