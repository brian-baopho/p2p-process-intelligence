"""Stream an IEEE XES event log into two Parquet tables.

* ``items.parquet``  - one row per trace. In BPI Challenge 2019 a trace (case) is a
  purchase order *item* (document number + item number), not a whole order.
* ``events.parquet`` - one row per event, linked to its item by ``case_id``.

The 695 MB file is parsed with ``lxml.iterparse`` and every finished ``<trace>`` is
cleared from memory, so memory use stays flat no matter how big the log is.
A small ``ingest_profile.json`` records what was seen (attribute keys, counts), so
surprises in the raw data are visible instead of silently dropped.
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
from lxml import etree

from p2p.paths import processed_dir, raw_dir

# XES trace attribute key -> column name in items.parquet
ITEM_COLUMNS = {
    "concept:name": "case_id",
    "Purchasing Document": "po_id",
    "Item": "item_no",
    "Item Type": "item_type",
    "GR-Based Inv. Verif.": "gr_based_iv",
    "Goods Receipt": "goods_receipt",
    "Source": "source_system",
    "Purch. Doc. Category name": "doc_category",
    "Company": "company_id",
    "Spend classification text": "spend_class",
    "Spend area text": "spend_area",
    "Sub spend area text": "sub_spend_area",
    "Vendor": "vendor_id",
    "Name": "vendor_name",
    "Document Type": "document_type",
    "Item Category": "item_category",
}

# XES event attribute key -> column name in events.parquet
EVENT_COLUMNS = {
    "id": "event_id",
    "concept:name": "activity",
    "org:resource": "resource",
    "User": "user_name",
    "time:timestamp": "ts_utc",
    "Cumulative net worth (EUR)": "net_worth_eur",
}

ITEM_SCHEMA = pa.schema(
    [
        (col, pa.bool_() if col in {"gr_based_iv", "goods_receipt"} else pa.string())
        for col in ITEM_COLUMNS.values()
    ]
)
EVENT_SCHEMA = pa.schema(
    [
        ("case_id", pa.string()),
        ("event_index", pa.int32()),
        ("event_id", pa.string()),
        ("activity", pa.string()),
        ("resource", pa.string()),
        ("user_name", pa.string()),
        ("ts_utc", pa.timestamp("us", tz="UTC")),
        ("net_worth_eur", pa.float64()),
    ]
)

BATCH_EVENTS = 200_000


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def _value(el: etree._Element):
    kind = _local(el.tag)
    raw = el.get("value")
    if raw is None:
        return None
    if kind == "date":
        return parse_xes_date(raw)
    if kind == "float":
        return float(raw)
    if kind == "int":
        return int(raw)
    if kind == "boolean":
        return raw.strip().lower() == "true"
    return raw


def parse_xes_date(raw: str) -> datetime:
    """Parse an XES date (ISO 8601, usually with offset) and return it in UTC."""
    text = raw.strip().replace("Z", "+00:00")
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:  # XES allows local time without offset; treat as UTC
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


class _Writer:
    def __init__(self, path: Path, schema: pa.Schema):
        self.schema = schema
        self.writer = pq.ParquetWriter(path, schema, compression="zstd")
        self.rows: list[dict] = []

    def add(self, row: dict) -> None:
        self.rows.append(row)

    def flush(self) -> None:
        if self.rows:
            self.writer.write_table(pa.Table.from_pylist(self.rows, schema=self.schema))
            self.rows = []

    def close(self) -> None:
        self.flush()
        self.writer.close()


def ingest(xes_path: Path, out_dir: Path) -> dict:
    """Convert ``xes_path`` into Parquet files in ``out_dir``; return the ingest profile."""
    out_dir.mkdir(parents=True, exist_ok=True)
    items = _Writer(out_dir / "items.parquet", ITEM_SCHEMA)
    events = _Writer(out_dir / "events.parquet", EVENT_SCHEMA)

    trace_keys: Counter[str] = Counter()
    event_keys: Counter[str] = Counter()
    n_traces = n_events = 0

    depth = 0
    in_trace = in_event = False
    trace_attrs: dict = {}
    trace_events: list[dict] = []
    event_attrs: dict = {}

    for action, el in etree.iterparse(str(xes_path), events=("start", "end"), huge_tree=True):
        tag = _local(el.tag)
        if action == "start":
            depth += 1
            if tag == "trace" and depth == 2:
                in_trace, trace_attrs, trace_events = True, {}, []
            elif tag == "event" and in_trace and depth == 3:
                in_event, event_attrs = True, {}
            continue

        # action == "end"
        if in_event and depth == 4:
            key = el.get("key")
            if key is not None:
                event_attrs[key] = _value(el)
        elif in_trace and not in_event and depth == 3 and tag != "event":
            key = el.get("key")
            if key is not None:
                trace_attrs[key] = _value(el)
        elif tag == "event" and in_event and depth == 3:
            event_keys.update(event_attrs.keys())
            trace_events.append(event_attrs)
            in_event = False
        elif tag == "trace" and in_trace and depth == 2:
            trace_keys.update(trace_attrs.keys())
            case_id = trace_attrs.get("concept:name")
            items.add({col: trace_attrs.get(key) for key, col in ITEM_COLUMNS.items()})
            for idx, ev in enumerate(trace_events):
                row = {col: ev.get(key) for key, col in EVENT_COLUMNS.items()}
                row["case_id"] = case_id
                row["event_index"] = idx
                if row["net_worth_eur"] is not None:
                    row["net_worth_eur"] = float(row["net_worth_eur"])
                for col in ("event_id", "activity", "resource", "user_name"):
                    if row[col] is not None:
                        row[col] = str(row[col])
                events.add(row)
            n_traces += 1
            n_events += len(trace_events)
            if len(events.rows) >= BATCH_EVENTS:
                events.flush()
                items.flush()
            in_trace = False
            el.clear()
            parent = el.getparent()
            if parent is not None:
                while el.getprevious() is not None:
                    del parent[0]
        depth -= 1

    items.close()
    events.close()

    profile = {
        "source_file": xes_path.name,
        "traces": n_traces,
        "events": n_events,
        "trace_attribute_keys": dict(sorted(trace_keys.items())),
        "event_attribute_keys": dict(sorted(event_keys.items())),
        "unmapped_trace_keys": sorted(set(trace_keys) - set(ITEM_COLUMNS)),
        "unmapped_event_keys": sorted(set(event_keys) - set(EVENT_COLUMNS)),
    }
    (out_dir / "ingest_profile.json").write_text(json.dumps(profile, indent=2))
    return profile


def main(argv: list[str] | None = None) -> None:
    argv = argv if argv is not None else sys.argv[1:]
    xes = Path(argv[0]) if argv else raw_dir() / "BPI_Challenge_2019.xes"
    out = Path(argv[1]) if len(argv) > 1 else processed_dir()
    profile = ingest(xes, out)
    print(f"Ingested {profile['traces']:,} items and {profile['events']:,} events into {out}")
    if profile["unmapped_trace_keys"] or profile["unmapped_event_keys"]:
        print("Unmapped keys:", profile["unmapped_trace_keys"], profile["unmapped_event_keys"])


if __name__ == "__main__":
    main()
