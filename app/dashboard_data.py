"""Data access for the pages, on top of the shared KPI core.

The arithmetic lives in ``kpi_core.py``, so the dashboard and the AI tools compute every
number with the same code. This module re-exports the core names the pages use and hands
each page its own copy of a cached table, so a page can never change another page's data.
"""

from __future__ import annotations

import pandas as pd

from kpi_core import (  # noqa: F401  (re-exported for the pages and tests)
    FRAMEWORK_STEPS,
    ISSUES,
    OPEN_MONTH_RATIO,
    Filters,
    activity_catalog,
    apply,
    excess_by,
    framework_scenario,
    kpis,
    month_maturity,
    rates_by,
    read_metrics,
    read_table,
    reports_dir,
    risk_breakdown,
    risk_settings,
    settled_range,
    variant_steps,
    weighted_median,
    weighted_quantile,
)


def load(name: str, base: str | None = None) -> pd.DataFrame:
    """A copy of one app table (the file itself is read once per process and folder)."""
    return read_table(name, base or str(reports_dir())).copy()


def metrics(base: str | None = None) -> dict:
    return read_metrics(base or str(reports_dir()))
