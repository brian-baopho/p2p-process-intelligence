"""The five pages. Each page: a headline, four KPI cards, charts, and one clear message."""

from __future__ import annotations

import pandas as pd
import plotly.express as px
import streamlit as st

import dashboard_data as dd
from dashboard_ui import (
    AMBER,
    FLOW_COLORS,
    INDIGO,
    ROSE,
    SLATE,
    TEAL,
    VIOLET,
    bars,
    callouts,
    cards,
    days,
    footnote,
    hero,
    num,
    pct,
    plot,
    section,
)


def _filtered(f: dd.Filters):
    cube = dd.apply(dd.load("kpi_cube"), f)
    cyc = dd.apply(dd.load("kpi_cube_cycle_days"), f)
    k = dd.kpis(cube, cyc)
    if not f.active:
        # Unfiltered: use the exact values from metrics.json (the bins are within a day).
        o = dd.metrics()["overview"]
        k["median_days"] = o["median_days_po_to_payment"]
        k["p90_days"] = o["p90_days_po_to_payment"]
    return cube, cyc, k


def overview(f: dd.Filters) -> None:
    m = dd.metrics()
    o, d, vend = m["overview"], m["derived"], m["invoice_before_po_vendors"]
    cube, cyc, k = _filtered(f)
    hero(
        "Purchase-to-pay · process mining",
        "Where does the process lose time and break its own controls?",
        f"{num(o['n_events'])} real ERP events from {num(o['n_items'])} purchase order items of a "
        "multinational coatings company, turned into tested KPIs and three findings.",
        ["BPI Challenge 2019 · CC BY 4.0", "Python · DuckDB · dbt", "every number tested"],
    )
    cards(
        [
            ("Items", num(k["n_items"]), f"{num(k['n_completed'])} paid", INDIGO, "layers"),
            ("Straight through", pct(k["clean_rate"]), "of paid items had no issue", TEAL, "check"),
            (
                "Invoice before order",
                pct(k["invoice_before_po_value_share"]),
                f"of order value · {num(k['n_invoice_before_po'])} items",
                AMBER,
                "file",
            ),
            (
                "SoD conflicts",
                num(k["n_sod_conflict_items"]),
                f"items ({pct(k['sod_item_share'])}) with one person in two roles",
                ROSE,
                "users",
            ),
        ]
    )
    section("Three findings", "Computed on all in-scope items and tested in CI.", filtered=False)
    callouts(
        [
            (
                AMBER,
                "Compliance · after-the-fact buying",
                pct(d["invoice_before_po_value_share"]),
                "of order value was invoiced before the order existed",
                f"{num(o['n_invoice_before_po'])} items. One vendor accounts for "
                f"{pct(vend['top_vendor_share'], 0)} of them and ten vendors for "
                f"{pct(vend['top10_vendor_share'], 0)}: framework contracts with those ten would "
                "remove most of it.",
            ),
            (
                ROSE,
                "Controls · segregation of duties",
                num(o["n_sod_conflict_items"]),
                f"items where one of {m['n_sod_people']} named users did two controlled steps",
                f"Largest case: {m['top_sod_person']['person']} triggered "
                f"{m['top_sod_person']['rule_id']} on {num(m['top_sod_person']['n_items'])} items. "
                "Review the few users who hold most conflicts first.",
            ),
            (
                INDIGO,
                "Efficiency · rework",
                "+" + days(d["rework_extra_median_days"]),
                "median delay to payment for reworked items",
                f"{pct(o['rework_rate'])} of items were changed, cancelled or reversed: "
                f"{days(o['median_days_po_to_payment_rework'])} against "
                f"{days(o['median_days_po_to_payment_no_rework'])} for the rest.",
            ),
        ]
    )
    left, right = st.columns([1.5, 1])
    with left:
        section("Month by month", "Items per order month and their straight-through rate.", True)
        mon = dd.rates_by(cube, "po_month")
        if mon.empty:
            st.info("No items match the filters.")
        else:
            mon["month"] = pd.to_datetime(mon["po_month"])
            fig = px.bar(mon, x="month", y="n_items", labels={"month": "", "n_items": "items"})
            fig.update_traces(marker_color="#C7D2FE", hovertemplate="%{y:,} items<extra></extra>")
            fig.add_scatter(
                x=mon["month"],
                y=mon["clean_rate"],
                yaxis="y2",
                mode="lines+markers",
                name="straight through",
                line=dict(color=TEAL, width=3),
                marker=dict(size=7, color=TEAL, line=dict(color="white", width=1.3)),
                hovertemplate="%{y:.1%} straight through<extra></extra>",
            )
            fig.update_layout(
                yaxis2=dict(overlaying="y", side="right", tickformat=".0%", range=[0, 1]),
                showlegend=False,
            )
            plot(fig, 320)
    with right:
        section("Items by flow", "Four matching flows, by number of items.", True)
        fl = dd.rates_by(cube, "flow").sort_values("n_items", ascending=False)
        total = fl["n_items"].sum() or 1
        bars(
            [
                (
                    r.flow,
                    r.n_items / total,
                    f"{num(r.n_items)} · {pct(r.n_items / total)}",
                    FLOW_COLORS.get(r.flow, SLATE),
                )
                for r in fl.itertuples()
            ]
        )
    footnote(m)


def process(f: dd.Filters) -> None:
    m = dd.metrics()
    v, o = m["variants"], m["overview"]
    _, _, k = _filtered(f)
    hero(
        "Process mining",
        "How do items really move through the process?",
        "Each item's steps, in time order, form its path (variant). Repeated steps are collapsed, "
        "so twelve monthly goods receipts count as one.",
        [f"{num(v['n_variants'])} paths", f"{v['variants_for_80pct']} cover 80% of items"],
    )
    cards(
        [
            ("Paths", num(v["n_variants"]), "distinct activity sequences", INDIGO, "route"),
            ("Most common path", pct(v["top_variant_share"]), "of all items", TEAL, "layers"),
            (
                "Order to payment",
                days(k["median_days"]),
                f"median · 90% within {days(k['p90_days'])}",
                VIOLET,
                "clock",
            ),
            (
                "Invoice to payment",
                days(o["median_days_invoice_to_payment"]),
                "median, all items · may include payment terms",
                AMBER,
                "file",
            ),
        ]
    )
    section(
        "Process map",
        "The most frequent hand-overs. Line width = number of items; label = count and median wait.",
        False,
    )
    st.graphviz_chart(process_map(dd.load("kpi_dfg")), width="stretch")
    section("Top paths", "Share of items per path, coloured by straight-through rate.", False)
    var = dd.load("kpi_variants").head(12).copy()
    var["label"] = (
        "#" + var["variant_rank"].astype(str) + " · " + var["n_steps"].astype(str) + " steps"
    )
    fig = px.bar(
        var.iloc[::-1],
        x="share_of_items",
        y="label",
        orientation="h",
        color="clean_rate",
        color_continuous_scale=[ROSE, AMBER, TEAL],
        range_color=[0, 1],
        hover_data={"variant": True, "n_items": ":,", "label": False},
        labels={"share_of_items": "share of items", "label": "", "clean_rate": "straight through"},
    )
    fig.update_xaxes(tickformat=".0%")
    plot(fig, 420)
    footnote(m)


def process_map(dfg: pd.DataFrame, top_n: int = 18) -> str:
    """Graphviz DOT for the most frequent hand-overs between activities."""
    edges = dfg[dfg["from_activity"] != dfg["to_activity"]].nlargest(top_n, "n_transitions")
    peak = edges["n_transitions"].max()
    nodes = sorted(set(edges["from_activity"]) | set(edges["to_activity"]))
    lines = [
        "digraph G {",
        'rankdir=LR; bgcolor="transparent"; nodesep=0.35; ranksep=0.5;',
        'node [shape=box, style="rounded,filled", fontname="Helvetica", fontsize=11, '
        'color="#C7D2FE", fillcolor="#EEF2FF", fontcolor="#1E1B4B"];',
        'edge [fontname="Helvetica", fontsize=9, fontcolor="#475569"];',
    ]
    for n in nodes:
        if n in ("(start)", "(end)"):
            lines.append(f'"{n}" [shape=circle, fillcolor="#4F46E5", fontcolor="white", label=""];')
        else:
            lines.append(f'"{n}";')
    for _, e in edges.iterrows():
        width = 0.6 + 5.4 * e["n_transitions"] / peak
        wait = "" if pd.isna(e["median_hours"]) else f"\\n{e['median_hours'] / 24:.1f} d"
        lines.append(
            f'"{e["from_activity"]}" -> "{e["to_activity"]}" '
            f'[penwidth={width:.2f}, color="#6366F1AA", label="{e["n_transitions"]:,}{wait}"];'
        )
    lines.append("}")
    return "\n".join(lines)


def compliance(f: dd.Filters) -> None:
    m = dd.metrics()
    cube, cyc, k = _filtered(f)
    hero(
        "Compliance",
        "Is the process keeping its own rules?",
        "Three checks: invoices dated before the order, invoices paid before goods were received, "
        "and one person doing two steps that should be separated.",
        ["3-way and 2-way matching", "4 SoD rules · named users only"],
    )
    cards(
        [
            (
                "Invoice before order",
                pct(k["invoice_before_po_rate"]),
                f"of invoiced items · {num(k['n_invoice_before_po'])}",
                AMBER,
                "file",
            ),
            (
                "Value affected",
                pct(k["invoice_before_po_value_share"]),
                "of order value",
                AMBER,
                "pie",
            ),
            (
                "Paid before receipt",
                num(k["n_paid_before_goods_receipt"]),
                f"{pct(k['paid_before_goods_receipt_rate'], 2)} of paid 3-way items",
                ROSE,
                "truck",
            ),
            (
                "SoD conflict items",
                num(k["n_sod_conflict_items"]),
                pct(k["sod_item_share"]) + " of items",
                ROSE,
                "users",
            ),
        ]
    )
    left, right = st.columns([1, 1])
    with left:
        section(
            "After-the-fact buying by spend area",
            "Share of order value invoiced before the order.",
            True,
        )
        sa = dd.rates_by(cube, "spend_area")
        sa = (
            sa[sa["n_items"] >= 100]
            .sort_values("invoice_before_po_value_share", ascending=False)
            .head(10)
        )
        bars(
            [
                (
                    r.spend_area,
                    r.invoice_before_po_value_share or 0,
                    f"{pct(r.invoice_before_po_value_share)} · {num(r.n_invoice_before_po)} items",
                    AMBER,
                )
                for r in sa.itertuples()
            ]
        )
    with right:
        section("Segregation-of-duties rules", "Items per rule; colour = number of people.", False)
        sod = dd.load("kpi_sod")
        fig = px.bar(
            sod,
            x="rule_name",
            y="n_items",
            color="n_people",
            text="n_items",
            color_continuous_scale=[AMBER, ROSE],
            labels={"rule_name": "", "n_items": "items", "n_people": "people"},
            hover_data={"why_it_matters": True},
        )
        fig.update_traces(texttemplate="%{text:,}", textposition="outside", cliponaxis=False)
        plot(fig, 340)
    section(
        "Where the issues sit",
        "Spend areas with at least 500 items, lowest straight-through first.",
        True,
    )
    sa = dd.rates_by(cube, "spend_area")
    sa = sa[sa["n_items"] >= 500].sort_values("clean_rate")
    st.dataframe(
        pd.DataFrame(
            {
                "Spend area": sa["spend_area"],
                "Items": sa["n_items"],
                "Straight through": sa["clean_rate"],
                "Invoice before order": sa["invoice_before_po_rate"],
                "Rework": sa["rework_rate"],
                "SoD conflict items": sa["n_sod_conflict_items"],
            }
        ),
        hide_index=True,
        width="stretch",
        column_config={
            "Items": st.column_config.NumberColumn(format="%d"),
            "Straight through": st.column_config.ProgressColumn(
                format="percent", min_value=0, max_value=1
            ),
            "Invoice before order": st.column_config.NumberColumn(format="percent"),
            "Rework": st.column_config.NumberColumn(format="percent"),
        },
    )
    footnote(m)


def vendors(f: dd.Filters) -> None:
    m = dd.metrics()
    par_m, risk_m, vend = m["vendor_pareto"], m["vendor_risk"], m["invoice_before_po_vendors"]
    hero(
        "Spend and vendors",
        "Which vendors deserve a conversation first?",
        "Spend concentration with ABC classes, and a transparent watchlist score built only from "
        "signals the log really contains.",
        [f"{num(par_m['n_vendors'])} vendors", f"{risk_m['n_scored_vendors']} scored"],
    )
    cards(
        [
            (
                "Class A vendors",
                num(par_m["n_class_a"]),
                f"hold {pct(par_m['class_a_value_share'], 0)} of order value",
                INDIGO,
                "pie",
            ),
            ("Top ten vendors", pct(par_m["top10_value_share"]), "of order value", TEAL, "layers"),
            (
                "After-the-fact, top 10",
                pct(vend["top10_vendor_share"], 0),
                "of invoice-before-order items",
                AMBER,
                "file",
            ),
            (
                "Scored vendors",
                num(risk_m["n_scored_vendors"]),
                "with 30+ invoiced items",
                ROSE,
                "flag",
            ),
        ]
    )
    left, right = st.columns([1, 1.25])
    with left:
        section(
            "Spend concentration",
            "Cumulative share of order value, vendors ranked (log scale).",
            False,
        )
        par = dd.load("kpi_vendor_pareto")
        fig = px.area(
            par,
            x="value_rank",
            y="cumulative_share",
            color="abc_class",
            color_discrete_map={"A": INDIGO, "B": TEAL, "C": SLATE},
            labels={
                "value_rank": "vendors, ranked by order value",
                "cumulative_share": "cumulative share of value",
                "abc_class": "class",
            },
            hover_data={"vendor_id": True, "n_items": ":,"},
        )
        fig.update_yaxes(tickformat=".0%", range=[0, 1.02])
        fig.update_xaxes(type="log")
        plot(fig, 400)
    with right:
        section(
            "Vendor watchlist",
            "Score 0–100: after-the-fact invoices 50%, rework 30%, "
            "lifted payment blocks 20%. A review priority, not a verdict.",
            False,
        )
        risk = dd.load("vendor_risk")
        watch = pd.DataFrame(
            {
                "Vendor": risk["vendor_id"],
                "Score": risk["risk_score"],
                "Items": risk["n_invoiced_items"],
                "Invoice before order": risk["after_the_fact_rate"],
                "Rework": risk["rework_rate"],
                "Payment block lifted": risk["payment_block_rate"],
            }
        )
        st.dataframe(
            watch.head(12),
            hide_index=True,
            width="stretch",
            height=340,
            column_config={
                "Score": st.column_config.ProgressColumn(format="%.0f", min_value=0, max_value=100),
                "Items": st.column_config.NumberColumn(format="%d"),
                "Invoice before order": st.column_config.NumberColumn(format="percent"),
                "Rework": st.column_config.NumberColumn(format="percent"),
                "Payment block lifted": st.column_config.NumberColumn(format="percent"),
            },
        )
        st.download_button(
            "Download the full watchlist (CSV)",
            watch.to_csv(index=False).encode("utf-8"),
            file_name="vendor_watchlist.csv",
            mime="text/csv",
        )
    footnote(m)


def efficiency(f: dd.Filters) -> None:
    m = dd.metrics()
    d = m["derived"]
    cube, cyc, k = _filtered(f)
    blocks = {b["flow"]: b for b in m["payment_blocks"]}
    bl = blocks.get("3-way, invoice before GR", {})
    hero(
        "Efficiency",
        "Where does time go between order and payment?",
        "Rework, payment blocks and waiting. Part of the wait after an invoice is booked may be "
        "agreed payment terms, which the log does not contain.",
        ["order to first payment", "rework catalogue · ADR 0003"],
    )
    cards(
        [
            ("Rework", pct(k["rework_rate"]), f"of items · {num(k['n_rework'])}", INDIGO, "repeat"),
            (
                "Cost of rework",
                "+" + days(d["rework_extra_median_days"]),
                "median delay to payment, all items",
                ROSE,
                "clock",
            ),
            (
                "Order to payment",
                days(k["median_days"]),
                f"median · 90% within {days(k['p90_days'])}",
                TEAL,
                "truck",
            ),
            (
                "Payment blocks",
                pct(bl.get("blocked_share"), 0),
                "of paid 3-way-before-GR items had one lifted",
                AMBER,
                "flag",
            ),
        ]
    )
    left, right = st.columns([1.2, 1])
    with left:
        section(
            "Order to payment", "Items per day from order to first payment (capped at 365).", True
        )
        if cyc.empty:
            st.info("No paid items match the filters.")
        else:
            h = cyc.groupby(["flow", "day"], as_index=False)["n_items"].sum()
            fig = px.bar(
                h,
                x="day",
                y="n_items",
                color="flow",
                color_discrete_map=FLOW_COLORS,
                labels={"day": "days", "n_items": "items", "flow": ""},
            )
            fig.update_layout(bargap=0)
            plot(fig, 360)
    with right:
        section(
            "What gets reworked",
            "Items per kind of change; colour = median days to payment.",
            False,
        )
        rw = dd.load("kpi_rework").head(8)
        fig = px.bar(
            rw.iloc[::-1],
            x="n_items",
            y="activity",
            orientation="h",
            color="median_days_po_to_payment",
            color_continuous_scale=[TEAL, AMBER, ROSE],
            labels={"n_items": "items", "activity": "", "median_days_po_to_payment": "median days"},
        )
        plot(fig, 360)
    section(
        "Payment blocks",
        "Paid 3-way items: invoice-to-payment time with and without a lifted block.",
        False,
    )
    callouts(
        [
            (
                AMBER if b["flow"].endswith("before GR") else TEAL,
                b["flow"],
                f"{days(b['median_days_invoice_to_payment_blocked'])} vs "
                f"{days(b['median_days_invoice_to_payment_unblocked'])}",
                f"{pct(b['blocked_share'], 0)} of paid items had a payment block lifted",
                "Median days from booking the invoice to paying it, with a block versus without.",
            )
            for b in m["payment_blocks"]
        ]
    )
    footnote(m)
