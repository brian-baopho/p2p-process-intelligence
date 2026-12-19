"""Build ``mini_bpic2019.xes``: 11 hand-made purchase items in the exact BPI Challenge 2019
XES layout, each one written to trigger (or not trigger) one rule.

Every KPI the pipeline computes on this file was worked out by hand first, and
``tests/test_pipeline.py`` checks the code against those hand results. Run
``python tests/fixtures/make_fixture.py`` to rebuild the file after changing a scenario.

Scenario                         | item category          | expected flags
-------------------------------- | ---------------------- | -------------------------------
C01 clean                        | 3-way, invoice after GR| clean, cycle 20 d
C02 invoice dated before PO      | 3-way, invoice after GR| invoice_before_po, cycle 10 d
C03 invoice cleared before GR    | 3-way, invoice before GR| paid_before_gr, cycle 5 d
C04 clean                        | 2-way                  | clean, cycle 14 d
C05 price changed after PO       | 3-way, invoice after GR| rework, cycle 40 d
C06 same person ordered+received | 3-way, invoice after GR| sod conflict, cycle 30 d
C07 still open (no clearing)     | 3-way, invoice after GR| not completed
C08 consignment                  | consignment            | excluded from flow KPIs
C09 broken 1948 timestamp        | 2-way                  | out of analysis period
C10 clean with payment block     | 3-way, invoice before GR| clean, cycle 15 d
C11 batch user ordered+received  | 3-way, invoice after GR| clean (batch is not a person)
"""

from __future__ import annotations

from datetime import datetime, timedelta
from pathlib import Path
from xml.sax.saxutils import quoteattr

BASE = datetime(2018, 3, 1, 9, 0)
CATS = {
    "after": ("3-way match, invoice after GR", True, True, "Standard"),
    "before": ("3-way match, invoice before GR", False, True, "Standard"),
    "2way": ("2-way match", False, False, "Service"),
    "consign": ("Consignment", False, True, "Consignment"),
}
PO = "Create Purchase Order Item"
GR = "Record Goods Receipt"
VI = "Vendor creates invoice"
IR = "Record Invoice Receipt"
CL = "Clear Invoice"

# (case, po, item, category, company, vendor, value, [(activity, day, user), ...])
ITEMS = [
    (
        "C01",
        "4500000001",
        "00010",
        "after",
        "companyID_0000",
        "vendorID_0001",
        1000.0,
        [
            (PO, 0, "user_001"),
            (GR, 4, "user_002"),
            (VI, 5, "NONE"),
            (IR, 6, "user_003"),
            (CL, 20, "batch_00"),
        ],
    ),
    (
        "C02",
        "4500000001",
        "00020",
        "after",
        "companyID_0000",
        "vendorID_0001",
        500.0,
        [
            (VI, -3, "NONE"),
            (PO, 0, "user_001"),
            (GR, 1, "user_002"),
            (IR, 2, "user_003"),
            (CL, 10, "batch_00"),
        ],
    ),
    (
        "C03",
        "4500000003",
        "00010",
        "before",
        "companyID_0001",
        "vendorID_0002",
        2000.0,
        [
            (PO, 0, "user_004"),
            (VI, 2, "NONE"),
            (IR, 3, "user_003"),
            (CL, 5, "batch_00"),
            (GR, 8, "user_005"),
        ],
    ),
    (
        "C04",
        "4500000004",
        "00010",
        "2way",
        "companyID_0001",
        "vendorID_0003",
        300.0,
        [(PO, 0, "user_004"), (VI, 3, "NONE"), (IR, 4, "user_003"), (CL, 14, "batch_00")],
    ),
    (
        "C05",
        "4500000005",
        "00010",
        "after",
        "companyID_0000",
        "vendorID_0002",
        4000.0,
        [
            (PO, 0, "user_001"),
            ("Change Price", 1, "user_001"),
            (GR, 10, "user_002"),
            (VI, 11, "NONE"),
            (IR, 12, "user_003"),
            (CL, 40, "batch_00"),
        ],
    ),
    (
        "C06",
        "4500000006",
        "00010",
        "after",
        "companyID_0002",
        "vendorID_0003",
        800.0,
        [
            (PO, 0, "user_007"),
            (GR, 2, "user_007"),
            (VI, 3, "NONE"),
            (IR, 4, "user_008"),
            (CL, 30, "batch_00"),
        ],
    ),
    (
        "C07",
        "4500000007",
        "00010",
        "after",
        "companyID_0002",
        "vendorID_0001",
        150.0,
        [(PO, 0, "user_001"), (GR, 5, "user_002")],
    ),
    (
        "C08",
        "4500000008",
        "00010",
        "consign",
        "companyID_0000",
        "vendorID_0004",
        600.0,
        [(PO, 0, "user_001"), (GR, 3, "user_002")],
    ),
    (
        "C09",
        "4500000009",
        "00010",
        "2way",
        "companyID_0001",
        "vendorID_0003",
        900.0,
        [(PO, 0, "user_004"), (VI, None, "NONE"), (IR, 4, "user_003"), (CL, 9, "batch_00")],
    ),
    (
        "C10",
        "4500000010",
        "00010",
        "before",
        "companyID_0001",
        "vendorID_0002",
        1200.0,
        [
            (PO, 0, "user_004"),
            (GR, 2, "user_005"),
            (VI, 3, "NONE"),
            (IR, 4, "user_003"),
            ("Remove Payment Block", 10, "batch_01"),
            (CL, 15, "batch_00"),
        ],
    ),
    (
        "C11",
        "4500000011",
        "00010",
        "after",
        "companyID_0002",
        "vendorID_0004",
        250.0,
        [
            (PO, 0, "batch_02"),
            (GR, 1, "batch_02"),
            (VI, 2, "NONE"),
            (IR, 3, "user_009"),
            (CL, 9, "batch_00"),
        ],
    ),
]


def ts(day: int | None) -> str:
    # One timestamp is deliberately broken (1948), like the outliers in the real log.
    if day is None:
        return "1948-01-26T23:59:00.000+01:00"
    # Write in Amsterdam winter time (+01:00) to test the UTC conversion.
    return (BASE + timedelta(days=day)).strftime("%Y-%m-%dT%H:%M:%S.000+01:00")


def build() -> str:
    out = [
        '<?xml version="1.0" encoding="UTF-8" ?>',
        '<log xes.version="1849-2016" xes.features="nested-attributes" '
        'xmlns="http://www.xes-standard.org/">',
        '  <extension name="Concept" prefix="concept" uri="http://www.xes-standard.org/concept.xesext"/>',
        '  <global scope="trace"><string key="concept:name" value="__INVALID__"/></global>',
        '  <classifier name="Activity" keys="concept:name"/>',
        '  <string key="concept:name" value="mini BPIC 2019 fixture"/>',
    ]
    n = 0
    for case, po, item, cat, company, vendor, value, events in ITEMS:
        label, gr_iv, gr, item_type = CATS[cat]
        attrs = [
            ("string", "concept:name", f"{po}_{item}"),
            ("string", "Purchasing Document", po),
            ("string", "Item", item),
            ("string", "Item Type", item_type),
            ("boolean", "GR-Based Inv. Verif.", str(gr_iv).lower()),
            ("boolean", "Goods Receipt", str(gr).lower()),
            ("string", "Source", "sourceSystemID_0000"),
            ("string", "Purch. Doc. Category name", "Purchase order"),
            ("string", "Company", company),
            ("string", "Spend classification text", "NPR"),
            ("string", "Spend area text", "Packaging"),
            ("string", "Sub spend area text", f"Scenario {case}"),
            ("string", "Vendor", vendor),
            ("string", "Name", vendor.replace("vendorID", "vendor")),
            ("string", "Document Type", "Standard PO"),
            ("string", "Item Category", label),
        ]
        out.append("  <trace>")
        out += [f"    <{t} key={quoteattr(k)} value={quoteattr(v)}/>" for t, k, v in attrs]
        for activity, day, user in events:
            n += 1
            amount = value if activity in (PO, GR, IR, VI, CL) else 0.0
            out += [
                "    <event>",
                f'      <string key="org:resource" value={quoteattr(user)}/>',
                f'      <string key="concept:name" value={quoteattr(activity)}/>',
                f'      <string key="User" value={quoteattr(user)}/>',
                f'      <date key="time:timestamp" value="{ts(day)}"/>',
                f'      <float key="Cumulative net worth (EUR)" value="{amount}"/>',
                "    </event>",
            ]
        out.append("  </trace>")
    out.append("</log>")
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    path = Path(__file__).with_name("mini_bpic2019.xes")
    path.write_text(build(), encoding="utf-8")
    print(f"wrote {path}")
