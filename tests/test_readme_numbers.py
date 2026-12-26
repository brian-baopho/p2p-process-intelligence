"""The README must only state numbers that the code produced. This test rebuilds each headline
number from the committed reports/metrics.json and checks that it is in the README. The numbers
that only the web app computes are checked in web/tests/readme.test.ts."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def readme() -> str:
    """The text with all white space collapsed, so that a line break inside a sentence is fine."""
    return " ".join((ROOT / "README.md").read_text(encoding="utf-8").split())


def metrics() -> dict:
    return json.loads((ROOT / "reports" / "metrics.json").read_text(encoding="utf-8"))


def expected_strings(m: dict) -> list[str]:
    o, d = m["overview"], m["derived"]
    return [
        f"{o['n_events']:,} steps",
        f"one of {o['n_items']:,} items",
        f"{o['n_rework']:,} were corrected after ordering",
        f"With {o['n_sod_conflict_items']:,}, one person did two steps",
        f"{o['n_invoice_before_po']:,} were invoiced before the order existed",
        f"{d['invoice_before_po_value_share'] * 100:.1f}% of the order value",
        f"{o['n_paid_before_goods_receipt']:,} were paid before the goods arrived",
        f"takes {o['median_days_po_to_payment_rework']:.0f} days from order to payment",
        f"any other {o['median_days_po_to_payment_no_rework']:.0f} days",
        f"{o['n_items_excluded_bad_dates']} items with impossible dates",
    ]


def test_readme_numbers_come_from_metrics():
    text = readme()
    missing = [s for s in expected_strings(metrics()) if s not in text]
    assert not missing, f"README numbers not backed by metrics.json: {missing}"


def test_german_summary_matches_metrics():
    m, text = metrics(), readme()
    o = m["overview"]
    share = f"{m['derived']['invoice_before_po_value_share'] * 100:.1f}".replace(".", ",")

    def german(n: int) -> str:
        return f"{n:,}".replace(",", ".")

    assert f"{share} % des Bestellwerts" in text
    assert f"{german(o['n_items'])} echten Bestellpositionen" in text
    assert f"{german(o['n_rework'])} Positionen wurden nachträglich korrigiert" in text
    assert f"Bei {german(o['n_sod_conflict_items'])} hat eine Person" in text
