from datetime import UTC, datetime

import pyarrow.parquet as pq
import pytest

from p2p.ingest import parse_xes_date


def test_counts_match_fixture(pipeline):
    assert pipeline["profile"]["traces"] == 11
    assert pipeline["profile"]["events"] == 49


def test_every_attribute_key_is_mapped(pipeline):
    assert pipeline["profile"]["unmapped_trace_keys"] == []
    assert pipeline["profile"]["unmapped_event_keys"] == []


def test_items_have_typed_flags(pipeline):
    items = pq.read_table(pipeline["processed"] / "items.parquet").to_pylist()
    first = next(i for i in items if i["case_id"] == "4500000001_00010")
    assert first["gr_based_iv"] is True
    assert first["goods_receipt"] is True
    assert first["item_category"] == "3-way match, invoice after GR"


def test_timestamps_are_converted_to_utc(pipeline):
    events = pq.read_table(pipeline["processed"] / "events.parquet").to_pylist()
    po = next(e for e in events if e["case_id"] == "4500000001_00010" and e["event_index"] == 0)
    # Written as 09:00 at +01:00 in the XES file, so 08:00 UTC.
    assert po["ts_utc"] == datetime(2018, 3, 1, 8, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2018-01-02T23:59:00.000+01:00", datetime(2018, 1, 2, 22, 59, tzinfo=UTC)),
        ("2018-01-02T10:00:00Z", datetime(2018, 1, 2, 10, 0, tzinfo=UTC)),
        ("2018-01-02T10:00:00", datetime(2018, 1, 2, 10, 0, tzinfo=UTC)),
    ],
)
def test_parse_xes_date(raw, expected):
    assert parse_xes_date(raw) == expected
