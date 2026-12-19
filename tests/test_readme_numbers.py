"""The README must only state numbers that the code produced. This test rebuilds each
headline number from the committed reports/metrics.json and checks it is in the README."""

import json
from pathlib import Path

# Compare with all whitespace collapsed, so a line break inside a sentence does not matter.

ROOT = Path(__file__).resolve().parents[1]


def expected_strings() -> list[str]:
    m = json.loads((ROOT / "reports" / "metrics.json").read_text())
    o, d, v = m["overview"], m["derived"], m["variants"]
    vend, top = m["invoice_before_po_vendors"], m["top_rework"][0]
    sod_top = {r["rule_id"]: r for r in m["sod_top_person_by_rule"]}
    flow = {r["flow"]: r for r in m["by_flow"]}
    out = [
        f"{o['n_events']:,}",
        f"{d['invoice_before_po_value_share'] * 100:.1f}%",
        f"{o['n_invoice_before_po']:,}",
        f"{vend['top_vendor_share'] * 100:.0f}%",
        f"{vend['top10_vendor_share'] * 100:.0f}%",
        f"{o['n_sod_conflict_items']:,}",
        f"({d['sod_item_share'] * 100:.1f}%)",
        f"+{d['rework_extra_median_days']:.0f} days",
        f"{o['rework_rate'] * 100:.1f}%",
        f"{o['median_days_po_to_payment_rework']:.0f} days",
        f"{o['median_days_po_to_payment_no_rework']:.0f} days",
        f"{top['n_items']:,} items",
        f"{o['clean_rate'] * 100:.1f}%",
        f"{v['top_variant_share'] * 100:.1f}%",
        f"{v['variants_for_80pct']} of the {v['n_variants']:,}",
        f"{o['median_days_po_to_payment']:.0f} days (90% within {o['p90_days_po_to_payment']:.0f}",
        f"{o['n_items_excluded_bad_dates']} items with impossible dates",
        f"{m['n_sod_people']} people",
        f"same goods on {sod_top['SOD-1']['n_items']:,} items",
        f"payment block on {sod_top['SOD-3']['n_items']:,} items",
        f"({flow['3-way, invoice before GR']['n_items'] / o['n_items'] * 100:.0f}% of items)",
    ]
    par, risk = m["vendor_pareto"], m["vendor_risk"]
    out += [
        f"{par['n_class_a']} of {par['n_vendors']:,} vendors (class A) hold "
        f"{par['class_a_value_share'] * 100:.0f}% of order value",
        f"scores the {risk['n_scored_vendors']}",
    ]
    return out


def test_readme_numbers_come_from_metrics():
    readme = " ".join((ROOT / "README.md").read_text().split())
    missing = [s for s in expected_strings() if s not in readme]
    assert not missing, f"README numbers not backed by metrics.json: {missing}"


def test_german_summary_matches_metrics():
    m = json.loads((ROOT / "reports" / "metrics.json").read_text())
    readme = " ".join((ROOT / "README.md").read_text().split())
    share = f"{m['derived']['invoice_before_po_value_share'] * 100:.1f}".replace(".", ",")
    assert f"{share} % des Bestellwerts" in readme
    assert f"{m['overview']['n_sod_conflict_items']:,}".replace(",", ".") in readme
