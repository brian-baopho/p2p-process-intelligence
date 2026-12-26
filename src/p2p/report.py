"""Write the findings report ``analysis/insights.md`` with dependency-free SVG charts.

Reads only ``reports/metrics.json`` and ``reports/app_data``, so it runs anywhere in a
second. CI regenerates it and fails if the committed report differs (``make report``), so the
write-up can never drift from the numbers. The chart style (plain SVG with a title and a text
description for screen readers) is adapted from the earlier p2p-spend-analytics project.
"""

from __future__ import annotations

import json
import sys
from html import escape
from pathlib import Path

import pandas as pd

from p2p.paths import ROOT, reports_dir

INDIGO, TEAL, AMBER, ROSE, SLATE = "#4F46E5", "#0D9488", "#D97706", "#E11D48", "#64748B"


def pct(x: float | None, digits: int = 1) -> str:
    return "n/a" if x is None or x != x else f"{x * 100:.{digits}f}%"


def n0(x: float | None) -> str:
    """Whole number, or n/a when there is no value (for example on the tiny test fixture)."""
    return "n/a" if x is None or x != x else f"{x:.0f}"


def bar_chart(
    path: Path,
    title: str,
    subtitle: str,
    rows: list[tuple[str, float, str, str]],
    maximum: float | None = None,
) -> str:
    """Horizontal bars on a common zero baseline. rows: (label, value, value text, colour).

    Pass maximum=1 for shares of a whole, so a full bar always means 100%.
    """
    top = maximum or max((v for _, v, _, _ in rows), default=0) or 1
    height = 111 + 39 * len(rows)
    desc = " · ".join(f"{label} {text}" for label, _, text, _ in rows)
    svg = [
        f'<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="t d" '
        f'viewBox="0 0 920 {height}">',
        f'<title id="t">{escape(title)}</title><desc id="d">{escape(desc)}</desc>',
        f'<rect width="920" height="{height}" rx="16" fill="#F7F8FC"/>',
        '<g font-family="Inter, Arial, Helvetica, sans-serif" fill="#1E1B4B">',
        f'<text x="26" y="34" font-size="21" font-weight="700">{escape(title)}</text>',
        f'<text x="26" y="59" font-size="14" fill="#64748B">{escape(subtitle)}</text>',
    ]
    for i, (label, value, text, color) in enumerate(rows):
        y = 86 + i * 39
        svg += [
            f'<text x="26" y="{y + 14}" font-size="15">{escape(label)}</text>',
            f'<rect x="330" y="{y}" width="350" height="17" rx="5" fill="#E5E7F0"/>',
            f'<rect x="330" y="{y}" width="{350 * value / top:.2f}" height="17" rx="5" '
            f'fill="{color}"/>',
            f'<text x="894" y="{y + 14}" text-anchor="end" font-weight="700" font-size="15">'
            f"{escape(text)}</text>",
        ]
    svg.append("</g></svg>")
    path.write_text("\n".join(svg) + "\n", encoding="utf-8")
    return f"![{title}](charts/{path.name})"


def build(reports: Path, out: Path) -> str:
    m = json.loads((reports / "metrics.json").read_text())
    data = reports / "app_data"
    o, d, v = m["overview"], m["derived"], m["variants"]
    vend, par = m["invoice_before_po_vendors"], m["vendor_pareto"]
    charts = out / "charts"
    charts.mkdir(parents=True, exist_ok=True)

    spend = pd.read_parquet(data / "kpi_by_spend_area.parquet")
    spend = spend[(spend["n_items"] >= 100) & (spend["spend_area"].fillna("") != "")]
    spend["share"] = spend["invoice_before_po_value_units"] / spend["value_units"]
    spend = spend.sort_values("share", ascending=False).head(8)
    c1 = bar_chart(
        charts / "01-after-the-fact-by-area.svg",
        "Order value invoiced before the order existed",
        "Share of each spend area's order value · areas with 100+ items",
        [(r.spend_area, r.share, pct(r.share), AMBER) for r in spend.itertuples()],
    )
    c2 = bar_chart(
        charts / "02-after-the-fact-vendors.svg",
        "A few vendors cause most after-the-fact invoices",
        "Cumulative share of invoice-before-order items, vendors ranked by count",
        [
            (f"Top {n} vendor{'s' if n > 1 else ''}", vend[key], pct(vend[key], 0), color)
            for n, key, color in [
                (1, "top_vendor_share", AMBER),
                (3, "top3_vendor_share", AMBER),
                (5, "top5_vendor_share", AMBER),
                (10, "top10_vendor_share", INDIGO),
                (25, "top25_vendor_share", SLATE),
            ]
        ],
        maximum=1,
    )
    sod = pd.read_parquet(data / "kpi_sod.parquet")
    c3 = bar_chart(
        charts / "03-sod-rules.svg",
        "Segregation-of-duties conflicts per rule",
        "Items where one named user did both steps · batch jobs excluded",
        [
            (
                r.rule_name,
                r.n_items,
                f"{r.n_items:,} · {r.n_people} people",
                ROSE,
            )
            for r in sod.itertuples()
        ],
    )
    rw = pd.read_parquet(data / "kpi_rework.parquet").head(6)
    c4 = bar_chart(
        charts / "04-rework.svg",
        "What gets reworked, and how long those items take",
        "Items per rework activity · label = median days from order to payment",
        [
            (r.activity, r.n_items, f"{r.n_items:,} · {n0(r.median_days_po_to_payment)} d", INDIGO)
            for r in rw.itertuples()
        ],
    )
    var = pd.read_parquet(data / "kpi_variants.parquet")
    cum = var.set_index("variant_rank")["cumulative_share"]
    c5 = bar_chart(
        charts / "05-paths.svg",
        "How standard is the process?",
        f"Cumulative share of items covered by the most common paths · {v['n_variants']:,} paths",
        [
            (f"Top {n} path{'s' if n > 1 else ''}", float(cum.loc[n]), pct(float(cum.loc[n])), TEAL)
            for n in (1, 2, 5, 10, 25, 50)
            if n in cum.index
        ],
        maximum=1,
    )
    blocks = [b for b in m["payment_blocks"] if b["median_days_invoice_to_payment_blocked"]]
    c6 = bar_chart(
        charts / "06-payment-blocks.svg",
        "Invoices with a lifted payment block wait longer",
        "Median days from booking the invoice to paying it · paid 3-way items",
        [
            row
            for b in blocks
            for row in (
                (
                    f"{b['flow']} · block",
                    b["median_days_invoice_to_payment_blocked"],
                    f"{n0(b['median_days_invoice_to_payment_blocked'])} d",
                    AMBER,
                ),
                (
                    f"{b['flow']} · no block",
                    b["median_days_invoice_to_payment_unblocked"],
                    f"{n0(b['median_days_invoice_to_payment_unblocked'])} d",
                    TEAL,
                ),
            )
        ],
    )
    bl = {b["flow"]: b for b in m["payment_blocks"]}.get("3-way, invoice before GR", {})
    names = dict(zip(sod["rule_id"], sod["rule_name"], strict=True))
    sod_lines = "\n".join(
        f"- {r['rule_id']} ({names.get(r['rule_id'], '')}): "
        f"`{r['person']}` on {r['n_items']:,} items"
        for r in m["sod_top_person_by_rule"]
    )

    return f"""# Findings

*Generated by `make report` from `reports/metrics.json`. Do not edit by hand.*
Data: BPI Challenge 2019 ({m["dataset"]["licence"]}), {o["n_items"]:,} purchase order items in
scope, {o["n_events"]:,} events. Money values are scaled by the data owner, so only shares of
value are reported.

## 1. After-the-fact buying is {pct(d["invoice_before_po_value_share"])} of order value

{o["n_invoice_before_po"]:,} items ({pct(o["invoice_before_po_rate"])} of items that expect an
invoice) carry a vendor invoice dated before the purchase order item. Some spend areas are far
above the average.

{c1}

**Decision:** treat these areas as candidates for framework agreements or catalogue ordering.

## 2. Ten vendors cause {pct(vend["top10_vendor_share"], 0)} of it

One vendor alone, `{vend["top_vendor"]}`, accounts for {pct(vend["top_vendor_share"], 0)} of all
after-the-fact items ({vend["top_vendor_n_invoice_before_po"]:,} of its
{vend["top_vendor_n_items"]:,} items).

{c2}

**Decision:** start with the top ten vendors; fixing a handful of relationships removes most cases.

## 3. {o["n_sod_conflict_items"]:,} items break segregation of duties

{pct(d["sod_item_share"])} of items, {m["n_sod_people"]} named users. The user with most conflicts
per rule:

{sod_lines}

{c3}

**Decision:** review the roles of the few users who hold most conflicts, then build the rules
into role design.

## 4. Reworked items take {n0(d["rework_extra_median_days"])} days longer

{pct(o["rework_rate"])} of items are changed, cancelled or reversed after creation. Their median
time from order to payment is {n0(o["median_days_po_to_payment_rework"])} days against
{n0(o["median_days_po_to_payment_no_rework"])} days for the rest. Part of the gap is the mix of
spend areas, so compare within an area before blaming the rework.

{c4}

**Decision:** find out why quantities change after ordering before automating anything.

## 5. The process is fairly standard

{pct(v["top_variant_share"])} of items follow the single most common path, and
{v["variants_for_80pct"]} of {v["n_variants"]:,} paths cover 80% of items.
{pct(o["clean_rate"])} of paid items went straight through.

{c5}

## 6. Payment blocks slow payment down

{pct(bl.get("blocked_share", 0), 0)} of paid 3-way items with invoice before goods receipt had a
payment block lifted. Much of the time from invoice to payment may be agreed payment terms,
which the log does not contain, so this is a question for accounts payable, not yet a bottleneck.

{c6}

## 7. Spend is concentrated

{par["n_class_a"]} of {par["n_vendors"]:,} vendors (class A) hold
{pct(par["class_a_value_share"], 0)} of order value; the top ten hold
{pct(par["top10_value_share"])}.

## Limits

Names are anonymised and amounts scaled. One company code holds almost all items, so the
analysis uses spend areas and vendors. {o["n_items_excluded_bad_dates"]} items with impossible
dates are left out. The log has no contracts, prices per unit, payment terms or due dates, so
savings, price variance and on-time delivery are not measured.
"""


def main(argv: list[str] | None = None) -> None:
    argv = argv if argv is not None else sys.argv[1:]
    reports = Path(argv[0]) if argv else reports_dir()
    out = Path(argv[1]) if len(argv) > 1 else ROOT / "analysis"
    out.mkdir(parents=True, exist_ok=True)
    (out / "insights.md").write_text(build(reports, out), encoding="utf-8")
    print(f"Wrote {out / 'insights.md'}")


if __name__ == "__main__":
    main()
