"""Pack every purchase order item into five small binary files for the web app.

The web app counts items, not aggregates: any question, filter or "what if" is answered by
walking over all in-scope items in the browser. To make that quick to download, the items are
sorted so that equal values sit next to each other, stored column by column, and split by how
soon the app needs them:

========== ============================================================= ==================
file       what it holds                                                 needed for
========== ============================================================= ==================
core.bin   spend area, vendor, item type, flow, the four checks, paid    first screen, counts
paths.bin  which path each item took, sub area, document type, company   paths, rework kinds
times.bin  order, goods, invoice, booking and payment time to the minute  days, months
values.bin item value (anonymised units, not euros)                      value shares
steps.bin  day of every step, order number and item number               one item's history
========== ============================================================= ==================

No user ids are written: the segregation-of-duties result is a flag per item plus a few totals.

File layout: ``P2PK``, the header length (uint32, little endian), a JSON header, then the
columns one after the other. A column is a list of whole numbers, stored as differences
(``delta``), with the sign folded into the lowest bit (``zigzag``), and split into byte planes
(``width``) so that general-purpose compression works well. ``web/src/data/pack.ts`` reads it.
"""

from __future__ import annotations

import json
import sys
import zlib
from pathlib import Path

import duckdb
import numpy as np

from p2p.paths import ROOT, reports_dir, warehouse_path

WEB_PACK = ROOT / "web" / "src" / "pack"
MAGIC = b"P2PK"
FILES = ("core", "paths", "times", "values", "steps")

# Minutes are counted from here; no in-scope event is older (dbt: has_implausible_date).
EPOCH = np.datetime64("2017-01-01T00:00", "m")
# The checks, one bit each. The order is part of the file format.
CHECKS = {
    "changed": "has_rework",
    "early": "invoice_before_po",
    "duties": "has_sod_conflict",
    "prepaid": "paid_before_goods_receipt",
}
PAID_BIT = 4
RULE_SHIFT = 8

ITEMS_SQL = """
select
    i.case_id, i.po_id, i.item_no::int as item_no, i.vendor_id, i.spend_area, i.spend_class,
    i.sub_spend_area, i.item_type, i.flow, i.document_type, i.company_id, i.variant_id,
    i.item_value_units::bigint as item_value_units,
    i.has_rework, i.invoice_before_po, i.has_sod_conflict, i.paid_before_goods_receipt,
    i.first_cleared_at is not null as is_paid,
    coalesce(s.rules, 0) as rules,
    i.po_created_at, i.first_goods_receipt_at, i.first_vendor_invoice_at,
    i.first_invoice_booked_at, i.first_cleared_at
from fct_items i
left join (
    select case_id, sum(distinct 1 << (right(rule_id, 1)::int - 1))::int as rules
    from int_sod_conflicts group by case_id
) s using (case_id)
where i.in_scope
"""


def column(name: str, values, *, try_delta: bool = True) -> tuple[dict, bytes]:
    """Encode whole numbers; keeps whichever of plain and differences compresses better."""
    plain = np.asarray(values, dtype=np.int64)

    def encode(v: np.ndarray, delta: bool) -> tuple[dict, bytes]:
        zigzag = bool(len(v)) and int(v.min()) < 0
        if zigzag:
            v = (v << 1) ^ (v >> 63)
        top = int(v.max()) if len(v) else 0
        width = max(1, (top.bit_length() + 7) // 8)
        planes = [((v >> (8 * b)) & 255).astype(np.uint8).tobytes() for b in range(width)]
        head = {"name": name, "n": len(v), "width": width}
        if delta:
            head["delta"] = 1
        if zigzag:
            head["zigzag"] = 1
        return head, b"".join(planes)

    options = [encode(plain, False)]
    if try_delta and len(plain) > 1:
        options.append(encode(np.diff(plain, prepend=0), True))
    return min(options, key=lambda o: len(zlib.compress(o[1], 6)))


def dumps(meta: dict, columns: list[tuple[dict, bytes]]) -> bytes:
    head = json.dumps(
        {**meta, "columns": [c[0] for c in columns]}, ensure_ascii=False, separators=(",", ":")
    ).encode()
    return MAGIC + len(head).to_bytes(4, "little") + head + b"".join(c[1] for c in columns)


def loads(blob: bytes) -> tuple[dict, dict[str, np.ndarray]]:
    """Read a file back. The tests use it to check the committed pack against the metrics."""
    if blob[:4] != MAGIC:
        raise ValueError("Not an item pack")
    size = int.from_bytes(blob[4:8], "little")
    meta = json.loads(blob[8 : 8 + size])
    at, out = 8 + size, {}
    for c in meta["columns"]:
        n = c["n"]
        v = np.zeros(n, dtype=np.int64)
        for b in range(c["width"]):
            v |= np.frombuffer(blob, np.uint8, n, at).astype(np.int64) << (8 * b)
            at += n
        if c.get("zigzag"):
            v = (v >> 1) ^ -(v & 1)
        out[c["name"]] = np.cumsum(v) if c.get("delta") else v
    return meta, out


def _by_size(series) -> list[str]:
    """Distinct values, most frequent first, so that common codes are small numbers."""
    counts = series.fillna("").value_counts()
    return sorted(counts.index, key=lambda k: (-int(counts[k]), k))


def _codes(series, names: list[str]) -> np.ndarray:
    where = {name: i for i, name in enumerate(names)}
    return series.fillna("").map(where).to_numpy(dtype=np.int64)


def _minutes(series) -> np.ndarray:
    """Minutes since EPOCH, -1 where the step never happened."""
    t = series.to_numpy(dtype="datetime64[m]")
    return np.where(np.isnat(t), -1, (t - EPOCH).astype(np.int64))


def _median_days(vendor: np.ndarray, days: np.ndarray, keep: np.ndarray, n: int) -> list[int]:
    out = [-1] * n
    order = np.argsort(vendor[keep], kind="stable")
    v, d = vendor[keep][order], days[keep][order]
    edges = np.flatnonzero(np.r_[True, v[1:] != v[:-1], True]) if len(v) else np.array([0])
    for a, b in zip(edges[:-1], edges[1:], strict=True):
        out[int(v[a])] = int(round(float(np.median(d[a:b]))))
    return out


def build(db: Path | None = None, metrics: dict | None = None) -> dict[str, bytes]:
    con = duckdb.connect(str(db or warehouse_path()), read_only=True)
    df = con.execute(ITEMS_SQL).df()
    if metrics is None:
        metrics = json.loads((reports_dir() / "metrics.json").read_text(encoding="utf-8"))

    names = {
        "vendors": _by_size(df["vendor_id"]),
        "areas": _by_size(df["spend_area"]),
        "types": _by_size(df["item_type"]),
        "flows": _by_size(df["flow"]),
        "subareas": _by_size(df["sub_spend_area"]),
        "documents": _by_size(df["document_type"]),
        "companies": _by_size(df["company_id"]),
    }
    df["c_area"] = _codes(df["spend_area"], names["areas"])
    df["c_vendor"] = _codes(df["vendor_id"], names["vendors"])
    df["c_type"] = _codes(df["item_type"], names["types"])
    df["c_flow"] = _codes(df["flow"], names["flows"])
    bits = sum(df[col].to_numpy(dtype=np.int64) << b for b, col in enumerate(CHECKS.values()))
    df["c_bits"] = (
        bits
        | (df["is_paid"].to_numpy(dtype=np.int64) << PAID_BIT)
        | (df["rules"].to_numpy(dtype=np.int64) << RULE_SHIFT)
    )
    key = ["c_area", "c_vendor", "c_type", "c_flow", "c_bits"]
    df = df.sort_values([*key, "po_created_at", "po_id", "item_no"], kind="stable")
    df = df.reset_index(drop=True)
    n = len(df)

    k = df[key].to_numpy()
    starts = np.flatnonzero(np.r_[True, (k[1:] != k[:-1]).any(axis=1)])
    vendor = k[:, 1]
    po = _minutes(df["po_created_at"])
    goods = _minutes(df["first_goods_receipt_at"])
    bill = _minutes(df["first_vendor_invoice_at"])
    nv = len(names["vendors"])
    first_day = int(po.min() // 1440)
    area_class = df.groupby("c_area")["spend_class"].first().fillna("").tolist()

    core = dumps(
        {
            "n": n,
            "generated_at": metrics["generated_at"],
            "dataset": metrics["dataset"],
            "epoch": str(EPOCH),
            "vendors": [int(v.rsplit("_", 1)[1]) for v in names["vendors"]],
            "areas": names["areas"],
            "area_class": area_class,
            "types": names["types"],
            "flows": names["flows"],
            "first_order_day": first_day,
            "overview": metrics["overview"],
            "variants": metrics["variants"],
            "duties": _duties(con, metrics),
        },
        [
            column("count", np.diff(np.r_[starts, n]), try_delta=False),
            column("area", k[starts, 0]),
            column("vendor", vendor[starts]),
            column("type", k[starts, 2], try_delta=False),
            column("flow", k[starts, 3], try_delta=False),
            column("bits", k[starts, 4], try_delta=False),
            # Enough to draw the first screen before the times arrive.
            column("vendor_wait", _median_days(vendor, (goods - po) / 1440, goods >= po, nv)),
            column(
                "vendor_early",
                _median_days(vendor, (po - bill) / 1440, (bill >= 0) & (bill < po), nv),
            ),
            column("orders_per_day", np.bincount(po // 1440 - first_day)),
        ],
    )

    steps, variant_names, variant_steps = _variants(con)
    v_index = {name: i for i, name in enumerate(variant_names)}
    paths = dumps(
        {
            "subareas": names["subareas"],
            "documents": names["documents"],
            "companies": names["companies"],
            "activities": steps,
        },
        [
            column("variant", df["variant_id"].map(v_index).to_numpy(dtype=np.int64)),
            column("subarea", _codes(df["sub_spend_area"], names["subareas"])),
            column("document", _codes(df["document_type"], names["documents"])),
            column("company", _codes(df["company_id"], names["companies"])),
            column("variant_length", [len(s) for s in variant_steps]),
            column("variant_steps", np.concatenate([np.asarray(s) for s in variant_steps])),
        ],
    )

    times = [column("po", po)]
    for name, t in (
        ("goods", goods),
        ("bill", bill),
        ("booked", _minutes(df["first_invoice_booked_at"])),
        ("paid", _minutes(df["first_cleared_at"])),
    ):
        # Stored as minutes after the order, moved up so that 0 can mean "never happened".
        have = t >= 0
        low = int((t - po)[have].min()) if have.any() else 0
        head, data = column(name, np.where(have, t - po - low + 1, 0))
        times.append(({**head, "low": low}, data))

    values = [column("value", df["item_value_units"])]

    return {
        "core": core,
        "paths": paths,
        "times": dumps({}, times),
        "values": dumps({}, values),
        "steps": _steps(con, df),
    }


def _duties(con: duckdb.DuckDBPyConnection, metrics: dict) -> dict:
    """Totals about segregation of duties. Counts only: the app never shows a person's id."""
    top5 = con.execute(
        """
        with c as (select person, case_id from sod_conflicts where in_scope group by all),
             p as (select person, count(*) as n from c group by person order by n desc limit 5)
        select count(distinct case_id) from c where person in (select person from p)
        """
    ).fetchone()[0]
    rules = {r["rule_id"]: r for r in metrics["sod_rules"]}
    return {
        "people": metrics["n_sod_people"],
        "items_top5_people": int(top5 or 0),
        "rules": [
            {"id": r, "items": rules[r]["n_items"], "people": rules[r]["n_people"]} for r in rules
        ],
    }


def _variants(con: duckdb.DuckDBPyConnection) -> tuple[list[dict], list[str], list[list[int]]]:
    """Activities with totals, and every path as a list of activity numbers, common ones first."""
    acts = con.execute(
        """
        select e.activity, any_value(e.stage) as stage, bool_or(e.is_rework) as changes,
            count(*) as events, count(distinct e.case_id) as items,
            count(*) filter (where e.resource_kind = 'batch') as batch,
            count(*) filter (where e.resource_kind = 'person') as person
        from fct_events e join fct_items i using (case_id)
        where i.in_scope group by e.activity order by events desc, e.activity
        """
    ).fetchall()
    keys = ("name", "stage", "changes", "events", "items", "batch", "person")
    steps = [dict(zip(keys, a, strict=True)) for a in acts]
    where = {s["name"]: i for i, s in enumerate(steps)}
    rows = con.execute(
        "select variant_id, any_value(case_id), count(*) as n from fct_items where in_scope"
        " group by variant_id order by n desc, variant_id"
    ).fetchall()
    sample = con.execute(
        "select e.case_id, list(e.activity order by e.event_seq) from fct_events e"
        " join (select min(case_id) as case_id from fct_items where in_scope group by variant_id)"
        " using (case_id) group by e.case_id"
    ).fetchall()
    of_variant = dict(
        con.execute(
            "select variant_id, min(case_id) from fct_items where in_scope group by variant_id"
        ).fetchall()
    )
    # A variant is defined without repeats (A, B, B, C is the same path as A, B, C).
    by_case = {
        case: [where[a] for k, a in enumerate(seq) if k == 0 or a != seq[k - 1]]
        for case, seq in sample
    }
    names = [r[0] for r in rows]
    return steps, names, [by_case[of_variant[v]] for v in names]


def _steps(con: duckdb.DuckDBPyConnection, df) -> bytes:
    """Day of every step as days since the previous one, in the order of the item's path.

    Like the path, the list has no repeats: twelve goods receipts in a row are one step with the
    day of the first receipt, and ``repeat`` says that there were twelve.
    """
    con.register("packed", df[["case_id"]].assign(k=np.arange(len(df))))
    ev = con.execute(
        """
        with events as (
            select p.k, e.event_seq, epoch(date_trunc('day', e.event_ts))::bigint // 86400 as d,
                e.activity is distinct from
                    lag(e.activity) over (partition by p.k order by e.event_seq) as new_step
            from fct_events e join packed p using (case_id)
        ),
        steps as (
            select *, sum(new_step::int) over (partition by k order by event_seq) as step
            from events
        )
        select k, step, arg_min(d, event_seq) as d, count(*) as n
        from steps group by k, step order by k, step
        """
    ).fetchnumpy()
    first = np.r_[True, ev["k"][1:] != ev["k"][:-1]]
    base = int(EPOCH.astype("datetime64[D]").astype(np.int64))
    delta = np.diff(ev["d"], prepend=0)
    delta[first] = 0
    orders, order_no = np.unique(df["po_id"].astype(np.int64).to_numpy(), return_inverse=True)
    return dumps(
        {},
        [
            column("first_day", ev["d"][first] - base),
            column("day_delta", delta, try_delta=False),
            column("repeat", ev["n"] - 1, try_delta=False),
            column("order", order_no),
            column("item_no", df["item_no"]),
            column("order_ids", orders),
        ],
    )


def write(out: Path | None = None, db: Path | None = None) -> Path:
    out = out or WEB_PACK
    out.mkdir(parents=True, exist_ok=True)
    for name, blob in build(db).items():
        (out / f"{name}.bin").write_bytes(blob)
    return out


if __name__ == "__main__":
    print(f"Wrote {write(Path(sys.argv[1]) if len(sys.argv) > 1 else None)}")
