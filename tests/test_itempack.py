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


def test_every_step_has_its_own_date(pipeline, db):
    """Path, day and number of repeats of every item, compared with its events."""
    pack = itempack.build(pipeline["warehouse"], pipeline["metrics"])
    head, paths = itempack.loads(pack["paths"])
    _, steps = itempack.loads(pack["steps"])
    names = [a["name"] for a in head["activities"]]
    start = np.r_[0, np.cumsum(paths["variant_length"])]
    found, at = {}, 0
    for i, v in enumerate(paths["variant"]):
        walk = [names[s] for s in paths["variant_steps"][start[v] : start[v + 1]]]
        days = steps["first_day"][i] + np.cumsum(steps["day_delta"][at : at + len(walk)])
        times = steps["repeat"][at : at + len(walk)] + 1
        at += len(walk)
        item = f"{steps['order_ids'][steps['order'][i]]}_{steps['item_no'][i]:05d}"
        found[item] = list(zip(walk, days.tolist(), times.tolist(), strict=True))
    assert at == len(steps["day_delta"])
    expected: dict[str, list] = {}
    for item, name, day in db.execute(
        "select case_id, activity, date_diff('day', date '2017-01-01', event_ts::date)"
        " from fct_events join fct_items using (case_id) where in_scope order by case_id, event_seq"
    ).fetchall():
        seen = expected.setdefault(item, [])
        if seen and seen[-1][0] == name:
            seen[-1] = (name, seen[-1][1], seen[-1][2] + 1)
        else:
            seen.append((name, day, 1))
    assert found == expected
