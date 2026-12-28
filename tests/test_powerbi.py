"""The Power BI project in ``powerbi/``: its data, its model, its measures and its pages fit
together, and its measures give the official numbers. Power BI itself runs only on Windows, so
``tests/dax.py`` calculates the measures here."""

from __future__ import annotations

import json
import re
import zipfile

import duckdb
import pytest
from dax import Model

from p2p.paths import ROOT
from p2p.powerbi import OFFICIAL, TABLES, pack, read_model

HOME = ROOT / "powerbi"
DATA = HOME / "data"
NAME = "P2P Process Intelligence"
TMDL = HOME / f"{NAME}.SemanticModel" / "definition"
PAGES = HOME / f"{NAME}.Report" / "definition" / "pages"
OFFICIAL_METRICS = json.loads((ROOT / "reports" / "metrics.json").read_text(encoding="utf-8"))
METRICS = OFFICIAL_METRICS["overview"]


def tables() -> dict:
    return read_model(HOME)


@pytest.fixture(scope="module")
def shape():
    return tables()


@pytest.fixture(scope="module")
def model(shape):
    con = duckdb.connect()
    for t in shape:
        con.execute(f"create view {t} as from read_parquet('{DATA / t}.parquet')")
    columns = lambda *names: ", ".join(  # noqa: E731
        f'{t}.{c} as "{t}[{c}]"' for t in names for c in shape[t]["columns"]
    )
    dims = {
        "dim_month": "po_month",
        "dim_spend_area": "spend_area",
        "dim_flow": "flow",
        "dim_vendor": "vendor_id",
        "dim_company": "company_id",
        "kpi_variants": "variant_id",
    }
    items = " ".join(f"join {d} on fct_items.{k} = {d}.{k}" for d, k in dims.items())
    by_case = "join fct_items on fct_items.case_id = "
    return Model(
        con,
        {
            "fct_items": f"select {columns('fct_items', *dims)} from fct_items {items}",
            "fct_events": f"select {columns('fct_events', 'fct_items', 'activity_catalog', *dims)} "
            f"from fct_events {by_case}fct_events.case_id "
            f"join activity_catalog on activity_catalog.activity = fct_events.activity {items}",
            "sod_conflicts": f"select {columns('sod_conflicts', 'fct_items', 'sod_rules', *dims)} "
            f"from sod_conflicts {by_case}sod_conflicts.case_id "
            f"join sod_rules on sod_rules.rule_id = sod_conflicts.rule_id {items}",
            "official": f"select {columns('official')} from official",
        },
        {k: v["dax"] for t in shape.values() for k, v in t["measures"].items()},
    )


def test_every_column_of_the_model_is_in_its_file(shape):
    assert set(shape) == {*TABLES, "official"}
    kinds = {"VARCHAR": "string", "BOOLEAN": "boolean", "DOUBLE": "double", "INTEGER": "int64"}
    kinds |= {"BIGINT": "int64", "DATE": "dateTime", "TIMESTAMP": "dateTime"}
    for name, table in shape.items():
        there = duckdb.sql(f"describe from '{DATA / name}.parquet'").fetchall()
        assert table["columns"] == {c: kinds[t] for c, t, *_ in there}, name


def test_no_table_names_a_person(shape):
    names = {c for t in shape.values() for c in t["columns"]}
    assert not names & {"person", "resource", "user"}
    for name in shape:
        for column, kind, *_ in duckdb.sql(f"describe from '{DATA / name}.parquet'").fetchall():
            if kind == "VARCHAR":
                query = f"select count(*) from '{DATA / name}.parquet' where {column} ~ '^user_'"
                assert duckdb.sql(query).fetchall() == [(0,)], f"{name}.{column}"


def test_every_relationship_joins_every_row():
    text = (TMDL / "relationships.tmdl").read_text(encoding="utf-8")
    pairs = re.findall(r"fromColumn: (\w+)\.(\w+)\s+toColumn: (\w+)\.(\w+)", text)
    assert len(pairs) == 11
    for a, x, b, y in pairs:
        many, one = f"'{DATA / a}.parquet'", f"'{DATA / b}.parquet'"
        twice = f"select count(*) - count(distinct {y}) from {one}"
        assert duckdb.sql(twice).fetchall() == [(0,)], f"{b}.{y} is not a key"
        lost = f"select count(*) from {many} where {x} not in (select {y} from {one})"
        assert duckdb.sql(lost).fetchall() == [(0,)], f"{a}.{x} without {b}"


@pytest.mark.parametrize("measure", OFFICIAL)
def test_the_measures_give_the_official_numbers(model, measure):
    here = model.value(measure)
    assert here == pytest.approx(METRICS[OFFICIAL[measure]], rel=1e-12)
    # The page "Check" says the same to whoever opens the report.
    row = {"official[measure]": f"= '{measure}'"}
    assert model.value("Official Number", row) == pytest.approx(here, rel=1e-12)
    assert model.value("Check", row) == "equal"


def test_the_measures_follow_a_filter(model):
    want = duckdb.sql(
        f"""select spend_area, n_items, n_rework from
        '{ROOT / "reports" / "app_data" / "kpi_by_spend_area.parquet"}'"""
    ).fetchall()
    assert len(want) > 5
    for area, n, rework in want:
        context = {"dim_spend_area[spend_area]": "= '" + (area or "") + "'"}
        assert model.value("Items", context) == n, area
        assert (model.value("Corrected Items", context) or 0) == rework, area


def test_what_only_the_report_says(model):
    assert model.value("Problem Items") == 51_696
    assert model.value("Headline") == "20.5% of 251,646 items have a problem."
    assert model.value("Headline", {"dim_month[month]": "= 'May 1999'"}).startswith("No items")
    vendor = {"dim_vendor[vendor]": "= 'Vendor 0197'"}
    assert model.value("Items", vendor) == 3055
    assert round(model.value("Extra Problem Items", vendor)) == 1746
    price = {"activity_catalog[activity]": "= 'Change Price'"}
    assert model.value("Items with Correction", price) == 11_208
    assert model.value("Items with Correction", {"activity_catalog[activity]": "= 'x'"}) is None
    assert model.value("Items against Rule", {"sod_rules[rule_id]": "= 'SOD-1'"}) == 5145
    open_month = {"dim_month[month]": "= 'Oct 2018'"}
    assert model.value("Problem Rate, Finished Months", open_month) is None
    assert model.value("Problem Rate, Open Months", open_month) == model.value(
        "Problem Rate", open_month
    )


def test_the_order_value_is_shown_as_shares(model):
    early = OFFICIAL_METRICS["derived"]["invoice_before_po_value_share"]
    assert model.value("Invoiced Too Early Share of Order Value") == pytest.approx(early, rel=1e-9)
    assert round(model.value("Problem Share of Order Value"), 3) == 0.412
    assert model.value("Share of Order Value") == 1


def test_every_field_on_a_page_is_in_the_model(shape):
    used = set()

    def walk(x, sources):
        if isinstance(x, dict):
            if "From" in x:
                sources = sources | {s["Name"]: s.get("Entity") for s in x["From"]}
            for kind in ("Column", "Measure"):
                if isinstance(x.get(kind), dict):
                    ref = x[kind]["Expression"]["SourceRef"]
                    table = ref.get("Entity") or sources[ref["Source"]]
                    used.add((kind.lower() + "s", table, x[kind]["Property"]))
            for v in x.values():
                walk(v, sources)
        elif isinstance(x, list):
            for v in x:
                walk(v, sources)

    visuals = list(PAGES.glob("*/visuals/*/visual.json"))
    assert len(visuals) > 30
    for file in visuals:
        visual = json.loads(file.read_text(encoding="utf-8"))
        walk(visual, {})
        at = visual["position"]
        assert at["x"] >= 0 and at["x"] + at["width"] <= 1440, file
        assert at["y"] >= 0 and at["y"] + at["height"] <= 810, file
    assert len(used) > 25
    for kind, table, name in used:
        assert name in shape[table][kind], f"{table}[{name}]"
    order = json.loads((PAGES / "pages.json").read_text(encoding="utf-8"))["pageOrder"]
    assert sorted(order) == sorted(p.name for p in PAGES.iterdir() if p.is_dir())


def test_the_web_app_offers_this_very_project(tmp_path):
    """After a change in powerbi/, `make powerbi-pack` writes both files again."""
    for folder in ("web/src/story", "web/public"):
        (tmp_path / folder).mkdir(parents=True)
    (tmp_path / "powerbi").symlink_to(HOME)
    pack(tmp_path)
    summary = "web/src/story/powerbi.json"
    assert (tmp_path / summary).read_text("utf-8") == (ROOT / summary).read_text("utf-8")
    new, old = (zipfile.ZipFile(r / "web/public/power-bi.zip") for r in (tmp_path, ROOT))
    assert {n: new.read(n) for n in new.namelist()} == {n: old.read(n) for n in old.namelist()}
