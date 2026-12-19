"""The five pages. Each page: a question, four KPI cards, evidence, and what to do about it."""

from __future__ import annotations

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

import dashboard_data as dd
import dashboard_sections as sec
from dashboard_ui import (
    AMBER,
    FLOW_COLORS,
    INDIGO,
    ROSE,
    SLATE,
    TEAL,
    VIOLET,
    bars,
    callout_html,
    callouts,
    cards,
    days,
    footnote,
    hero,
    html,
    num,
    pct,
    plot,
    section,
    stats,
)

# Filled by streamlit_app.py once the pages exist, so a finding can link to its evidence.
PAGE_LINKS: dict[str, object] = {}


def _link(page: str, label: str) -> None:
    if page in PAGE_LINKS:
        st.page_link(PAGE_LINKS[page], label=label, icon=":material/arrow_forward:")


def overview(f: dd.Filters) -> None:
    m = dd.metrics()
    o, d, vend = m["overview"], m["derived"], m["invoice_before_po_vendors"]
    s = sec.slice_for(f)
    k = s.k
    hero(
        "Purchase-to-pay · process mining",
        "Where does the process lose time and break its own controls?",
        f"{num(o['n_events'])} real ERP events from {num(o['n_items'])} purchase order items of a "
        "multinational coatings company, turned into tested KPIs and three actions.",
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
    sec.open_month_notice(s)
    section(
        "What to do first",
        "Three findings, each with an owner and a first step. Computed on all in-scope items.",
        filtered=False,
    )
    top_sod = m["top_sod_person"]
    findings = [
        (
            "compliance",
            "See vendors and the what-if",
            (
                AMBER,
                "Compliance · after-the-fact buying",
                pct(d["invoice_before_po_value_share"]),
                "of order value was invoiced before the order existed",
                f"{num(o['n_invoice_before_po'])} items. One vendor accounts for "
                f"{pct(vend['top_vendor_share'], 0)} of them and ten vendors for "
                f"{pct(vend['top10_vendor_share'], 0)}.",
            ),
            (
                "Category managers in purchasing",
                "Offer framework contracts or catalogue orders to the ten vendors.",
            ),
        ),
        (
            "compliance",
            "See the four SoD rules",
            (
                ROSE,
                "Controls · segregation of duties",
                num(o["n_sod_conflict_items"]),
                f"items where one of {m['n_sod_people']} named users did two controlled steps",
                f"Largest case: {top_sod['person']} triggered {top_sod['rule_id']} on "
                f"{num(top_sod['n_items'])} items.",
            ),
            (
                "Internal control with the ERP role owners",
                "Review the users who hold most conflicts, then add the rules to role design.",
            ),
        ),
        (
            "efficiency",
            "See what gets reworked",
            (
                INDIGO,
                "Efficiency · rework",
                "+" + days(d["rework_extra_median_days"]),
                "median delay to payment for reworked items",
                f"{pct(o['rework_rate'])} of items were changed, cancelled or reversed: "
                f"{days(o['median_days_po_to_payment_rework'])} against "
                f"{days(o['median_days_po_to_payment_no_rework'])} for the rest.",
            ),
            (
                "Purchasing with production planning",
                "Ask why quantities change after ordering before automating anything.",
            ),
        ),
    ]
    for col, (page, label, card, action) in zip(st.columns(3), findings, strict=True):
        with col:
            html(callout_html(*card, action=action))
            _link(page, label)
    left, right = st.columns([1.5, 1])
    with left:
        section(
            "Month by month",
            "Items per order month; line = straight-through rate. Hatched months were still "
            "open when the log ended, so they get no rate.",
            True,
        )
        sec.month_chart(s)
    with right:
        section("Items by flow", "Four matching flows, by number of items.", True)
        fl = dd.rates_by(s.cube, "flow").sort_values("n_items", ascending=False)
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
    s = sec.slice_for(f)
    k = s.k
    catalog = dd.activity_catalog()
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
    sec.open_month_notice(s)
    section(
        "Process explorer",
        "Switch between how many items take a hand-over and how long they wait; "
        "move the slider for more or less detail.",
        False,
    )
    sec.process_explorer(dd.load("kpi_dfg"), catalog)
    section(
        "Top paths",
        f"The eight most common paths, step by step. {v['variants_for_80pct']} paths cover 80% "
        "of items.",
        False,
    )
    sec.path_list(dd.load("kpi_variants"), catalog)
    footnote(m)


def compliance(f: dd.Filters) -> None:
    m = dd.metrics()
    s = sec.slice_for(f)
    cube, k = s.cube, s.k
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
    sec.open_month_notice(s)
    section(
        "Controls month by month",
        "Each control's rate per order month; shaded months were still open at the log's end.",
        True,
    )
    sec.control_trend(s)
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
        section("Segregation-of-duties rules", "Items per rule and the people involved.", False)
        sod = dd.load("kpi_sod").sort_values("n_items")
        fig = go.Figure(
            go.Bar(
                x=sod["n_items"],
                y=sod["rule_name"],
                orientation="h",
                marker_color=[ROSE if p <= 5 else AMBER for p in sod["n_people"]],
                text=[
                    f"{n:,} items · {p} people"
                    for n, p in zip(sod["n_items"], sod["n_people"], strict=True)
                ],
                textposition="outside",
                cliponaxis=False,
                customdata=sod["why_it_matters"],
                hovertemplate="%{y}<br>%{customdata}<extra></extra>",
            )
        )
        fig.update_xaxes(title="items", range=[0, sod["n_items"].max() * 2])
        plot(fig, 300)
        html(
            '<p class="sub">Rose: five people or fewer hold all conflicts of the rule, so a '
            "role change fixes it fast.</p>"
        )
    section(
        "Where the extra cases come from",
        "Segments (spend area · flow) with more cases than the overall rate would give. "
        "Big bars are where a review pays off most.",
        True,
    )
    sec.drivers(cube, ["invoice_before_po", "sod", "paid_before_gr"], key="drivers_compliance")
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
            "Items": st.column_config.NumberColumn(format="localized"),
            "Straight through": st.column_config.ProgressColumn(
                format="percent", min_value=0, max_value=1
            ),
            "Invoice before order": st.column_config.NumberColumn(format="percent"),
            "Rework": st.column_config.NumberColumn(format="percent"),
            "SoD conflict items": st.column_config.NumberColumn(format="localized"),
        },
    )
    footnote(m)


def vendors(f: dd.Filters) -> None:
    m = dd.metrics()
    par_m, risk_m, vend = m["vendor_pareto"], m["vendor_risk"], m["invoice_before_po_vendors"]
    weights = dd.risk_settings()
    hero(
        "Spend and vendors",
        "Which vendors deserve a conversation first?",
        "Spend concentration with ABC classes, a what-if for framework contracts, and a "
        "transparent watchlist score built only from signals the log really contains.",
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
                f"with {weights['min_items']}+ invoiced items",
                ROSE,
                "flag",
            ),
        ]
    )
    left, right = st.columns([1, 1])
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
        plot(fig, 380)
    with right:
        section(
            "What if: framework contracts",
            "Move the sliders to size the first action. An assumption to discuss, not a forecast.",
            False,
        )
        n = st.select_slider(
            "Framework contracts with the top … vendors",
            options=list(dd.FRAMEWORK_STEPS),
            value=10,
            key="whatif_vendors",
        )
        adoption = st.slider(
            "Share of their after-the-fact orders that move to the contract",
            0,
            100,
            80,
            step=5,
            format="%d%%",
            key="whatif_adoption",
        )
        sc = dd.framework_scenario(m, n, adoption / 100)
        stats(
            [
                (
                    "Items avoided",
                    num(sc["items_avoided"]),
                    f"of {num(sc['items_today'])} invoiced before the order",
                    TEAL,
                ),
                (
                    "Rate today → after",
                    f"{pct(sc['rate_today'], 2)} → {pct(sc['rate_after'], 2)}",
                    "of invoiced items",
                    AMBER,
                ),
            ]
        )
        html(
            f'<p class="sub">These {n} vendors hold {pct(sc["share_of_cases_at_these_vendors"], 0)} '
            "of all invoice-before-order items; the rest is spread over many vendors.</p>"
        )
    section(
        "Vendor watchlist",
        f"Score 0–100: invoice before order {weights['after_the_fact']:.0f}%, rework "
        f"{weights['rework']:.0f}%, lifted payment blocks {weights['payment_block']:.0f}%. "
        "A review priority, not a verdict. Click a row to see why a vendor scores high.",
        False,
    )
    risk = dd.load("vendor_risk")
    query = st.text_input(
        "Find a vendor", placeholder="Find a vendor, e.g. vendorID_0550", key="vendor_query"
    )
    shown = (
        risk[risk["vendor_id"].str.contains(query.strip(), case=False, regex=False)]
        if query
        else risk
    )
    watch = pd.DataFrame(
        {
            "Rank": shown["risk_rank"],
            "Vendor": shown["vendor_id"],
            "Score": shown["risk_score"],
            "Invoiced items": shown["n_invoiced_items"],
            "Invoice before order": shown["after_the_fact_rate"],
            "Rework": shown["rework_rate"],
            "Payment block lifted": shown["payment_block_rate"],
        }
    )
    event = st.dataframe(
        watch,
        hide_index=True,
        width="stretch",
        height=320,
        on_select="rerun",
        selection_mode="single-row",
        key="watchlist",
        column_config={
            "Score": st.column_config.ProgressColumn(format="%.1f", min_value=0, max_value=100),
            "Invoiced items": st.column_config.NumberColumn(format="localized"),
            "Invoice before order": st.column_config.NumberColumn(format="percent"),
            "Rework": st.column_config.NumberColumn(format="percent"),
            "Payment block lifted": st.column_config.NumberColumn(format="percent"),
        },
    )
    rows = getattr(getattr(event, "selection", None), "rows", None) or [0]
    if not shown.empty:
        chosen = shown.iloc[min(rows[0], len(shown) - 1)]
        html(
            f'<div class="section" style="font-size:1.02rem">Why {chosen["vendor_id"]} scores '
            f"{chosen['risk_score']:.1f}</div>"
        )
        sec.score_breakdown(chosen, weights, risk)
    st.download_button(
        "Download the full watchlist (CSV)",
        watch.to_csv(index=False).encode("utf-8"),
        file_name="vendor_watchlist.csv",
        mime="text/csv",
        icon=":material/download:",
    )
    footnote(m)


def efficiency(f: dd.Filters) -> None:
    m = dd.metrics()
    d = m["derived"]
    s = sec.slice_for(f)
    cube, cyc, k = s.cube, s.cyc, s.k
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
    sec.open_month_notice(s)
    left, right = st.columns([1.2, 1])
    with left:
        section("Order to payment", "Paid items per week from order to first payment.", True)
        if cyc.empty:
            st.info("No paid items match the filters.")
        else:
            h = cyc.assign(week=(cyc["day"] // 7) * 7 + 3.5)
            h = h.groupby(["flow", "week"], as_index=False)["n_items"].sum()
            fig = px.bar(
                h,
                x="week",
                y="n_items",
                color="flow",
                color_discrete_map=FLOW_COLORS,
                labels={"week": "days from order to payment", "n_items": "items", "flow": ""},
            )
            fig.update_traces(width=7, hovertemplate="~%{x:.0f} days: %{y:,} items<extra></extra>")
            # Median label sits left of its line and the 90% label right of its line,
            # so the two never overlap when the lines are close.
            for value, label, dash, side in (
                (k["median_days"], "median", "solid", "top left"),
                (k["p90_days"], "90%", "dot", "top right"),
            ):
                if value is not None:
                    fig.add_vline(
                        x=value,
                        line_dash=dash,
                        line_color="#1E1B4B",
                        annotation_text=f"{label} {value:.0f} d",
                        annotation_position=side,
                    )
            fig.update_layout(bargap=0)
            plot(fig, 360)
    with right:
        section(
            "What gets reworked",
            "Items per kind of change, with their median days to payment.",
            False,
        )
        rw = dd.load("kpi_rework").head(8).iloc[::-1]
        fig = go.Figure(
            go.Bar(
                x=rw["n_items"],
                y=rw["activity"],
                orientation="h",
                marker=dict(
                    color=rw["median_days_po_to_payment"],
                    colorscale=[TEAL, AMBER, ROSE],
                    showscale=False,
                ),
                text=[
                    f"{n:,} · {dd_:.0f} d" if pd.notna(dd_) else f"{n:,}"
                    for n, dd_ in zip(rw["n_items"], rw["median_days_po_to_payment"], strict=True)
                ],
                textposition="outside",
                cliponaxis=False,
                hovertemplate="%{y}: %{x:,} items<extra></extra>",
            )
        )
        fig.update_xaxes(title="items", range=[0, rw["n_items"].max() * 1.45])
        plot(fig, 360)
    section(
        "Where the extra rework comes from",
        "Segments (spend area · flow) with more cases than the overall rate would give.",
        True,
    )
    sec.drivers(cube, ["rework", "not_clean"], key="drivers_efficiency")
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
