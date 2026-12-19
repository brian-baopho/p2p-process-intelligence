import json
import math

import pyarrow.parquet as pq

from p2p.export import APP_TABLES


def test_metrics_file_has_no_nan(pipeline):
    text = (pipeline["reports"] / "metrics.json").read_text()
    data = json.loads(text)
    assert "NaN" not in text

    def walk(x):
        if isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
        elif isinstance(x, float):
            assert math.isfinite(x)

    walk(data)
    assert data["dataset"]["licence"] == "CC BY 4.0"


def test_app_tables_are_small_aggregates(pipeline):
    for name in APP_TABLES:
        table = pq.read_table(pipeline["reports"] / "app_data" / f"{name}.parquet")
        assert table.num_rows <= 20_000, name
        assert "case_id" not in table.column_names, f"{name} leaks item-level data"
