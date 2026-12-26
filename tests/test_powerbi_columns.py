"""The app also shows a DAX measure next to every number. DAX only runs in Power BI, so this checks
what can be checked here: every table and column it uses is in the tables Power BI gets."""

from __future__ import annotations

import json
import re

from p2p.export import POWERBI_TABLES
from p2p.paths import ROOT

COLUMNS = ROOT / "web" / "tests" / "golden" / "dax_columns.json"


def test_every_column_in_dax_is_exported(db):
    there = {
        f"{table}[{column}]"
        for table, column in db.execute(
            "select table_name, column_name from information_schema.columns"
        ).fetchall()
        if table in POWERBI_TABLES
    }
    used = json.loads(COLUMNS.read_text(encoding="utf-8"))
    assert len(used) > 15
    assert not set(used) - there


def test_the_measures_in_the_guide_use_exported_columns(db):
    guide = (ROOT / "powerbi" / "README.md").read_text(encoding="utf-8")
    dax = "\n".join(re.findall(r"```DAX\n(.*?)```", guide, re.S))
    columns = {
        f"{table}[{column}]"
        for table, column in db.execute(
            "select table_name, column_name from information_schema.columns"
        ).fetchall()
        if table in POWERBI_TABLES
    }
    used = set(re.findall(r"\w+\[\w+\]", dax))
    assert len(used) > 5
    assert not used - columns
