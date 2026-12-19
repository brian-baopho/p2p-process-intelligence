"""KPI arithmetic shared by the dashboard and the AI tools (``kpi_tools.py``).

No Streamlit import here: the same functions run inside the app, inside the MCP server and in
the tests, so a number cannot mean one thing on screen and another in an assistant's answer.

Everything is computed from small files written by ``p2p export``. Filtered KPIs come from an
additive cube (counts and sums per flow x spend area x month), always as
sum(numerator) / sum(denominator), never as an average of rates.
"""

from __future__ import annotations

import csv
import json
import os
from dataclasses import dataclass, replace
from functools import lru_cache
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]

# A month counts as "still open" when the share of its items that were paid by the end of the
# log is below this fraction of a typical month's share (the median month). Items ordered in
# those months had less time to be paid or reworked, so their times and rates look better than
# they will end up. ADR 0007 explains the choice of 0.9.
OPEN_MONTH_RATIO = 0.9

# Issues the drivers analysis can explain: label, numerator, denominator (cube columns).
# "not_clean" is the complement of straight-through: paid items with at least one issue.
ISSUES: dict[str, tuple[str, str, str]] = {
    "not_clean": ("Not straight through", "n_not_clean", "n_completed"),
    "rework": ("Rework", "n_rework", "n_items"),
    "invoice_before_po": ("Invoice before order", "n_invoice_before_po", "n_invoiced_items"),
    "sod": ("SoD conflict", "n_sod_conflict_items", "n_items"),
    "paid_before_gr": ("Paid before receipt", "n_paid_before_goods_receipt", "n_paid_3way"),
}


def reports_dir() -> Path:
    return Path(os.environ.get("P2P_REPORTS_DIR", ROOT / "reports"))


@lru_cache(maxsize=64)
def read_table(name: str, base: str | None = None) -> pd.DataFrame:
    """One small app table. Cached: the files only change when ``p2p export`` runs again."""
    return pd.read_parquet(Path(base or reports_dir()) / "app_data" / f"{name}.parquet")


@lru_cache(maxsize=8)
def read_metrics(base: str | None = None) -> dict:
    return json.loads((Path(base or reports_dir()) / "metrics.json").read_text())


@lru_cache(maxsize=1)
def activity_catalog() -> dict[str, dict]:
    """The dbt seed that maps each activity to a stage and a rework flag (single source)."""
    path = ROOT / "dbt" / "seeds" / "activity_catalog.csv"
    with path.open(newline="") as fh:
        return {
            r["activity"]: {"stage": r["stage"], "is_rework": r["is_rework"] == "true"}
            for r in csv.DictReader(fh)
        }


@lru_cache(maxsize=1)
def risk_settings() -> dict[str, float]:
    """Vendor risk weights and minimum sample, read from the same dbt vars the SQL uses."""
    import yaml

    raw = yaml.safe_load((ROOT / "dbt" / "dbt_project.yml").read_text())["vars"]
    return {
        "after_the_fact": float(raw["risk_weight_after_the_fact"]),
        "rework": float(raw["risk_weight_rework"]),
        "payment_block": float(raw["risk_weight_payment_block"]),
        "min_items": int(raw["vendor_min_items"]),
    }


@dataclass(frozen=True)
class Filters:
    flows: tuple[str, ...] = ()
    spend_areas: tuple[str, ...] = ()
    months: tuple[pd.Timestamp, pd.Timestamp] | None = None

    @property
    def active(self) -> bool:
        return bool(self.flows or self.spend_areas or self.months)

    def without_months(self) -> Filters:
        return replace(self, months=None)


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


def rates_by(cube: pd.DataFrame, key: str | list[str]) -> pd.DataFrame:
    """Sum the cube by one or more dimensions and add the main rates."""
    g = cube.groupby(key, as_index=False).sum(numeric_only=True)
    g["clean_rate"] = g["n_clean"] / g["n_completed"].where(g["n_completed"] > 0)
    g["invoice_before_po_rate"] = g["n_invoice_before_po"] / g["n_invoiced_items"].where(
        g["n_invoiced_items"] > 0
    )
    g["invoice_before_po_value_share"] = g["invoice_before_po_value_units"] / g[
        "value_units"
    ].where(g["value_units"] > 0)
    g["rework_rate"] = g["n_rework"] / g["n_items"]
    g["sod_item_share"] = g["n_sod_conflict_items"] / g["n_items"]
    g["paid_before_gr_rate"] = g["n_paid_before_goods_receipt"] / g["n_paid_3way"].where(
        g["n_paid_3way"] > 0
    )
    return g


def month_maturity(cube: pd.DataFrame) -> pd.DataFrame:
    """Per order month: the share of items that expect payment and were paid by the log's end.

    The log stops in early 2019, so items ordered late in 2018 had little time to finish. A
    month is *open* when its paid share is below ``OPEN_MONTH_RATIO`` times the median month's.
    Pass the cube filtered by flow and spend area but **not** by month, so the reference is a
    typical month of the same selection.
    """
    m = cube.groupby("po_month", as_index=False)[["n_items", "n_invoiced_items", "n_completed"]]
    m = m.sum().sort_values("po_month")
    m["paid_share"] = m["n_completed"] / m["n_invoiced_items"].where(m["n_invoiced_items"] > 0)
    reference = m["paid_share"].median()
    m["is_open"] = (m["paid_share"] < OPEN_MONTH_RATIO * reference).fillna(False)
    m["po_month"] = pd.to_datetime(m["po_month"])
    return m.reset_index(drop=True)


def settled_range(maturity: pd.DataFrame) -> tuple[pd.Timestamp, pd.Timestamp] | None:
    """First month up to the last settled month before the first open one."""
    first_open = maturity.loc[maturity["is_open"], "po_month"].min()
    settled = maturity[~maturity["is_open"]]
    if pd.notna(first_open):
        settled = settled[settled["po_month"] < first_open]
    if settled.empty:
        return None
    return settled["po_month"].min(), settled["po_month"].max()


def excess_by(cube: pd.DataFrame, issue: str, key: str | list[str]) -> pd.DataFrame:
    """Where an issue concentrates: observed items minus the items expected at the overall rate.

    expected = segment denominator x overall rate; excess = observed - expected. Excess adds up
    to zero over all segments, so positive values show exactly where the extra cases come from.
    A big segment with an average rate gets no excess, a small segment with a high rate does.
    """
    _, num, den = ISSUES[issue]
    c = cube.assign(n_not_clean=cube["n_completed"] - cube["n_clean"])
    g = c.groupby(key, as_index=False)[[num, den]].sum()
    overall = _div(g[num].sum(), g[den].sum()) or 0.0
    g["observed"] = g[num]
    g["base"] = g[den]
    g["rate"] = g[num] / g[den].where(g[den] > 0)
    g["expected"] = g[den] * overall
    g["excess"] = g["observed"] - g["expected"]
    g["overall_rate"] = overall
    return g.sort_values("excess", ascending=False).reset_index(drop=True)


FRAMEWORK_STEPS = (1, 3, 5, 10, 25)


def framework_scenario(metrics: dict, n_vendors: int, adoption: float) -> dict:
    """What-if: framework contracts with the N vendors that cause most invoices before order.

    Pure arithmetic on exported numbers: the N vendors hold a known share of those items; if a
    given share of them (adoption) moved to framework or catalogue orders, that many items
    would no longer be invoiced before the order. An assumption to discuss, not a forecast.
    """
    if n_vendors not in FRAMEWORK_STEPS:
        raise ValueError(f"n_vendors must be one of {FRAMEWORK_STEPS}")
    if not 0 <= adoption <= 1:
        raise ValueError("adoption must be between 0 and 1")
    vend, o = metrics["invoice_before_po_vendors"], metrics["overview"]
    share_key = "top_vendor_share" if n_vendors == 1 else f"top{n_vendors}_vendor_share"
    share = vend[share_key]
    today = o["n_invoice_before_po"]
    avoided = today * share * adoption
    after = today - avoided
    return {
        "n_vendors": n_vendors,
        "adoption": adoption,
        "share_of_cases_at_these_vendors": share,
        "items_today": today,
        "items_avoided": avoided,
        "items_after": after,
        "rate_today": _div(today, o["n_invoiced_items"]),
        "rate_after": _div(after, o["n_invoiced_items"]),
    }


def risk_breakdown(row: pd.Series, weights: dict[str, float]) -> dict[str, float]:
    """Points each signal adds to a vendor's score: weight x rescaled signal (0-1)."""
    return {
        "after_the_fact": weights["after_the_fact"] * row["after_the_fact_scaled"],
        "rework": weights["rework"] * row["rework_scaled"],
        "payment_block": weights["payment_block"] * row["payment_block_scaled"],
    }


def variant_steps(variant: str) -> list[str]:
    return [s.strip() for s in variant.split(">") if s.strip()]
