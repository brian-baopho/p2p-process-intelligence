"""Automatic findings on small, hand-worked numbers."""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))
import signals  # noqa: E402

COLUMNS = [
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


def cube(rows: list[tuple[str, str, int, int]]) -> pd.DataFrame:
    """rows: (area, month, items, reworked items); every other count is neutral."""
    return pd.DataFrame(
        [
            {"flow": "3-way", "spend_area": a, "po_month": pd.Timestamp(m + "-01")}
            | dict.fromkeys(COLUMNS, 0)
            | {"n_items": n, "n_invoiced_items": n, "n_completed": n, "n_clean": n, "n_rework": r}
            for a, m, n, r in rows
        ]
    )


def test_a_weak_segment_is_found_with_its_extra_cases():
    # 300 of 1,000 against 100 of 1,000. Overall rate 20%, so 200 expected and 100 extra.
    found = signals.find(
        cube([("A", "2018-01", 1000, 300), ("B", "2018-01", 1000, 100)]), None, None
    )
    assert [f["id"] for f in found] == ["segment|A|3-way"]
    check = found[0]["checks"][0]
    assert (check["issue"], check["cases"], check["extra"]) == ("rework", 300, 100.0)
    assert round(check["ratio"], 9) == 3


def test_small_or_ordinary_segments_stay_quiet():
    # 60 items are too few to judge, and 11% against 10% is not worth a meeting.
    assert not signals.find(
        cube([("A", "2018-01", 60, 40), ("B", "2018-01", 9000, 900), ("C", "2018-01", 9000, 990)]),
        None,
        None,
    )


def test_an_unusual_month_is_found_but_normal_variation_is_not():
    months = [f"2018-{m:02d}" for m in range(1, 9)]
    calm = cube([("A", m, 1000, 100 + 10 * (i % 2)) for i, m in enumerate(months)])
    assert not signals.month_findings(calm)
    counts = [100, 110, 100, 110, 400, 110, 100, 110]
    spike = cube([("A", m, 1000, r) for m, r in zip(months, counts, strict=True)])
    found = signals.month_findings(spike)
    assert [f["month"] for f in found] == ["2018-05"]
    # Usual rate 1,140 of 8,000 = 14.25%, so 142.5 expected and 257.5 extra.
    assert found[0]["extra"] == 257.5


def test_findings_are_sorted_by_extra_cases_and_never_blame_a_small_rule():
    metrics = {
        "overview": {"n_invoice_before_po": 0, "n_invoiced_items": 0},
        "sod_rules": [
            {"rule_id": "SOD-1", "n_items": 100, "n_people": 9},
            {"rule_id": "SOD-2", "n_items": 10, "n_people": 1},
        ],
        "sod_top_person_by_rule": [
            {"rule_id": "SOD-1", "person": "user_1", "n_items": 40},
            {"rule_id": "SOD-2", "person": "user_1", "n_items": 10},
        ],
    }
    found = signals.person_findings(metrics)
    assert [(f["rule_id"], f["share"]) for f in found] == [("SOD-1", 0.4)]
