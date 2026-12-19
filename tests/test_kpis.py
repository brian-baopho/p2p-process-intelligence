"""Every expected value below was worked out by hand from the scenario table in
tests/fixtures/make_fixture.py before the SQL was written."""

import pytest


def test_bad_date_item_is_excluded(overview, get_item):
    assert overview["n_items_excluded_bad_dates"] == 1
    assert get_item("C09")["in_scope"] is False
    assert overview["n_items"] == 10


def test_value_total(overview):
    assert overview["value_units"] == 10800


def test_clean_rate_counts_only_paid_items(overview):
    # Paid: C01 C02 C03 C04 C05 C06 C10 C11 = 8. Clean among them: C01 C04 C10 C11 = 4.
    assert overview["n_completed"] == 8
    assert overview["clean_rate"] == pytest.approx(0.5)


@pytest.mark.parametrize("case", ["C01", "C04", "C10", "C11"])
def test_clean_items(get_item, case):
    assert get_item(case)["is_clean"] is True


def test_invoice_before_po(overview, get_item):
    row = get_item("C02")
    assert row["invoice_before_po"] is True
    assert row["days_invoice_before_po"] == pytest.approx(3)
    # 1 of the 9 in-scope items that expect an invoice (consignment C08 does not).
    assert overview["invoice_before_po_rate"] == pytest.approx(1 / 9)


def test_paid_before_goods_receipt(overview, get_item):
    assert get_item("C03")["paid_before_goods_receipt"] is True
    # 1 of the 7 paid 3-way items.
    assert overview["paid_before_goods_receipt_rate"] == pytest.approx(1 / 7)


def test_rework(overview, get_item):
    row = get_item("C05")
    assert row["has_rework"] is True and row["n_price_changes"] == 1
    assert overview["rework_rate"] == pytest.approx(0.1)


def test_payment_block_release_is_not_rework(get_item):
    row = get_item("C10")
    assert row["n_payment_block_releases"] == 1
    assert row["has_rework"] is False


def test_sod_conflict_only_for_named_people(db, get_item):
    assert get_item("C06")["has_sod_conflict"] is True
    # C11: a batch job ordered and received. Not a person, so not a conflict.
    assert get_item("C11")["has_sod_conflict"] is False
    rows = db.execute("select rule_id, person from sod_conflicts").fetchall()
    assert rows == [("SOD-1", "user_007")]


def test_open_and_consignment_items_are_not_completed(get_item):
    assert get_item("C07")["is_completed"] is False
    consignment = get_item("C08")
    assert consignment["is_completed"] is False
    assert consignment["expects_invoice"] is False


def test_cycle_times(overview, get_item):
    assert get_item("C05")["days_po_to_first_payment"] == pytest.approx(40)
    # Paid items: 5, 9, 10, 14, 15, 20, 30, 40 days -> median 14.5, p90 33.
    assert overview["median_days_po_to_payment"] == pytest.approx(14.5)
    assert overview["p90_days_po_to_payment"] == pytest.approx(33)
    assert overview["median_days_po_to_payment_rework"] == pytest.approx(40)
    assert overview["median_days_po_to_payment_no_rework"] == pytest.approx(14)


def test_by_flow_adds_up(db, overview):
    total = db.execute("select sum(n_items) from kpi_by_flow").fetchone()[0]
    assert total == overview["n_items"]


def test_variants_collapse_repeats(db):
    n_variants, n_items = db.execute("select count(*), sum(n_items) from kpi_variants").fetchone()
    assert n_items == 10
    assert n_variants == 7


def test_process_map_starts(db):
    starts = db.execute(
        "select sum(n_transitions) from kpi_dfg where from_activity = '(start)'"
    ).fetchone()[0]
    assert starts == 10


def test_vendor_pareto_abc_classes(db):
    # In-scope value per vendor: 0002 = 7,200, 0001 = 1,650, 0003 = 1,100, 0004 = 850 (of 10,800).
    # Cumulative share before each vendor: 0, 66.7%, 82.0%, 92.2% -> A, A, B, B.
    rows = db.execute(
        "select vendor_id, value_units, abc_class from kpi_vendor_pareto order by value_rank"
    ).fetchall()
    assert rows == [
        ("vendorID_0002", 7200, "A"),
        ("vendorID_0001", 1650, "A"),
        ("vendorID_0003", 1100, "B"),
        ("vendorID_0004", 850, "B"),
    ]


def test_vendor_risk_score(db):
    # After-the-fact rates: 0001 = 1/3, others 0 -> 0001 gets the full 50 points.
    # Rework (0002: C05) and payment block (0002: C10) -> 0002 gets 30 + 20 points.
    scores = dict(db.execute("select vendor_id, risk_score from vendor_risk").fetchall())
    assert scores == {
        "vendorID_0001": 50.0,
        "vendorID_0002": 50.0,
        "vendorID_0003": 0.0,
        "vendorID_0004": 0.0,
    }
