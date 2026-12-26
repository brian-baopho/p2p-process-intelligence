"""Compare two metrics.json files, ignoring the timestamp, or two folders with the packed items
of the web app. Exit 1 if any number differs."""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np

from p2p import itempack


def flatten(x, prefix=""):
    if isinstance(x, dict):
        for k, v in x.items():
            yield from flatten(v, f"{prefix}{k}.")
    elif isinstance(x, list):
        for i, v in enumerate(x):
            yield from flatten(v, f"{prefix}{i}.")
    else:
        yield prefix.rstrip("."), x


def diff(a: dict, b: dict, rel_tol: float = 1e-9) -> list[str]:
    fa = {k: v for k, v in flatten(a) if k != "generated_at"}
    fb = {k: v for k, v in flatten(b) if k != "generated_at"}
    problems = []
    for key in sorted(set(fa) | set(fb)):
        va, vb = fa.get(key), fb.get(key)
        if isinstance(va, int | float) and isinstance(vb, int | float):
            if not math.isclose(va, vb, rel_tol=rel_tol, abs_tol=1e-9):
                problems.append(f"{key}: {va} != {vb}")
        elif va != vb:
            problems.append(f"{key}: {va!r} != {vb!r}")
    return problems


def diff_packs(a: Path, b: Path) -> list[str]:
    problems = []
    for name in itempack.FILES:
        (head_a, cols_a), (head_b, cols_b) = (
            itempack.loads((folder / f"{name}.bin").read_bytes()) for folder in (a, b)
        )
        problems += [f"{name}: {p}" for p in diff(head_a, head_b)]
        for key in sorted(set(cols_a) | set(cols_b)):
            if not np.array_equal(cols_a.get(key), cols_b.get(key)):
                problems.append(f"{name}: column {key} differs")
    return problems


def main(argv: list[str]) -> int:
    a, b = map(Path, argv)
    if a.is_dir():
        problems = diff_packs(a, b)
    else:
        problems = diff(json.loads(a.read_text()), json.loads(b.read_text()))
    for p in problems:
        print(p)
    print("identical" if not problems else f"{len(problems)} differences")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
