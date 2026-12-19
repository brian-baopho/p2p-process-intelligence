"""Data access and KPI arithmetic for the dashboard.

Everything comes from small files written by ``p2p export``. Filtered KPIs are computed from
an additive cube (counts and sums per flow x spend area x month), always as
sum(numerator) / sum(denominator), never as an average of rates.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path

import pandas as pd
import streamlit as st

ROOT = Path(__file__).resolve().parents[1]


def reports_dir() -> Path:
    return Path(os.environ.get("P2P_REPORTS_DIR", ROOT / "reports"))


@st.cache_data
def load(name: str, base: str | None = None) -> pd.DataFrame:
    return pd.read_parquet(Path(base or reports_dir()) / "app_data" / f"{name}.parquet")


@st.cache_data
def metrics(base: str | None = None) -> dict:
    return json.loads((Path(base or reports_dir()) / "metrics.json").read_text())


@dataclass(frozen=True)
class Filters:
    flows: tuple[str, ...] = ()
    spend_areas: tuple[str, ...] = ()
    months: tuple[pd.Timestamp, pd.Timestamp] | None = None

    @property
    def active(self) -> bool:
        return bool(self.flows or self.spend_areas or self.months)


def apply(df: pd.DataFrame, f: Filters) -> pd.DataFrame:
    """Filter a cube table. Empty selections mean 'all'."""
    out = df
    if f.flows:
        out = out[out["flow"].isin(f.flows)]
    if f.spend_areas:
        out = out[out["spend_area"].isin(f.spend_areas)]
    if f.months:
        month = pd.to_datetime(out["po_month"])
        out = out[(month >= f.months[0]) & (month <= f.months[1])]
    return out


def _div(a: float, b: float) -> float | None:
    return a / b if b else None


def weighted_quantile(days: pd.DataFrame, q: float) -> float | None:
    """Quantile from whole-day bins, interpolated inside the bin (items spread evenly).

    With 1-day bins this lands within a fraction of a day of the exact value.
    """
    if days.empty:
        return None
    s = days.groupby("day")["n_items"].sum().sort_index()
    target = q * s.sum()
    cum = s.cumsum()
    i = int((cum >= target).argmax())
    before = cum.iloc[i - 1] if i > 0 else 0
    return float(s.index[i]) + (target - before) / s.iloc[i]


def weighted_median(days: pd.DataFrame) -> float | None:
    return weighted_quantile(days, 0.5)


def kpis(cube: pd.DataFrame, days: pd.DataFrame) -> dict:
    t = cube.select_dtypes("number").sum()
    return {
        "n_items": int(t.get("n_items", 0)),
        "value_units": float(t.get("value_units", 0)),
        "n_completed": int(t.get("n_completed", 0)),
        "clean_rate": _div(t.get("n_clean", 0), t.get("n_completed", 0)),
        "n_invoice_before_po": int(t.get("n_invoice_before_po", 0)),
        "invoice_before_po_rate": _div(
            t.get("n_invoice_before_po", 0), t.get("n_invoiced_items", 0)
        ),
        "invoice_before_po_value_share": _div(
            t.get("invoice_before_po_value_units", 0), t.get("value_units", 0)
        ),
        "n_paid_before_goods_receipt": int(t.get("n_paid_before_goods_receipt", 0)),
        "paid_before_goods_receipt_rate": _div(
            t.get("n_paid_before_goods_receipt", 0), t.get("n_paid_3way", 0)
        ),
        "n_rework": int(t.get("n_rework", 0)),
        "rework_rate": _div(t.get("n_rework", 0), t.get("n_items", 0)),
        "n_sod_conflict_items": int(t.get("n_sod_conflict_items", 0)),
        "sod_item_share": _div(t.get("n_sod_conflict_items", 0), t.get("n_items", 0)),
        "median_days": weighted_median(days),
        "p90_days": weighted_quantile(days, 0.9),
    }


def rates_by(cube: pd.DataFrame, key: str) -> pd.DataFrame:
    """Sum the cube by one dimension and add the main rates."""
    g = cube.groupby(key, as_index=False).sum(numeric_only=True)
    g["clean_rate"] = g["n_clean"] / g["n_completed"].where(g["n_completed"] > 0)
    g["invoice_before_po_rate"] = g["n_invoice_before_po"] / g["n_invoiced_items"].where(
        g["n_invoiced_items"] > 0
    )
    g["invoice_before_po_value_share"] = g["invoice_before_po_value_units"] / g[
        "value_units"
    ].where(g["value_units"] > 0)
    g["rework_rate"] = g["n_rework"] / g["n_items"]
    return g
