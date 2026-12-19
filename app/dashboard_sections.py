"""Reusable page sections: open-month warning, month chart, control trend, drivers, paths,
process explorer, vendor score breakdown. Pages in ``dashboard_views.py`` put them together.
"""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd
import plotly.graph_objects as go
import streamlit as st
from plotly.subplots import make_subplots

import dashboard_data as dd
import process_map as pm
from dashboard_ui import (
    AMBER,
    INDIGO,
    INK,
    ROSE,
    TEAL,
    VIOLET,
    chip,
    html,
    notice,
    num,
    pct,
    plot,
    stats,
)

OPEN_FILL = "rgba(148,163,184,0.14)"


@dataclass
class Slice:
    """Everything a page needs for the current filters, computed once."""

    cube: pd.DataFrame
    cyc: pd.DataFrame
    k: dict
    maturity: pd.DataFrame  # per month of the flow/area selection, months not filtered
    open_selected: pd.DataFrame  # open months inside the selected window


def slice_for(f: dd.Filters) -> Slice:
    cube_all, cyc_all = dd.load("kpi_cube"), dd.load("kpi_cube_cycle_days")
    cube, cyc = dd.apply(cube_all, f), dd.apply(cyc_all, f)
    k = dd.kpis(cube, cyc)
    if not f.active:
        # Unfiltered: use the exact values from metrics.json (the bins are within a day).
        o = dd.metrics()["overview"]
        k["median_days"] = o["median_days_po_to_payment"]
        k["p90_days"] = o["p90_days_po_to_payment"]
    maturity = dd.month_maturity(dd.apply(cube_all, f.without_months()))
    chosen = set(pd.to_datetime(cube["po_month"]).unique())
    open_selected = maturity[maturity["is_open"] & maturity["po_month"].isin(chosen)]
    return Slice(cube, cyc, k, maturity, open_selected)


def _month_span(months: pd.Series) -> str:
    first, last = months.min(), months.max()
    if first == last:
        return f"{first:%b %Y}"
    return f"{first:%b %Y} – {last:%b %Y}"


def open_month_notice(s: Slice) -> None:
    """Say so when the selection includes months the log ends before they could finish."""
    if s.open_selected.empty:
        return
    n = len(s.open_selected)
    months = "month" if n == 1 else "months"
    notice(
        f"<b>{n} order {months} ({_month_span(s.open_selected['po_month'])}) were still open</b> "
        "when the log ended: many of their items were not yet paid or reworked, so times and "
        "rates for them look better than they will end up. Tick <b>Settled months only</b> in "
        "the sidebar to leave them out (ADR 0007).",
        tone="info",
    )


def _shade_open(fig: go.Figure, maturity: pd.DataFrame, row=None, col=None) -> None:
    open_m = maturity.loc[maturity["is_open"], "po_month"]
    if open_m.empty:
        return
    x0 = open_m.min() - pd.Timedelta(days=15)
    x1 = open_m.max() + pd.Timedelta(days=15)
    kw = {} if row is None else {"row": row, "col": col}
    fig.add_vrect(x0=x0, x1=x1, fillcolor=OPEN_FILL, line_width=0, layer="below", **kw)


def month_chart(s: Slice) -> None:
    """Items per order month (bars) and straight-through rate for settled months (line)."""
    mon = dd.rates_by(s.cube, "po_month")
    if mon.empty:
        st.info("No items match the filters.")
        return
    mon["month"] = pd.to_datetime(mon["po_month"])
    mon = mon.merge(s.maturity[["po_month", "is_open"]], left_on="month", right_on="po_month")
    settled = mon[~mon["is_open"]]
    fig = go.Figure()
    fig.add_bar(
        x=mon["month"],
        y=mon["n_items"],
        marker_color=["#E2E8F0" if o else "#C7D2FE" for o in mon["is_open"]],
        marker_pattern_shape=["/" if o else "" for o in mon["is_open"]],
        marker_pattern_fgcolor="#94A3B8",
        name="items",
        hovertemplate="%{x|%b %Y}: %{y:,} items<extra></extra>",
    )
    fig.add_scatter(
        x=settled["month"],
        y=settled["clean_rate"],
        yaxis="y2",
        mode="lines+markers",
        name="straight through (settled months)",
        line=dict(color=TEAL, width=3),
        marker=dict(size=7, color=TEAL, line=dict(color="white", width=1.3)),
        hovertemplate="%{y:.1%} straight through<extra></extra>",
    )
    fig.update_layout(
        yaxis=dict(title="items"),
        yaxis2=dict(overlaying="y", side="right", tickformat=".0%", range=[0, 1.02], dtick=0.25),
        showlegend=False,
        bargap=0.25,
    )
    plot(fig, 320)


TREND_ISSUES = [
    ("invoice_before_po_rate", "Invoice before order", AMBER),
    ("paid_before_gr_rate", "Paid before receipt", ROSE),
    ("sod_item_share", "SoD conflict items", VIOLET),
]


def control_trend(s: Slice) -> None:
    """Continuous-controls view: each control's rate per order month, open months shaded."""
    mon = dd.rates_by(s.cube, "po_month")
    if mon.empty:
        st.info("No items match the filters.")
        return
    mon["month"] = pd.to_datetime(mon["po_month"])
    fig = make_subplots(
        rows=1, cols=3, subplot_titles=[t for _, t, _ in TREND_ISSUES], horizontal_spacing=0.07
    )
    mon = mon.merge(s.maturity[["po_month", "is_open"]], left_on="month", right_on="po_month")
    settled = mon[~mon["is_open"]]
    # The open tail is drawn dotted from the last settled month on, so the line stays joined.
    tail = mon[mon["month"] >= settled["month"].max()] if not settled.empty else mon
    for i, (col, title, color) in enumerate(TREND_ISSUES, start=1):
        for part, dash, opacity in ((settled, "solid", 1.0), (tail, "dot", 0.45)):
            fig.add_scatter(
                x=part["month"],
                y=part[col],
                mode="lines+markers",
                line=dict(color=color, width=2.6, dash=dash),
                marker=dict(size=6, color=color),
                opacity=opacity,
                name=title,
                hovertemplate="%{x|%b %Y}: %{y:.2%}<extra></extra>",
                row=1,
                col=i,
            )
        _shade_open(fig, s.maturity[s.maturity["po_month"].isin(mon["month"])], row=1, col=i)
        peak = settled[col].max() if not settled.empty else mon[col].max()
        if pd.notna(peak) and peak > 0:
            # Scale to the settled months: a tiny, half-finished month must not flatten the rest.
            fig.update_yaxes(range=[0, peak * 1.6], row=1, col=i)
    fig.update_yaxes(tickformat=".1%", rangemode="tozero")
    fig.update_xaxes(dtick="M3", tickformat="%b %y")
    fig.update_layout(showlegend=False)
    fig.update_annotations(font=dict(size=13, color=INK))
    plot(fig, 280, top=34)


def drivers(cube: pd.DataFrame, issues: list[str], key: str) -> None:
    """Which flow x spend area segments hold the extra cases of an issue (excess analysis)."""
    choice = st.segmented_control(
        "Issue",
        options=issues,
        format_func=lambda i: dd.ISSUES[i][0],
        default=issues[0],
        key=key,
        label_visibility="collapsed",
    )
    issue = choice or issues[0]
    seg = cube.assign(segment=cube["spend_area"] + "  ·  " + cube["flow"])
    g = dd.excess_by(seg, issue, "segment")
    positive = g[g["excess"] > 0]
    if positive.empty:
        st.info("No segment has more cases than the average rate would give.")
        return
    top = positive.head(8)
    share3 = positive["excess"].head(3).sum() / positive["excess"].sum()
    overall = g["overall_rate"].iloc[0]
    html(
        f'<p class="sub">Overall rate {pct(overall)}. The top three segments hold '
        f"<b>{pct(share3, 0)}</b> of all extra cases: start there.</p>"
    )
    fig = go.Figure(
        go.Bar(
            x=top["excess"][::-1],
            y=top["segment"][::-1],
            orientation="h",
            marker_color=ROSE if issue in ("sod", "paid_before_gr") else AMBER,
            text=[
                f"+{e:,.0f}  ·  {o:,.0f} of {b:,.0f} ({pct(r)})"
                for e, o, b, r in zip(
                    top["excess"][::-1],
                    top["observed"][::-1],
                    top["base"][::-1],
                    top["rate"][::-1],
                    strict=True,
                )
            ],
            textposition="outside",
            cliponaxis=False,
            hovertemplate="%{y}<br>%{x:,.0f} more cases than the average rate<extra></extra>",
        )
    )
    fig.update_xaxes(
        title="extra cases beyond the overall rate", range=[0, top["excess"].max() * 1.6]
    )
    plot(fig, 70 + 38 * len(top))


def stage_legend(catalog: dict[str, dict]) -> None:
    labels = {
        "requisition": "Requisition",
        "order": "Order",
        "receipt": "Goods receipt",
        "invoice": "Invoice",
        "payment": "Payment",
        "rework": "Rework",
    }
    body = "".join(chip(labels[k], *pm.STAGE_COLORS[k]) for k in labels)
    html(f'<div class="legend">{body}</div>')


def process_explorer(dfg: pd.DataFrame, catalog: dict[str, dict]) -> None:
    left, right = st.columns([1, 1.4])
    with left:
        mode = st.segmented_control(
            "View",
            options=["frequency", "waiting"],
            format_func=lambda m: "How many items" if m == "frequency" else "How long they wait",
            default="frequency",
            key="map_mode",
        )
    with right:
        n_edges = st.slider("Detail: hand-overs shown", 6, 30, 14, key="map_detail")
    stage_legend(catalog)
    st.graphviz_chart(pm.to_dot(dfg, catalog, n_edges, mode or "frequency"), width="stretch")
    slow = pm.bottlenecks(dfg)
    if not slow.empty:
        html(
            '<div class="section" style="font-size:1.02rem;margin-top:8px">Slowest common hand-overs</div>'
        )
        stats(
            [
                (
                    f"{r.from_activity} → {r.to_activity}",
                    f"{r.median_days:.0f} d",
                    f"median wait · {num(r.n_items)} items",
                    ROSE if i == 0 else AMBER,
                )
                for i, r in enumerate(slow.itertuples())
            ]
        )
        html(
            '<p class="sub">Waits after an invoice is booked can be agreed payment terms, which '
            "the log does not contain: check terms before calling them delays.</p>"
        )


def path_list(variants: pd.DataFrame, catalog: dict[str, dict], n: int = 8) -> None:
    """Top paths as readable step chips, coloured like the process map."""
    rows = ""
    top_share = variants["share_of_items"].max() or 1
    for i, v in enumerate(variants.head(n).itertuples()):
        steps = dd.variant_steps(v.variant)
        chips = '<span class="arrow">→</span>'.join(
            chip(s, *pm.STAGE_COLORS[pm.stage_of(s, catalog)]) for s in steps
        )
        if pd.isna(v.clean_rate):
            quality = "not paid in this log (consignment is invoiced elsewhere)"
        else:
            quality = f"{pct(v.clean_rate)} straight through"
        days = (
            ""
            if pd.isna(v.avg_days_po_to_payment)
            else f" · avg {v.avg_days_po_to_payment:.0f} d to pay"
        )
        rows += (
            f'<div class="variant" style="animation-delay:{i * 0.05:.2f}s"><div class="variant-top">'
            f"<b>#{v.variant_rank} · {pct(v.share_of_items)} of items</b>"
            f"<small>{num(v.n_items)} items · {quality}{days}</small></div>"
            f'<div class="share"><div style="width:{100 * v.share_of_items / top_share:.1f}%"></div></div>'
            f'<div class="chips">{chips}</div></div>'
        )
    html(f'<div class="variants">{rows}</div>')


def score_breakdown(row: pd.Series, weights: dict[str, float], scored: pd.DataFrame) -> None:
    """Why a vendor has its score: points per signal, and its raw rates against the median."""
    parts = dd.risk_breakdown(row, weights)
    labels = {
        "after_the_fact": ("Invoice before order", AMBER, "after_the_fact_rate"),
        "rework": ("Rework", INDIGO, "rework_rate"),
        "payment_block": ("Payment block lifted", TEAL, "payment_block_rate"),
    }
    fig = go.Figure()
    for key, points in parts.items():
        name, color, _ = labels[key]
        fig.add_bar(
            x=[points],
            y=[""],
            orientation="h",
            name=f"{name} ({weights[key]:.0f}%)",
            marker_color=color,
            text=[f"{points:.1f}"],
            textposition="inside",
            hovertemplate=f"{name}: %{{x:.1f}} points<extra></extra>",
        )
    fig.update_layout(barmode="stack", bargap=0.35, legend_traceorder="normal")
    fig.update_xaxes(range=[0, 100], title="score points (0–100)")
    plot(fig, 150)
    stats(
        [
            (
                labels[key][0],
                pct(row[labels[key][2]]),
                f"median scored vendor {pct(scored[labels[key][2]].median())}",
                labels[key][1],
            )
            for key in parts
        ]
    )
