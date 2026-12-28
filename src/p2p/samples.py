"""Cut three sample files out of the public log, to try "your own file" in the web app.

Nothing in them is made up: every row is an event or an item of the BPI Challenge 2019 log. Each
file holds *all* items of two spend areas that were ordered in three to six months, so that
there is a trend to see, written the way companies really export their purchasing data:

================= ================================================ ===========================
file              looks like                                       what the web app gets
================= ================================================ ===========================
event-log.csv     event log, one row per step, English headers     all four checks
bestellungen.xlsx German list, one row per order item, real dates  all four checks
sap-ekbe.xlsx     SAP order history (EKBE) with the long German    all but "paid before goods":
                  titles, order date and vendor joined in          EKBE knows no payments
================= ================================================ ===========================

- The log's user codes are replaced by neutral labels: people become P01, P02 ... by how often
  the file names them, jobs become Batch 1, Batch 2 ...; "NONE" becomes an empty cell.
- Dates are the log's own, in UTC, so that a file gives the same result as the warehouse.
- What the log does not know is left out or empty: document numbers, quantities, delivery notes.
- Every run writes the same bytes: fixed order, fixed time stamps inside the workbooks.

    python -m p2p.samples
"""

from __future__ import annotations

import csv
import io
import zipfile
from collections import Counter, defaultdict
from collections.abc import Callable
from datetime import date, datetime
from itertools import zip_longest
from pathlib import Path
from typing import NamedTuple
from xml.sax.saxutils import escape

import duckdb

from p2p.paths import ROOT, warehouse_path

SAMPLES = ROOT / "web" / "public" / "samples"
SOURCE = (
    "Excerpt of the BPI Challenge 2019 log by Boudewijn van Dongen, 4TU.ResearchData, "
    "doi:10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1, CC BY 4.0. User codes replaced."
)


class Slice(NamedTuple):
    """All items of these spend areas ordered from the first day up to (not on) the last."""

    areas: list[str]
    start: str
    end: str


LOG = Slice(["Marketing", "Enterprise Services"], "2018-01-01", "2018-07-01")
LIST = Slice(["Trading & End Products", "CAPEX & SOCS"], "2018-01-01", "2018-04-01")
HISTORY = Slice(["CAPEX & SOCS", "Others"], "2018-03-01", "2018-07-01")

IN_SLICE = """i.in_scope and list_contains(?, i.spend_area)
    and i.po_created_at >= ?::timestamp and i.po_created_at < ?::timestamp"""
ITEMS_SQL = f"""
select i.case_id, i.po_id, i.item_no, i.vendor_id, i.spend_area, i.item_type, i.flow,
    i.item_value_units, i.n_rework_events, i.po_created_at, i.first_goods_receipt_at,
    i.first_vendor_invoice_at, i.first_invoice_booked_at, i.first_cleared_at
from fct_items i where {IN_SLICE} order by i.case_id
"""
EVENTS_SQL = f"""
select e.case_id, e.activity, e.event_ts, e.resource, e.resource_kind
from stg_events e join fct_items i using (case_id) where {IN_SLICE}
order by e.case_id, e.event_seq
"""


class Item(NamedTuple):
    case_id: str
    po: str
    no: str
    vendor: str
    area: str
    type: str
    flow: str
    value: float
    changes: int
    ordered: datetime
    goods: datetime | None
    bill: datetime | None
    booked: datetime | None
    paid: datetime | None


class User(NamedTuple):
    code: str
    kind: str


class Event(NamedTuple):
    activity: str
    at: datetime
    who: User


Events = dict[str, list[Event]]
Rows = list[list[object]]


def load(con: duckdb.DuckDBPyConnection, part: Slice) -> tuple[list[Item], Events]:
    items = [Item(*row) for row in con.execute(ITEMS_SQL, list(part)).fetchall()]
    events: Events = defaultdict(list)
    for case_id, activity, at, *user in con.execute(EVENTS_SQL, list(part)).fetchall():
        events[case_id].append(Event(activity, at, User(*user)))
    return items, events


def anonymous(rows: Rows) -> Rows:
    """The same rows with a neutral label for each user; whoever is named most often is P01."""
    count = Counter(cell for row in rows for cell in row if isinstance(cell, User))
    ranked = sorted(count, key=lambda u: (-count[u], u))
    persons = [u for u in ranked if u.kind == "person"]
    batches = [u for u in ranked if u.kind == "batch"]
    width = max(2, len(str(len(persons))))
    labels = {u: f"P{n:0{width}}" for n, u in enumerate(persons, 1)}
    labels |= {u: f"Batch {n}" for n, u in enumerate(batches, 1)}
    return [[labels.get(c) if isinstance(c, User) else c for c in row] for row in rows]


# --- the three files ----------------------------------------------------------------------


LOG_COLUMNS = [
    "Purchase order",
    "Item",
    "Vendor",
    "Spend area",
    "Matching",
    "Activity",
    "Time",
    "User",
]


def event_log(items: list[Item], events: Events) -> bytes:
    rows: Rows = []
    for i in items:
        for e in events[i.case_id]:
            at = e.at.strftime("%Y-%m-%d %H:%M")
            rows.append([i.po, int(i.no), i.vendor, i.area, i.flow, e.activity, at, e.who])
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(LOG_COLUMNS)
    writer.writerows(anonymous(rows))
    return out.getvalue().encode()


GERMAN = {
    "3-way, invoice before GR": "3-Wege-Abgleich, Rechnung vor Wareneingang",
    "3-way, invoice after GR": "3-Wege-Abgleich, Rechnung nach Wareneingang",
    "2-way": "2-Wege-Abgleich",
    "Consignment": "Konsignation",
    "Standard": "Normal",
    "Service": "Dienstleistung",
    "Subcontracting": "Lohnbearbeitung",
    "Third-party": "Strecke",
    "Limit": "Limit",
}
LIST_COLUMNS = [
    ("Bestellnummer", 14),
    ("Position", 9),
    ("Lieferant", 15),
    ("Warengruppe", 24),
    ("Positionstyp", 16),
    ("Rechnungsprüfung", 43),
    ("Bestellwert", 12),
    ("Bestelldatum", 13),
    ("Wareneingang", 13),
    ("Rechnungsdatum", 15),
    ("Rechnung gebucht am", 20),
    ("Bezahlt am", 13),
    ("Anzahl Änderungen", 18),
    ("Bestellt von", 13),
    ("Bestellung freigegeben von", 26),
    ("Wareneingang gebucht von", 25),
    ("Rechnung gebucht von", 21),
    ("Bezahlt von", 13),
]
DUTIES = [
    "Create Purchase Order Item",
    "Release Purchase Order",
    "Record Goods Receipt",
    "Record Invoice Receipt",
    "Clear Invoice",
]


def order_list(items: list[Item], events: Events) -> bytes:
    rows: Rows = []
    for i in items:
        # A list has room for one name per duty: whoever did it first.
        first: dict[str, User] = {}
        for e in events[i.case_id]:
            first.setdefault(e.activity, e.who)
        order = [i.po, i.no, i.vendor, i.area, GERMAN[i.type], GERMAN[i.flow], i.value]
        dates = [d and d.date() for d in (i.ordered, i.goods, i.bill, i.booked, i.paid)]
        rows.append([*order, *dates, i.changes, *(first.get(duty) for duty in DUTIES)])
    return workbook("Bestellungen", LIST_COLUMNS, anonymous(rows))


HISTORY_COLUMNS = [
    ("Einkaufsbeleg", 14),
    ("Position", 9),
    ("Bestelldatum", 13),
    ("Lieferant", 15),
    ("Warengruppe", 15),
    ("Bestellung angelegt von", 23),
    ("Vorgangsart", 12),
    ("Bestellentwicklungstyp", 22),
    ("Bewegungsart", 13),
    ("Soll/Haben-Kennz.", 17),
    ("Buchungsdatum", 15),
    ("Belegdatum", 12),
    ("Angelegt von", 13),
]
# The log took its steps from these postings: VGABE, BEWTP, BWART, SHKZG.
POSTINGS = {
    "Record Goods Receipt": ("1", "E", "101", "S"),
    "Cancel Goods Receipt": ("1", "E", "102", "H"),
    "Record Service Entry Sheet": ("9", "D", None, "S"),
    "Record Invoice Receipt": ("2", "Q", None, "S"),
    "Cancel Invoice Receipt": ("2", "Q", None, "H"),
    "Record Subsequent Invoice": ("3", "N", None, "S"),
    "Cancel Subsequent Invoice": ("3", "N", None, "H"),
}
# The date on the vendor's paper is a step of its own in the log. The first paper belongs to the
# first posting, and so on; postings left over get no date.
PAPERS = {
    "Record Invoice Receipt": "Vendor creates invoice",
    "Cancel Invoice Receipt": "Vendor creates debit memo",
}


def order_history(items: list[Item], events: Events) -> bytes:
    rows: Rows = []
    for i in items:
        by_step: dict[str, list[Event]] = defaultdict(list)
        for e in events[i.case_id]:
            by_step[e.activity].append(e)
        buyer = by_step["Create Purchase Order Item"][0].who
        postings = []
        for step, codes in POSTINGS.items():
            papers = by_step[PAPERS[step]] if step in PAPERS else []
            for e, paper in zip_longest(by_step[step], papers[: len(by_step[step])]):
                postings.append((e.at, codes, paper and paper.at.date(), e.who))
        order = [i.po, i.no, i.ordered.date(), i.vendor, i.area, buyer]
        for at, codes, paper, who in sorted(postings, key=lambda p: p[0]):
            rows.append([*order, *codes, at.date(), paper, who])
    return workbook("EKBE", HISTORY_COLUMNS, anonymous(rows))


# --- a small Excel writer -----------------------------------------------------------------

MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PACKAGE = "http://schemas.openxmlformats.org/package/2006"
XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
# Styles by number: 0 plain, 1 day as TT.MM.JJJJ, 2 bold header.
STYLES = f"""{XML}<styleSheet xmlns="{MAIN}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>"""
DAY_ONE = date(1899, 12, 30)


def _letter(column: int) -> str:
    return chr(65 + column) if column < 26 else _letter(column // 26 - 1) + _letter(column % 26)


def workbook(title: str, columns: list[tuple[str, int]], rows: Rows) -> bytes:
    """An .xlsx file with one sheet: text as shared strings, days as real Excel dates."""
    texts: dict[str, int] = {}
    cells = 0

    def cell(at: str, value: object, style: str = "") -> str:
        nonlocal cells
        if isinstance(value, date):
            return f'<c r="{at}" s="1"><v>{(value - DAY_ONE).days}</v></c>'
        if isinstance(value, (int, float)):
            return f'<c r="{at}"><v>{int(value) if value == int(value) else value}</v></c>'
        cells += 1
        number = texts.setdefault(str(value), len(texts))
        return f'<c r="{at}"{style} t="s"><v>{number}</v></c>'

    letters = [_letter(c) for c in range(len(columns))]
    lines = []
    header = "".join(
        cell(f"{a}1", name, ' s="2"') for a, (name, _) in zip(letters, columns, strict=True)
    )
    lines.append(f'<row r="1">{header}</row>')
    for n, row in enumerate(rows, 2):
        filled = zip(letters, row, strict=True)
        body = "".join(cell(f"{a}{n}", v) for a, v in filled if v is not None)
        lines.append(f'<row r="{n}">{body}</row>')

    widths = "".join(
        f'<col min="{n}" max="{n}" width="{width}" customWidth="1"/>'
        for n, (_, width) in enumerate(columns, 1)
    )
    strings = "".join(f"<si><t>{escape(text)}</t></si>" for text in texts)
    kind = "application/vnd.openxmlformats-officedocument.spreadsheetml"
    files = {
        "[Content_Types].xml": f"""{XML}<Types xmlns="{PACKAGE}/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="{kind}.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="{kind}.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="{kind}.styles+xml"/>
<Override PartName="/xl/sharedStrings.xml" ContentType="{kind}.sharedStrings+xml"/>
<Override PartName="/docProps/core.xml" \
ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>""",
        "_rels/.rels": f"""{XML}<Relationships xmlns="{PACKAGE}/relationships">
<Relationship Id="rId1" Type="{OFFICE}/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="{PACKAGE}/relationships/metadata/core-properties" \
Target="docProps/core.xml"/>
</Relationships>""",
        "docProps/core.xml": f"""{XML}<cp:coreProperties \
xmlns:cp="{PACKAGE}/metadata/core-properties" \
xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>{escape(title)}</dc:title>\
<dc:description>{escape(SOURCE)}</dc:description></cp:coreProperties>""",
        "xl/workbook.xml": f"""{XML}<workbook xmlns="{MAIN}" xmlns:r="{OFFICE}">\
<bookViews><workbookView/></bookViews>\
<sheets><sheet name="{escape(title)}" sheetId="1" r:id="rId1"/></sheets></workbook>""",
        "xl/_rels/workbook.xml.rels": f"""{XML}<Relationships xmlns="{PACKAGE}/relationships">
<Relationship Id="rId1" Type="{OFFICE}/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="{OFFICE}/styles" Target="styles.xml"/>
<Relationship Id="rId3" Type="{OFFICE}/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>""",
        "xl/styles.xml": STYLES,
        "xl/sharedStrings.xml": f"""{XML}<sst xmlns="{MAIN}" count="{cells}" \
uniqueCount="{len(texts)}">{strings}</sst>""",
        "xl/worksheets/sheet1.xml": f"""{XML}<worksheet xmlns="{MAIN}">\
<dimension ref="A1:{letters[-1]}{len(lines)}"/><sheetViews><sheetView workbookViewId="0">\
<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>\
<cols>{widths}</cols><sheetData>{"".join(lines)}</sheetData></worksheet>""",
    }
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, text in files.items():
            info = zipfile.ZipInfo(name, (2019, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 0
            z.writestr(info, text.encode(), compresslevel=9)
    return out.getvalue()


FILES: dict[str, tuple[Slice, Callable[[list[Item], Events], bytes]]] = {
    "event-log.csv": (LOG, event_log),
    "bestellungen.xlsx": (LIST, order_list),
    "sap-ekbe.xlsx": (HISTORY, order_history),
}


def write(warehouse: Path, out_dir: Path = SAMPLES) -> list[Path]:
    """Write all three files."""
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = [out_dir / name for name in FILES]
    con = duckdb.connect(str(warehouse), read_only=True)
    try:
        for path, (part, render) in zip(paths, FILES.values(), strict=True):
            path.write_bytes(render(*load(con, part)))
    finally:
        con.close()
    return paths


if __name__ == "__main__":
    for path in write(warehouse_path()):
        print(f"{path.relative_to(ROOT)}: {path.stat().st_size / 1024:.0f} KB")
