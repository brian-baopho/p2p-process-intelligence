"""Command line entry point: ``p2p <step>`` or ``python -m p2p.cli <step>``.

Steps: download, ingest, build, export, all of these, web (packs the items and the sample files
for the web app) and demo (runs everything on the small test fixture, so the pipeline and its
tests work without downloading 700 MB).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

from p2p import download as dl
from p2p import export as ex
from p2p import ingest as ing
from p2p import itempack, samples
from p2p.paths import DBT_DIR, ROOT, processed_dir, raw_dir, warehouse_path

FIXTURE = ROOT / "tests" / "fixtures" / "mini_bpic2019.xes"
FIXTURE_VARS = {"vendor_min_items": 1}


def run_dbt(
    processed: Path, warehouse: Path, command: str = "build", dbt_vars: dict | None = None
) -> None:
    env = dict(os.environ)
    env["P2P_PROCESSED_DIR"] = str(processed.resolve())
    env["P2P_DUCKDB"] = str(warehouse.resolve())
    env.setdefault("DBT_SEND_ANONYMOUS_USAGE_STATS", "false")
    warehouse.parent.mkdir(parents=True, exist_ok=True)
    dbt = Path(sys.executable).with_name("dbt")
    exe = str(dbt) if dbt.exists() else "dbt"
    args = [exe, command, "--profiles-dir", ".", "--project-dir", "."]
    if dbt_vars:
        args += ["--vars", json.dumps(dbt_vars)]
    subprocess.run(
        args,
        cwd=DBT_DIR,
        env=env,
        check=True,
    )


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="p2p", description=__doc__)
    parser.add_argument(
        "step", choices=["download", "ingest", "build", "export", "web", "all", "demo"]
    )
    parser.add_argument("--powerbi", action="store_true", help="also export the Power BI tables")
    args = parser.parse_args(argv)

    if args.step in ("download", "all"):
        dl.download()
    if args.step in ("ingest", "all"):
        ing.main([str(raw_dir() / dl.TARGET_NAME), str(processed_dir())])
    if args.step in ("build", "all"):
        run_dbt(processed_dir(), warehouse_path())
    if args.step in ("export", "all"):
        ex.export(powerbi=args.powerbi)
    if args.step == "web":
        for path in [itempack.write(), *samples.write(warehouse_path())]:
            print(f"Wrote {path}")
    if args.step == "demo":
        demo_dir = ROOT / "data" / "demo"
        ing.ingest(FIXTURE, demo_dir)
        # The fixture has only 11 items, so every vendor may be scored.
        run_dbt(demo_dir, demo_dir / "warehouse.duckdb", dbt_vars=FIXTURE_VARS)
        ex.export(db=demo_dir / "warehouse.duckdb", out=demo_dir / "reports")
        print(f"Demo outputs in {demo_dir / 'reports'}")


if __name__ == "__main__":
    main()
