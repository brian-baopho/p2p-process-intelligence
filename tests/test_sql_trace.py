"""The app shows an SQL statement next to every number. Run them: they must give that number."""

from __future__ import annotations

import json
import math
import re

import duckdb
import numpy as np
import pandas as pd
import pytest

from p2p import itempack
from p2p.paths import ROOT, warehouse_path

GOLDEN = ROOT / "web" / "tests" / "golden"
REF = re.compile(r"\{\{ ref\('(\w+)'\) \}\}")


@pytest.fixture(scope="module", params=["pack", "warehouse"])
def warehouse(request) -> duckdb.DuckDBPyConnection:
    """The tables the statements ask for: made from the committed item pack, and the real ones
    wherever the log has been downloaded and built (the workflow "Reproduce results")."""
    if request.param == "pack":
        return from_pack()
    if not warehouse_path().exists():
        pytest.skip("needs the warehouse: make data ingest model")
    return duckdb.connect(str(warehouse_path()), read_only=True)


def from_pack() -> duckdb.DuckDBPyConnection:
    pack = {
        f: itempack.loads((itempack.WEB_PACK / f"{f}.bin").read_bytes()) for f in itempack.FILES
    }
    (head, core), (names, paths) = pack["core"], pack["paths"]
    full = {
        k: np.repeat(core[k], core["count"]) for k in ("area", "vendor", "type", "flow", "bits")
    }
    bits = full["bits"]

    def text(values, codes):
        return np.asarray(values, dtype=object)[codes]

    def when(name: str):
        meta = next(c for c in pack["times"][0]["columns"] if c["name"] == name)
        t = pack["times"][1][name]
        po = pack["times"][1]["po"]
        minutes = po if name == "po" else np.where(t > 0, po + t - 1 + meta["low"], -1)
        out = itempack.EPOCH + minutes.astype("timedelta64[m]")
        return np.where(minutes < 0, np.datetime64("NaT", "m"), out)

    items = pd.DataFrame(
        {
            "case_id": np.arange(head["n"]),
            "in_scope": True,
            "vendor_id": text([f"vendorID_{v:04d}" for v in head["vendors"]], full["vendor"]),
            "vendor_name": text([f"vendor_{v:04d}" for v in head["vendors"]], full["vendor"]),
            "spend_area": text(head["areas"], full["area"]),
            "item_type": text(head["types"], full["type"]),
            "flow": text(head["flows"], full["flow"]),
            "sub_spend_area": text(names["subareas"], paths["subarea"]),
            "document_type": text(names["documents"], paths["document"]),
            "company_id": text(names["companies"], paths["company"]),
            "variant_id": paths["variant"].astype(int),
            "item_value_units": pack["values"][1]["value"].astype(float),
            "has_rework": bits & 1 > 0,
            "invoice_before_po": bits & 2 > 0,
            "has_sod_conflict": bits & 4 > 0,
            "paid_before_goods_receipt": bits & 8 > 0,
            "po_created_at": when("po"),
            "first_goods_receipt_at": when("goods"),
            "first_vendor_invoice_at": when("bill"),
            "first_invoice_booked_at": when("booked"),
            "first_cleared_at": when("paid"),
        }
    )
    items["expects_invoice"] = items["flow"] != "Consignment"
    items["needs_goods_receipt"] = items["flow"].str.startswith("3-way")
    items["is_completed"] = items["expects_invoice"] & items["first_cleared_at"].notna()
    items["is_clean"] = items["is_completed"] & (bits & 15 == 0)

    # An item has the steps of its path, and those that were repeated right away several times.
    size = paths["variant_length"].astype(np.int64)
    length = size[paths["variant"]]
    start = (np.cumsum(size) - size)[paths["variant"]]
    here = np.arange(length.sum()) - np.repeat(np.cumsum(length) - length, length)
    times = pack["steps"][1]["repeat"].astype(np.int64) + 1
    taken = pd.DataFrame(
        {
            "case_id": np.repeat(np.repeat(np.arange(head["n"]), length), times),
            "event_seq": np.repeat(here + np.repeat(start, length), times),
        }
    )
    steps = pd.DataFrame({"event_seq": np.arange(size.sum())})
    steps["activity"] = text([a["name"] for a in names["activities"]], paths["variant_steps"])
    steps["is_rework"] = np.array([a["changes"] for a in names["activities"]])[
        paths["variant_steps"]
    ]
    rules = pd.concat(
        pd.DataFrame({"case_id": np.flatnonzero(bits >> (8 + r) & 1), "rule_id": f"SOD-{r + 1}"})
        for r in range(4)
    )
    con = duckdb.connect()
    for name, df in {"i": items, "s": steps, "t": taken, "r": rules}.items():
        con.register(name, df)
    con.execute("create table fct_items as select * from i")
    con.execute(
        "create table fct_events as"
        " select case_id, event_seq, activity, is_rework from t join s using (event_seq)"
    )
    con.execute("create table int_sod_conflicts as select * from r")
    # The pack keeps the paths in the order of their rank.
    con.execute(
        "create table kpi_variants as select variant_id, variant_id + 1 as variant_rank,"
        " count(*) as n_items from i group by variant_id"
    )
    pareto = (ROOT / "dbt" / "models" / "marts" / "kpi_vendor_pareto.sql").read_text("utf-8")
    con.execute("create table kpi_vendor_pareto as " + REF.sub(r"\1", pareto))
    return con


def test_every_statement_returns_the_number_in_the_app(warehouse):
    rows = json.loads((GOLDEN / "sql.json").read_text(encoding="utf-8"))
    assert len(rows) > 150
    wrong = []
    for row in rows:
        got = warehouse.execute(row["sql"]).fetchone()[0]
        got = 0.0 if got is None or math.isnan(got) else float(got)
        if not math.isclose(got, row["value"] or 0, rel_tol=1e-9, abs_tol=1e-9):
            wrong.append((row["sql"], row["value"], got))
    assert not wrong, wrong[:3]


def test_what_if_comes_to_the_same_result_in_sql(warehouse):
    """Items with a problem today, those left after the changes, and the difference."""
    rows = json.loads((GOLDEN / "recount.json").read_text(encoding="utf-8"))
    assert len(rows) > 6
    for row in rows:
        assert list(warehouse.execute(row["sql"]).fetchone()) == row["value"], row["sql"]
