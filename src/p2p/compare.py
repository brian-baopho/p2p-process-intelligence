"""Compare two metrics.json files, ignoring the timestamp. Exit 1 if any number differs."""

from __future__ import annotations

import json
import math
import sys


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


def main(argv: list[str]) -> int:
    with open(argv[0]) as fa, open(argv[1]) as fb:
        problems = diff(json.load(fa), json.load(fb))
    for p in problems:
        print(p)
    print("identical" if not problems else f"{len(problems)} differences")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
