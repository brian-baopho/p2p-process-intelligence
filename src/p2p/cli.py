"""Command line entry point: ``p2p <step>`` or ``python -m p2p.cli <step>``.

Steps: download, ingest, build, export, all, demo (runs everything on the small test
fixture, so the app and the tests work without downloading 700 MB).
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

from p2p import download as dl
from p2p import export as ex
from p2p import ingest as ing
from p2p.paths import DBT_DIR, ROOT, processed_dir, raw_dir, warehouse_path

FIXTURE = ROOT / "tests" / "fixtures" / "mini_bpic2019.xes"


def run_dbt(processed: Path, warehouse: Path, command: str = "build") -> None:
    env = dict(os.environ)
    env["P2P_PROCESSED_DIR"] = str(processed.resolve())
    env["P2P_DUCKDB"] = str(warehouse.resolve())
    env.setdefault("DBT_SEND_ANONYMOUS_USAGE_STATS", "false")
    warehouse.parent.mkdir(parents=True, exist_ok=True)
    dbt = Path(sys.executable).with_name("dbt")
    exe = str(dbt) if dbt.exists() else "dbt"
    subprocess.run(
        [exe, command, "--profiles-dir", ".", "--project-dir", "."],
        cwd=DBT_DIR,
        env=env,
        check=True,
    )


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="p2p", description=__doc__)
    parser.add_argument("step", choices=["download", "ingest", "build", "export", "all", "demo"])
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
    if args.step == "demo":
        demo_dir = ROOT / "data" / "demo"
        ing.ingest(FIXTURE, demo_dir)
        run_dbt(demo_dir, demo_dir / "warehouse.duckdb")
        ex.export(db=demo_dir / "warehouse.duckdb", out=demo_dir / "reports")
        print(f"Demo outputs in {demo_dir / 'reports'}")


if __name__ == "__main__":
    main()
