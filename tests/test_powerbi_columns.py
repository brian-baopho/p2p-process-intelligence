"""The app shows a DAX measure next to every number. Every table and column it uses is in the
Power BI model, so it can be pasted there and run."""

from __future__ import annotations

import json

from test_powerbi import tables

from p2p.paths import ROOT

COLUMNS = ROOT / "web" / "tests" / "golden" / "dax_columns.json"


def test_every_column_in_dax_is_in_the_model():
    there = {f"{table}[{c}]" for table, t in tables().items() for c in t["columns"]}
    used = json.loads(COLUMNS.read_text(encoding="utf-8"))
    assert len(used) > 15
    assert not set(used) - there
