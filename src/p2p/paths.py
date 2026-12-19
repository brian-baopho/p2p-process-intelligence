"""Central place for file locations, so every module agrees on where data lives."""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def data_dir() -> Path:
    return Path(os.environ.get("P2P_DATA_DIR", ROOT / "data"))


def raw_dir() -> Path:
    return data_dir() / "raw"


def processed_dir() -> Path:
    return Path(os.environ.get("P2P_PROCESSED_DIR", data_dir() / "processed"))


def warehouse_path() -> Path:
    return Path(os.environ.get("P2P_DUCKDB", data_dir() / "warehouse.duckdb"))


def reports_dir() -> Path:
    return Path(os.environ.get("P2P_REPORTS_DIR", ROOT / "reports"))


DBT_DIR = ROOT / "dbt"
