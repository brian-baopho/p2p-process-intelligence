"""P2P Process Intelligence - one-page dashboard.

Reads only the small pre-aggregated tables in ``reports/app_data`` and the headline
numbers in ``reports/metrics.json``, both produced by ``p2p export``. No raw event
data ships with the app.
"""

from __future__ import annotations

import json
import os
from base64 import b64encode
from html import escape
from pathlib import Path

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

ROOT = Path(__file__).resolve().parents[1]
REPORTS = Path(os.environ.get("P2P_REPORTS_DIR", ROOT / "reports"))
DATA = REPORTS / "app_data"

INDIGO, TEAL, AMBER, ROSE, SLATE = "#4F46E5", "#0D9488", "#D97706", "#E11D48", "#64748B"
FLOW_COLORS = {
    "3-way, invoice before GR": INDIGO,
    "3-way, invoice after GR": TEAL,
    "2-way": AMBER,
    "Consignment": SLATE,
}

# Line icons (24x24 paths). Streamlit strips inline SVG from HTML, so each icon is embedded
# as a data-URI image. Idea and paths taken from the earlier p2p-spend-analytics dashboard.
ICONS = {
    "layers": "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
    "check": "M20 6L9 17l-5-5",
    "file": "M5 3h10l4 4v14H5zM9 10h6M9 14h6m-6 4h3",
    "truck": "M2 5h12v12H7M3 17H2v-5m12-4h4l4 5v4h-1m-4 0h-3M1 9h6m-2 8a2 2 0 1 0 4 0a2 2 0 1 0-4 0m12 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
    "flag": "M5 21V4q4-3 8 0t7 0v10q-3 3-7 0t-8 0",
    "clock": "M12 6v6l4 2m-13-2a9 9 0 1 0 18 0a9 9 0 1 0-18 0",
}

# One clean chart style: no toolbar, dark hover labels.
PLOT_CONFIG = {"displayModeBar": False, "scrollZoom": False}


def icon(name: str, color: str) -> str:
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" '
        f'fill="none" stroke="{color}" stroke-width="1.9" stroke-linecap="round" '
        f'stroke-linejoin="round"><path d="{ICONS[name]}"/></svg>'
    )
    return f'<img alt="" src="data:image/svg+xml;base64,{b64encode(svg.encode()).decode()}">'


st.set_page_config(page_title="P2P Process Intelligence", page_icon="🔎", layout="wide")


@st.cache_data
def load(name: str) -> pd.DataFrame:
    return pd.read_parquet(DATA / f"{name}.parquet")


@st.cache_data
def metrics() -> dict:
    return json.loads((REPORTS / "metrics.json").read_text())


def pct(x: float | None, digits: int = 1) -> str:
    return "n/a" if x is None or pd.isna(x) else f"{x * 100:.{digits}f}%"


def num(x: float | None) -> str:
    return "n/a" if x is None or pd.isna(x) else f"{x:,.0f}"


def style_fig(fig: go.Figure, height: int = 360) -> go.Figure:
    fig.update_layout(
        height=height,
        margin=dict(l=10, r=10, t=10, b=10),
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        font=dict(family="Inter, system-ui, sans-serif", color="#1E1B4B", size=13),
        legend=dict(orientation="h", yanchor="bottom", y=1.02, x=0),
        transition=dict(duration=500, easing="cubic-in-out"),
        hoverlabel=dict(bgcolor="#1E1B4B", font_color="white"),
    )
    fig.update_xaxes(gridcolor="#E5E7EB", zeroline=False)
    fig.update_yaxes(gridcolor="#E5E7EB", zeroline=False)
    return fig


CSS = """
<style>
@keyframes rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@keyframes shimmer { 0% { background-position: 0% 50%; } 100% { background-position: 100% 50%; } }
.block-container { padding-top: 1.6rem; max-width: 1240px; }
.hero {
  background: linear-gradient(120deg, #4F46E5, #7C3AED, #0D9488, #4F46E5);
  background-size: 300% 300%; animation: shimmer 18s ease-in-out infinite alternate;
  color: white; border-radius: 22px; padding: 30px 34px; margin-bottom: 18px;
  box-shadow: 0 18px 40px -18px rgba(79,70,229,.55);
}
.hero h1 { color: white; font-size: 2.1rem; margin: 0 0 6px 0; letter-spacing: -0.02em; }
.hero p { margin: 0; font-size: 1.05rem; opacity: .93; max-width: 860px; }
.badge { display: inline-block; background: rgba(255,255,255,.18); border: 1px solid rgba(255,255,255,.35);
  padding: 3px 11px; border-radius: 999px; font-size: .78rem; margin: 12px 6px 0 0; }
.kpi { background: white; border-radius: 18px; padding: 18px 18px 14px; border: 1px solid #EEF0F6;
  box-shadow: 0 6px 20px -12px rgba(30,27,75,.25); animation: rise .6s ease both; height: 100%; }
.kpi-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.kpi-icon { display: flex; padding: 7px; border-radius: 10px; }
.eyebrow { font-size: .7rem; letter-spacing: .12em; font-weight: 750; text-transform: uppercase; color: var(--c); opacity: .85; }
.kpi .label { color: #64748B; font-size: .82rem; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
.kpi .value { font-size: 1.9rem; font-weight: 750; margin: 4px 0 2px; letter-spacing: -0.02em; }
.kpi .note { color: #64748B; font-size: .84rem; line-height: 1.35; }
.finding { background: white; border-radius: 18px; padding: 20px 22px; border-left: 6px solid var(--c);
  box-shadow: 0 6px 20px -12px rgba(30,27,75,.25); animation: rise .7s ease both; height: 100%; }
.finding .big { font-size: 2.2rem; font-weight: 800; color: var(--c); letter-spacing: -0.02em; }
.finding h4 { margin: 2px 0 6px; font-size: 1.05rem; }
.finding p { margin: 0; color: #475569; font-size: .92rem; line-height: 1.45; }
.section { font-size: 1.35rem; font-weight: 750; margin: 26px 0 2px; letter-spacing: -0.01em; }
.sub { color: #64748B; margin: 0 0 10px; font-size: .95rem; }
.foot { color: #64748B; font-size: .82rem; margin-top: 30px; border-top: 1px solid #E5E7EB; padding-top: 14px; }
</style>
"""


def kpi(col, label: str, value: str, note: str, color: str, delay: float, icon_name: str) -> None:
    col.markdown(
        f'<div class="kpi" style="animation-delay:{delay}s"><div class="kpi-top">'
        f'<span class="label">{escape(label)}</span>'
        f'<span class="kpi-icon" style="background:{color}14">{icon(icon_name, color)}</span></div>'
        f'<div class="value" style="color:{color}">{escape(value)}</div>'
        f'<div class="note">{escape(note)}</div></div>',
        unsafe_allow_html=True,
    )


def finding(col, color: str, tag: str, big: str, title: str, text: str, delay: float) -> None:
    col.markdown(
        f'<div class="finding" style="--c:{color};animation-delay:{delay}s">'
        f'<div class="eyebrow">{escape(tag)}</div><div class="big">{escape(big)}</div>'
        f"<h4>{escape(title)}</h4><p>{escape(text)}</p></div>",
        unsafe_allow_html=True,
    )


def section(title: str, sub: str) -> None:
    st.markdown(
        f'<div class="section">{title}</div><p class="sub">{sub}</p>', unsafe_allow_html=True
    )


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


def main() -> None:
    st.markdown(CSS, unsafe_allow_html=True)
    m = metrics()
    o, d, v = m["overview"], m["derived"], m["variants"]

    st.markdown(
        f"""<div class="hero"><h1>P2P Process Intelligence</h1>
        <p>Where does a purchase-to-pay process lose time and break its own controls? Process mining on
        {num(o["n_events"])} real ERP events from {num(o["n_items"])} purchase order items of a
        multinational coatings company.</p>
        <span class="badge">BPI Challenge 2019 · 4TU.ResearchData · CC BY 4.0</span>
        <span class="badge">Python · DuckDB · dbt · process mining</span></div>""",
        unsafe_allow_html=True,
    )

    c = st.columns(6)
    kpi(
        c[0],
        "Items analysed",
        num(o["n_items"]),
        f"{num(o['n_purchase_orders'])} purchase orders",
        INDIGO,
        0.0,
        "layers",
    )
    kpi(
        c[1],
        "Straight through",
        pct(o["clean_rate"]),
        "of paid items had no rework or issue",
        TEAL,
        0.05,
        "check",
    )
    kpi(
        c[2],
        "Invoice before order",
        num(o["n_invoice_before_po"]),
        f"items, {pct(d['invoice_before_po_value_share'])} of order value",
        AMBER,
        0.1,
        "file",
    )
    kpi(
        c[3],
        "Paid before receipt",
        num(o["n_paid_before_goods_receipt"]),
        "3-way items cleared before any goods receipt",
        ROSE,
        0.15,
        "truck",
    )
    kpi(
        c[4],
        "SoD conflicts",
        num(o["n_sod_conflict_items"]),
        f"items ({pct(d['sod_item_share'])}) where one person did two controlled steps",
        ROSE,
        0.2,
        "flag",
    )
    kpi(
        c[5],
        "Order to payment",
        f"{o['median_days_po_to_payment']:.0f} d",
        f"median; 90% within {o['p90_days_po_to_payment']:.0f} days",
        INDIGO,
        0.25,
        "clock",
    )

    section(
        "Three findings",
        "Each number is computed by the dbt models and tested; see the repository.",
    )
    f = st.columns(3)
    vend = m["invoice_before_po_vendors"]
    finding(
        f[0],
        AMBER,
        "Compliance · after-the-fact buying",
        pct(d["invoice_before_po_value_share"]),
        "of order value was invoiced before the order existed",
        f"{num(o['n_invoice_before_po'])} items carry a vendor invoice dated before the purchase "
        "order item: the order is raised only to pay a bill. It is concentrated: one vendor "
        f"accounts for {pct(vend['top_vendor_share'], 0)} of these items, ten vendors for "
        f"{pct(vend['top10_vendor_share'], 0)}.",
        0.0,
    )
    finding(
        f[1],
        ROSE,
        "Controls · segregation of duties",
        num(o["n_sod_conflict_items"]),
        "items where one person held two controlled roles",
        f"The busiest single case: {m['top_sod_person']['person']} triggered rule "
        f"{m['top_sod_person']['rule_id']} on {num(m['top_sod_person']['n_items'])} items. "
        "Batch jobs are excluded, so these are named users.",
        0.08,
    )
    finding(
        f[2],
        INDIGO,
        "Efficiency · rework",
        f"+{d['rework_extra_median_days']:.0f} days",
        "median delay for items with rework",
        f"{pct(o['rework_rate'])} of items were changed, cancelled or reversed after creation. "
        f"Their median order-to-payment time is {o['median_days_po_to_payment_rework']:.0f} days "
        f"against {o['median_days_po_to_payment_no_rework']:.0f} days for the rest.",
        0.16,
    )

    section(
        "Process map",
        "The most frequent hand-overs between steps. Line width = number of items; "
        "label = count and median waiting time.",
    )
    st.graphviz_chart(process_map(load("kpi_dfg")), width="stretch")

    left, right = st.columns([1.1, 1])
    with left:
        section(
            "How many paths?",
            f"{num(v['n_variants'])} different paths; the top "
            f"{v['variants_for_80pct']} cover 80% of items.",
        )
        var = load("kpi_variants").head(12).copy()
        var["label"] = (
            "#" + var["variant_rank"].astype(str) + "  " + var["n_steps"].astype(str) + " steps"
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
            labels={
                "share_of_items": "share of items",
                "label": "",
                "clean_rate": "straight through",
            },
        )
        fig.update_xaxes(tickformat=".0%")
        st.plotly_chart(style_fig(fig, 400), width="stretch", config=PLOT_CONFIG)
    with right:
        section(
            "What gets reworked",
            "Items with each kind of change, and their median days to payment.",
        )
        rw = load("kpi_rework").head(8)
        fig = px.bar(
            rw.iloc[::-1],
            x="n_items",
            y="activity",
            orientation="h",
            color="median_days_po_to_payment",
            color_continuous_scale=[TEAL, AMBER, ROSE],
            labels={"n_items": "items", "activity": "", "median_days_po_to_payment": "median days"},
        )
        st.plotly_chart(style_fig(fig, 400), width="stretch", config=PLOT_CONFIG)

    left, right = st.columns([1, 1])
    with left:
        section(
            "Segregation of duties",
            "A conflict is one named person doing both steps on the same item.",
        )
        sod = load("kpi_sod")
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
        st.plotly_chart(style_fig(fig, 360), width="stretch", config=PLOT_CONFIG)
    with right:
        section(
            "Order to payment by flow", "Days from creating the order item to the first payment."
        )
        h = load("kpi_cycle_time_hist")
        fig = px.bar(
            h,
            x="days_bin",
            y="n_items",
            color="flow",
            color_discrete_map=FLOW_COLORS,
            labels={
                "days_bin": "days (7-day bins, last bin = 364+)",
                "n_items": "items",
                "flow": "",
            },
        )
        fig.update_layout(bargap=0.05)
        st.plotly_chart(style_fig(fig, 360), width="stretch", config=PLOT_CONFIG)

    section(
        "Where the issues sit",
        "Spend areas with at least 500 items, sorted by straight-through rate.",
    )
    sa = load("kpi_by_spend_area")
    sa = sa[(sa["n_items"] >= 500) & sa["spend_area"].fillna("").str.len().gt(0)]
    sa = sa.sort_values("clean_rate")
    table = pd.DataFrame(
        {
            "Spend area": sa["spend_area"],
            "Items": sa["n_items"],
            "Straight through": sa["clean_rate"],
            "Invoice before order": sa["invoice_before_po_rate"],
            "Rework": sa["rework_rate"],
            "SoD conflict items": sa["n_sod_conflict_items"],
            "Median days to pay": sa["median_days_po_to_payment"],
        }
    )
    st.dataframe(
        table,
        hide_index=True,
        width="stretch",
        column_config={
            "Items": st.column_config.NumberColumn(format="%d"),
            "Straight through": st.column_config.ProgressColumn(
                format="percent", min_value=0, max_value=1
            ),
            "Invoice before order": st.column_config.NumberColumn(format="percent"),
            "Rework": st.column_config.NumberColumn(format="percent"),
            "Median days to pay": st.column_config.NumberColumn(format="%.0f"),
        },
    )

    pareto_m = m["vendor_pareto"]
    section(
        "Spend and vendors",
        f"{pareto_m['n_class_a']} of {num(pareto_m['n_vendors'])} vendors (class A) hold "
        f"{pct(pareto_m['class_a_value_share'], 0)} of order value; the top ten hold "
        f"{pct(pareto_m['top10_value_share'], 0)}.",
    )
    left, right = st.columns([1, 1.25])
    with left:
        par = load("kpi_vendor_pareto")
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
        st.plotly_chart(style_fig(fig, 380), width="stretch", config=PLOT_CONFIG)
    with right:
        risk = load("vendor_risk")
        st.markdown(
            '<p class="sub"><b>Vendor watchlist.</b> Score 0 to 100 from after-the-fact invoices '
            "(50%), rework (30%) and lifted payment blocks (20%), each scaled between the lowest and "
            f"highest of the {num(len(risk))} vendors with at least 30 invoiced items. A starting "
            "point for a conversation, not a verdict.</p>",
            unsafe_allow_html=True,
        )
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
            height=330,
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

    ds = m["dataset"]
    st.markdown(
        f"""<div class="foot">Data: {ds["author"]} ({ds["year"]}), <i>{ds["name"]}</i>, {ds["publisher"]},
        doi:{ds["doi"]}, licensed {ds["licence"]}. Company, vendor and user names are anonymised by the
        data owner, and money values are scaled by a fixed factor, so shares are real but amounts are not
        euros. {num(o["n_items_excluded_bad_dates"])} items with impossible dates (for example 1948) are
        left out. Built by Pho Duc Gia Bao with Claude Code as coding assistant.</div>""",
        unsafe_allow_html=True,
    )


main()
