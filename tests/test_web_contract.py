"""The reference answers of the web app's tests must match what the Python side computes now."""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_golden  # noqa: E402


def same(a, b, path: str = "$") -> None:
    """Equal structure and values; numbers may differ in the last bits between machines."""
    if isinstance(a, dict) and isinstance(b, dict):
        assert a.keys() == b.keys(), path
        for k in a:
            same(a[k], b[k], f"{path}.{k}")
    elif isinstance(a, list) and isinstance(b, list):
        assert len(a) == len(b), path
        for i, (x, y) in enumerate(zip(a, b, strict=True)):
            same(x, y, f"{path}[{i}]")
    elif isinstance(a, float) or isinstance(b, float):
        assert math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9), f"{path}: {a} != {b}"
    else:
        assert a == b, f"{path}: {a!r} != {b!r}"


def plain(data: dict) -> dict:
    return json.loads(json.dumps(data))


@pytest.mark.parametrize("name", ["real", "fixture"])
def test_reference_answers_are_up_to_date(name, pipeline):
    fresh = make_golden.real() if name == "real" else make_golden.fixture(pipeline["reports"])
    committed = json.loads((make_golden.GOLDEN / f"{name}.json").read_text(encoding="utf-8"))
    same(committed, plain(fresh))
