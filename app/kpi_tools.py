"""Governed, read-only KPI tools for AI assistants (served by ``mcp_server.py``).

Why this file exists: an assistant that writes its own SQL against an event log will sooner or
later average rates, count open months as settled or quote anonymised money as euros. These
tools give it the same numbers the dashboard shows and nothing else:

- every number comes from ``reports/metrics.json`` or the exported aggregate tables, through the
  functions in ``kpi_core`` that the app and the tests use;
- no tool returns item-level rows, only aggregates (vendors are already aggregated in the app);
- money is returned as shares of value, never as amounts;
- every answer carries its caveats (open months, sample size, what a score means), so the
  assistant can repeat them.

Each tool is a plain function with a docstring the MCP server shows to the model. Inputs are
checked against the known values; a wrong value raises ``ValueError`` listing the allowed ones.
"""

from __future__ import annotations

import pandas as pd

import kpi_core as core
import signals
from process_map import bottlenecks

DRIVER_DIMENSIONS = ("spend_area", "flow", "segment")
ATTRIBUTION = (
    "BPI Challenge 2019 event log (van Dongen, 4TU.ResearchData), CC BY 4.0. "
    "Values are anonymised by a fixed factor: shares are meaningful, amounts are not."
)


def _table(name: str) -> pd.DataFrame:
    # Pass the folder explicitly so the cache follows P2P_REPORTS_DIR (tests switch it).
    return core.read_table(name, str(core.reports_dir()))


def _metrics() -> dict:
    return core.read_metrics(str(core.reports_dir()))


def _r(x: float | None, digits: int = 4) -> float | None:
    return None if x is None or pd.isna(x) else round(float(x), digits)


def _months(cube: pd.DataFrame) -> list[str]:
    return sorted({pd.Timestamp(m).strftime("%Y-%m") for m in cube["po_month"]})


def _check(values: list[str] | None, allowed: list[str], name: str) -> tuple[str, ...]:
    values = list(values or [])
    unknown = [v for v in values if v not in allowed]
    if unknown:
        raise ValueError(f"unknown {name}: {unknown}; allowed: {allowed}")
    return tuple(values)


def _filters(
    flows: list[str] | None,
    spend_areas: list[str] | None,
    month_from: str | None,
    month_to: str | None,
    settled_only: bool,
) -> tuple[core.Filters, list[str]]:
    """Turn tool arguments into the dashboard's filter, plus the open months in the window."""
    cube = _table("kpi_cube")
    months = _months(cube)
    f = core.Filters(
        flows=_check(flows, sorted(cube["flow"].unique()), "flows"),
        spend_areas=_check(spend_areas, sorted(cube["spend_area"].unique()), "spend_areas"),
    )
    start = _check([month_from], months, "month_from")[0] if month_from else months[0]
    end = _check([month_to], months, "month_to")[0] if month_to else months[-1]
    if start > end:
        raise ValueError("month_from must not be after month_to")
    window = (pd.Timestamp(start + "-01"), pd.Timestamp(end + "-01"))
    maturity = core.month_maturity(core.apply(cube, f))
    if settled_only:
        span = core.settled_range(maturity)
        if span:
            window = (max(window[0], span[0]), min(window[1], span[1]))
    in_window = maturity[(maturity["po_month"] >= window[0]) & (maturity["po_month"] <= window[1])]
    open_months = [m.strftime("%Y-%m") for m in in_window.loc[in_window["is_open"], "po_month"]]
    full = window == (pd.Timestamp(months[0] + "-01"), pd.Timestamp(months[-1] + "-01"))
    return core.Filters(f.flows, f.spend_areas, None if full else window), open_months


def _open_caveat(open_months: list[str]) -> list[str]:
    if not open_months:
        return []
    return [
        f"Order months {open_months[0]} to {open_months[-1]} were still open when the log "
        "ended: many items were not yet paid or reworked, so times and rates there look "
        "better than they will end up. Pass settled_only=true to leave them out."
    ]


def list_dimensions() -> dict:
    """The values every other tool accepts: flows, spend areas, order months, issues."""
    cube = _table("kpi_cube")
    maturity = core.month_maturity(cube)
    return {
        "flows": sorted(cube["flow"].unique()),
        "spend_areas": sorted(cube["spend_area"].unique()),
        "order_months": _months(cube),
        "open_months": [m.strftime("%Y-%m") for m in maturity.loc[maturity["is_open"], "po_month"]],
        "issues": {k: v[0] for k, v in core.ISSUES.items()},
        "framework_vendor_counts": list(core.FRAMEWORK_STEPS),
        "source": ATTRIBUTION,
    }


def get_kpis(
    flows: list[str] | None = None,
    spend_areas: list[str] | None = None,
    month_from: str | None = None,
    month_to: str | None = None,
    settled_only: bool = False,
) -> dict:
    """Headline KPIs for a slice: straight-through, invoice before order, rework, SoD, days.

    Rates are sum(numerator) / sum(denominator) over the slice, as in the dashboard. Months are
    "YYYY-MM" order months; empty lists mean all.
    """
    f, open_months = _filters(flows, spend_areas, month_from, month_to, settled_only)
    cube = core.apply(_table("kpi_cube"), f)
    k = core.kpis(cube, core.apply(_table("kpi_cube_cycle_days"), f))
    days = {"median_days": k["median_days"], "p90_days": k["p90_days"]}
    if not f.active:  # exact medians from the pipeline when nothing is filtered
        o = _metrics()["overview"]
        days = {
            "median_days": o["median_days_po_to_payment"],
            "p90_days": o["p90_days_po_to_payment"],
        }
    return {
        "filters": {
            "flows": list(f.flows),
            "spend_areas": list(f.spend_areas),
            "months": [m.strftime("%Y-%m") for m in f.months] if f.months else "all",
        },
        "n_items": k["n_items"],
        "n_paid_items": k["n_completed"],
        "straight_through_rate": _r(k["clean_rate"]),
        "invoice_before_order_rate": _r(k["invoice_before_po_rate"]),
        "invoice_before_order_value_share": _r(k["invoice_before_po_value_share"]),
        "paid_before_goods_receipt_rate": _r(k["paid_before_goods_receipt_rate"]),
        "rework_rate": _r(k["rework_rate"]),
        "sod_conflict_item_share": _r(k["sod_item_share"]),
        "median_days_order_to_payment": _r(days["median_days"], 1),
        "p90_days_order_to_payment": _r(days["p90_days"], 1),
        "caveats": _open_caveat(open_months),
        "source": ATTRIBUTION,
    }


def issue_drivers(
    issue: str,
    by: str = "segment",
    limit: int = 8,
    flows: list[str] | None = None,
    spend_areas: list[str] | None = None,
    settled_only: bool = True,
) -> dict:
    """Where an issue concentrates: segments with more cases than the overall rate predicts.

    excess = observed cases - segment size x overall rate. Excess sums to zero over all
    segments, so the listed ones are where the extra cases come from. ``by`` is spend_area,
    flow or segment (spend area x flow). Settled months only by default.
    """
    if issue not in core.ISSUES:
        raise ValueError(f"unknown issue {issue!r}; allowed: {list(core.ISSUES)}")
    if by not in DRIVER_DIMENSIONS:
        raise ValueError(f"by must be one of {DRIVER_DIMENSIONS}")
    f, open_months = _filters(flows, spend_areas, None, None, settled_only)
    key = ["spend_area", "flow"] if by == "segment" else by
    ex = core.excess_by(core.apply(_table("kpi_cube"), f), issue, key)
    total_excess = ex.loc[ex["excess"] > 0, "excess"].sum()
    rows = [
        {
            "segment": " / ".join(str(r[k]) for k in ([key] if isinstance(key, str) else key)),
            "cases": int(r["observed"]),
            "base": int(r["base"]),
            "rate": _r(r["rate"]),
            "expected_cases": _r(r["expected"], 1),
            "excess_cases": _r(r["excess"], 1),
            "share_of_all_excess": _r(r["excess"] / total_excess if total_excess else None),
        }
        for _, r in ex[ex["excess"] > 0].head(max(1, min(limit, 25))).iterrows()
    ]
    return {
        "issue": core.ISSUES[issue][0],
        "overall_rate": _r(ex["overall_rate"].iloc[0]) if len(ex) else None,
        "segments": rows,
        "method": "excess = observed - base x overall rate; sums to zero over all segments",
        "caveats": _open_caveat(open_months),
    }


def list_findings(
    flows: list[str] | None = None, spend_areas: list[str] | None = None, limit: int = 8
) -> dict:
    """What stands out, found automatically: weak segments, unusual months, vendors, SoD rules.

    Start here for open questions such as "what should we look at first?". Settled order months
    only. Vendor and segregation-of-duties findings cover all items, so they are left out when
    flows or spend_areas are given. No user is named, only how much of a rule one user holds.
    """
    f, _ = _filters(flows, spend_areas, None, None, True)
    everything = not (f.flows or f.spend_areas)
    found = signals.find(
        core.apply(_table("kpi_cube"), f),
        _table("vendor_risk") if everything else None,
        _metrics() if everything else None,
    )
    rows = []
    for x in found[: max(1, min(limit, 40))]:
        row = {k: (_r(v) if isinstance(v, float) else v) for k, v in x.items()}
        row.pop("person", None)
        if "checks" in row:
            row["checks"] = [
                {k: (_r(v) if isinstance(v, float) else v) for k, v in c.items()}
                for c in row["checks"]
            ]
        rows.append(row)
    return {
        "findings": rows,
        "n_findings": len(found),
        "method": "extra = cases beyond the overall rate; minimum effect and z-score, ADR 0009",
        "caveats": [
            "A finding says where to look first, not why it happens or who is at fault.",
            "One item can fail several checks, so extra cases of a segment can overlap.",
        ],
    }


def month_trend(flows: list[str] | None = None, spend_areas: list[str] | None = None) -> dict:
    """Per order month: items, paid share, open flag and the main rates (settled months only)."""
    f, _ = _filters(flows, spend_areas, None, None, False)
    cube = core.apply(_table("kpi_cube"), f)
    maturity = core.month_maturity(cube).set_index("po_month")
    rates = core.rates_by(cube.assign(po_month=pd.to_datetime(cube["po_month"])), "po_month")
    out = []
    for _, r in rates.sort_values("po_month").iterrows():
        is_open = bool(maturity.loc[r["po_month"], "is_open"])
        out.append(
            {
                "month": r["po_month"].strftime("%Y-%m"),
                "n_items": int(r["n_items"]),
                "paid_share": _r(maturity.loc[r["po_month"], "paid_share"]),
                "is_open": is_open,
                # Open months get no rates: they would look better than they will end up.
                "straight_through_rate": None if is_open else _r(r["clean_rate"]),
                "invoice_before_order_rate": None if is_open else _r(r["invoice_before_po_rate"]),
                "rework_rate": None if is_open else _r(r["rework_rate"]),
            }
        )
    return {"months": out, "open_rule": f"paid share < {core.OPEN_MONTH_RATIO} x median month"}


def vendor_watchlist(limit: int = 10) -> dict:
    """Vendors ranked by review priority (0-100), with the points each signal adds."""
    risk = _table("vendor_risk").sort_values("risk_rank")
    w = core.risk_settings()
    rows = []
    for _, r in risk.head(max(1, min(limit, 50))).iterrows():
        pts = core.risk_breakdown(r, w)
        rows.append(
            {
                "rank": int(r["risk_rank"]),
                "vendor_id": r["vendor_id"],
                "score": _r(r["risk_score"], 1),
                "n_items": int(r["n_items"]),
                "invoice_before_order_rate": _r(r["after_the_fact_rate"]),
                "rework_rate": _r(r["rework_rate"]),
                "payment_block_lifted_rate": _r(r["payment_block_rate"]),
                "points": {k: _r(v, 1) for k, v in pts.items()},
            }
        )
    return {
        "vendors": rows,
        "n_scored_vendors": len(risk),
        "weights": {k: w[k] for k in ("after_the_fact", "rework", "payment_block")},
        "caveats": [
            f"Only vendors with at least {w['min_items']} items are scored.",
            "A review priority, not a verdict: a high score means look first, not misconduct.",
        ],
    }


def vendor_profile(vendor_id: str) -> dict:
    """One vendor's score, signals and how it compares with the median scored vendor."""
    risk = _table("vendor_risk")
    hit = risk[risk["vendor_id"] == vendor_id]
    if hit.empty:
        raise ValueError(
            f"{vendor_id!r} is not a scored vendor (fewer than "
            f"{core.risk_settings()['min_items']} items, or unknown id)"
        )
    r = hit.iloc[0]
    signals = ("after_the_fact_rate", "rework_rate", "payment_block_rate")
    return {
        "vendor_id": vendor_id,
        "rank": int(r["risk_rank"]),
        "of_scored_vendors": len(risk),
        "score": _r(r["risk_score"], 1),
        "n_items": int(r["n_items"]),
        "points": {k: _r(v, 1) for k, v in core.risk_breakdown(r, core.risk_settings()).items()},
        "signals": {s: _r(r[s]) for s in signals},
        "median_scored_vendor": {s: _r(risk[s].median()) for s in signals},
    }


def framework_what_if(n_vendors: int = 10, adoption: float = 0.8) -> dict:
    """What-if: framework contracts with the N vendors behind most invoices before order.

    An assumption to discuss, not a forecast: N must be one of 1, 3, 5, 10, 25; adoption is the
    share (0-1) of those vendors' after-the-fact orders that move to the contract.
    """
    s = core.framework_scenario(_metrics(), n_vendors, adoption)
    return {
        "n_vendors": n_vendors,
        "adoption": adoption,
        "share_of_cases_at_these_vendors": _r(s["share_of_cases_at_these_vendors"]),
        "items_today": int(s["items_today"]),
        "items_avoided": round(s["items_avoided"]),
        "rate_today": _r(s["rate_today"]),
        "rate_after": _r(s["rate_after"]),
        "caveats": ["Arithmetic on exported shares; it assumes nothing else changes."],
    }


def top_paths(limit: int = 8) -> dict:
    """The most common activity sequences (variants), with share and straight-through rate."""
    v = _table("kpi_variants").sort_values("variant_rank").head(max(1, min(limit, 50)))
    return {
        "paths": [
            {
                "rank": int(r["variant_rank"]),
                "steps": core.variant_steps(r["variant"]),
                "share_of_items": _r(r["share_of_items"]),
                "cumulative_share": _r(r["cumulative_share"]),
                "straight_through_rate": _r(r["clean_rate"]),
                "avg_days_order_to_payment": _r(r["avg_days_po_to_payment"], 1),
            }
            for _, r in v.iterrows()
        ],
        "n_variants": _metrics()["variants"]["n_variants"],
    }


def sod_rules() -> dict:
    """Segregation-of-duties rules, with items and people involved and share of order value."""
    sod = _table("kpi_sod")
    o = _metrics()["overview"]
    return {
        "rules": [
            {
                "rule_id": r["rule_id"],
                "rule": r["rule_name"],
                "why_it_matters": r["why_it_matters"],
                "n_items": int(r["n_items"]),
                "n_people": int(r["n_people"]),
                "share_of_items": _r(r["n_items"] / o["n_items"]),
                "share_of_value": _r(r["value_units"] / o["value_units"]),
            }
            for _, r in sod.iterrows()
        ],
        "caveats": ["One item can break several rules, so rule counts overlap."],
    }


def slowest_handovers(limit: int = 5) -> dict:
    """Slowest common hand-overs between activities (median wait in days)."""
    b = bottlenecks(_table("kpi_dfg"), n=max(1, min(limit, 15)))
    return {
        "handovers": [
            {
                "from": r["from_activity"],
                "to": r["to_activity"],
                "n_items": int(r["n_items"]),
                "median_days": _r(r["median_days"], 1),
            }
            for _, r in b.iterrows()
        ],
        "caveats": [
            "Waits include agreed payment terms: a long wait before payment is not always a delay."
        ],
    }


TOOLS = (
    list_dimensions,
    get_kpis,
    list_findings,
    issue_drivers,
    month_trend,
    vendor_watchlist,
    vendor_profile,
    framework_what_if,
    top_paths,
    sod_rules,
    slowest_handovers,
)
