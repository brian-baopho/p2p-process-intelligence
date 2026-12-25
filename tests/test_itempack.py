"""The item pack in the web app must hold exactly what dbt computed, and no user ids."""

from __future__ import annotations

import json

import numpy as np
import pytest

from p2p import itempack
from p2p.paths import ROOT


def total(core: dict[str, np.ndarray], bit: int) -> int:
    return int(core["count"][(core["bits"] >> bit) & 1 == 1].sum())


@pytest.fixture(scope="module")
def committed() -> dict:
    files = {f: itempack.WEB_PACK / f"{f}.bin" for f in itempack.FILES}
    return {f: itempack.loads(path.read_bytes()) for f, path in files.items()}


def test_committed_pack_matches_the_metrics(committed):
    o = json.loads((ROOT / "reports" / "metrics.json").read_text(encoding="utf-8"))["overview"]
    head, core = committed["core"]
    assert head["overview"] == o
    assert head["n"] == int(core["count"].sum()) == o["n_items"]
    assert total(core, 0) == o["n_rework"]
    assert total(core, 1) == o["n_invoice_before_po"]
    assert total(core, 2) == o["n_sod_conflict_items"]
    assert total(core, 3) == o["n_paid_before_goods_receipt"]
    assert int(committed["values"][1]["value"].sum()) == int(o["value_units"])
    # Every column of the other files has one entry per item.
    for name in ("variant", "subarea", "document", "company"):
        assert len(committed["paths"][1][name]) == o["n_items"]
    for name in ("po", "goods", "bill", "booked", "paid"):
        assert len(committed["times"][1][name]) == o["n_items"]


def test_pack_names_no_person():
    for f in itempack.FILES:
        blob = (itempack.WEB_PACK / f"{f}.bin").read_bytes()
        assert b"user_" not in blob and b"batch_" not in blob


@pytest.mark.parametrize(
    "values",
    [
        [],
        [0],
        [3, 3, 3, 900],
        [-5, 0, 70_000, -1],
        [4_508_076_348, 1],
        list(range(1000)),
    ],
)
def test_column_round_trip(values):
    _, columns = itempack.loads(itempack.dumps({}, [itempack.column("x", values)]))
    assert columns["x"].tolist() == values


def test_fixture_round_trip(pipeline, db):
    pack = itempack.build(pipeline["warehouse"], pipeline["metrics"])
    head, core = itempack.loads(pack["core"])
    assert head["n"] == pipeline["metrics"]["overview"]["n_items"]
    repeat = {k: np.repeat(core[k], core["count"]) for k in ("vendor", "bits")}
    _, steps = itempack.loads(pack["steps"])
    ids = [
        f"{steps['order_ids'][o]}_{n:05d}"
        for o, n in zip(steps["order"], steps["item_no"], strict=True)
    ]
    expected = {
        row[0]: row[1:]
        for row in db.execute(
            "select case_id, vendor_id, has_rework, invoice_before_po, has_sod_conflict,"
            " paid_before_goods_receipt from fct_items where in_scope"
        ).fetchall()
    }
    assert sorted(ids) == sorted(expected)
    for i, case in enumerate(ids):
        vendor, *flags = expected[case]
        assert f"vendorID_{head['vendors'][repeat['vendor'][i]]:04d}" == vendor
        assert [bool(repeat["bits"][i] >> b & 1) for b in range(4)] == flags
