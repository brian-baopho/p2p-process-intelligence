"""Answers of the app, counted again from the database with SQL written by hand.

web/tests/questions/shapes.test.ts writes what the app says to golden/answers.json. Here nothing
of the app's own counting is used: every number must stand in its answer the way SQL gives it.
"""

from __future__ import annotations

import json

import pytest
from test_sql_trace import GOLDEN, warehouse  # noqa: F401  (a fixture)

PROBLEM = "(has_rework or invoice_before_po or has_sod_conflict or paid_before_goods_receipt)"
SHARE = f"count(*) filter (where {PROBLEM}) / count(*)"

# A question, the SQL, and how its columns are written in the answer.
CHECKS = [
    (
        "What percentage of invoices is paid within 30 days?",
        "select count(*) filter (where d <= 30) / count(d), count(*) filter (where d <= 30),"
        " count(d) from (select epoch(first_cleared_at - first_invoice_booked_at) / 86400 as d"
        " from fct_items where in_scope and first_cleared_at >= first_invoice_booked_at)",
        ["{:.1%}", "{:,}", "{:,}"],
    ),
    (
        "How many vendors have no problems at all?",
        f"select count(*) filter (where p = 0), count(*), sum(n) filter (where p = 0) / sum(n) from"
        f" (select count(*) as n, count(*) filter (where {PROBLEM}) as p from fct_items"
        f" where in_scope group by vendor_id)",
        ["{:,}", "{:,}", "{:.2%}"],
    ),
    (
        "How many items had both the price and the quantity changed?",
        "select count(*) from (select case_id from fct_events join fct_items using (case_id) where"
        " in_scope and activity in ('Change Price', 'Change Quantity') group by 1"
        " having count(distinct activity) = 2)",
        ["{:,}"],
    ),
    (
        "Rework rate per quarter",
        "select count(*) filter (where has_rework) / count(*) from fct_items where in_scope and"
        " po_created_at < '2018-04-01'",
        ["{:.1%}"],
    ),
    (
        "Rework rate by spend area and month",
        "select count(*) filter (where has_rework) / count(*) as v, count(*) filter (where"
        " has_rework), count(*) from fct_items where in_scope and coalesce(spend_area, '') != ''"
        " group by spend_area, date_trunc('month', po_created_at) having count(*) >= 100"
        " order by v desc limit 1",
        ["{:.1%}", "{:,}", "{:,}"],
    ),
    (
        "Which vendors improved over the year?",
        f"with t as (select vendor_id, po_created_at < '2018-05-01' as early, {SHARE} as v,"
        f" count(*) as n from fct_items where in_scope and po_created_at >= '2018-01-01' and"
        f" po_created_at < '2018-09-01' group by 1, 2 having count(*) >= 100)"
        f" select a.v, b.v from t a join t b using (vendor_id) where a.early and not b.early"
        f" order by b.v - a.v limit 1",
        ["{:.1%}", "{:.1%}"],
    ),
    (
        "How long does it take from the goods receipt to payment?",
        "select median(epoch(first_cleared_at - first_goods_receipt_at) / 86400) from fct_items"
        " where in_scope and first_cleared_at >= first_goods_receipt_at",
        ["{:.0f} days"],
    ),
    (
        "What share of the order value has a problem?",
        f"select sum(item_value_units) filter (where {PROBLEM}) / sum(item_value_units)"
        f" from fct_items where in_scope",
        ["{:.1%}"],
    ),
]
# These need the numbers of the purchase orders, which only the full database has.
FULL = [
    (
        "Do larger orders have more problems?",
        f"with o as (select po_id, count(*) as many from fct_items where in_scope group by 1)"
        f" select {SHARE} from fct_items join o using (po_id) where in_scope"
        f" group by case when many = 1 then 1 when many <= 5 then 2 when many <= 20 then 3"
        f" else 4 end order by 1",
        ["{:.1%}"],
    ),
    (
        "Which vendor has the most purchase orders?",
        "select vendor_id, count(distinct po_id) as n from fct_items where in_scope group by 1"
        " order by n desc limit 5",
        ["{}", "{:,}"],
    ),
]


@pytest.fixture(scope="module")
def answers() -> dict[str, str]:
    return json.loads((GOLDEN / "answers.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("question, sql, forms", CHECKS + FULL, ids=lambda x: str(x)[:50])
def test_an_answer_says_what_the_database_says(warehouse, answers, question, sql, forms):  # noqa: F811
    columns = {r[0] for r in warehouse.execute("describe fct_items").fetchall()}
    if "po_id" in sql and "po_id" not in columns:
        pytest.skip("needs the warehouse: make data ingest model")
    rows = warehouse.execute(sql).fetchall()
    assert rows
    for row in rows:
        for form, value in zip(forms, row, strict=False):
            assert form.format(value) in answers[question], (form.format(value), answers[question])
