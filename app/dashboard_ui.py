"""Display primitives. Every value that enters HTML is escaped; colours and icons are fixed.

Card, callout and icon ideas come from the earlier p2p-spend-analytics dashboard; the
gradient hero and motion are this project's own.
"""

from __future__ import annotations

from base64 import b64encode
from html import escape

import pandas as pd
import plotly.graph_objects as go
import streamlit as st

INDIGO, TEAL, AMBER, ROSE, SLATE, VIOLET = (
    "#4F46E5",
    "#0D9488",
    "#D97706",
    "#E11D48",
    "#64748B",
    "#7C3AED",
)
INK = "#1E1B4B"
FLOW_COLORS = {
    "3-way, invoice before GR": INDIGO,
    "3-way, invoice after GR": TEAL,
    "2-way": AMBER,
    "Consignment": SLATE,
}
PLOT_CONFIG = {"displayModeBar": False, "scrollZoom": False}

ICONS = {
    "layers": "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
    "check": "M20 6L9 17l-5-5",
    "file": "M5 3h10l4 4v14H5zM9 10h6M9 14h6m-6 4h3",
    "truck": "M2 5h12v12H7M3 17H2v-5m12-4h4l4 5v4h-1m-4 0h-3M1 9h6m-2 8a2 2 0 1 0 4 0a2 2 0 1 0-4 0m12 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
    "flag": "M5 21V4q4-3 8 0t7 0v10q-3 3-7 0t-8 0",
    "clock": "M12 6v6l4 2m-13-2a9 9 0 1 0 18 0a9 9 0 1 0-18 0",
    "users": "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8m13 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
    "route": "M6 19a2 2 0 1 0 0-4a2 2 0 0 0 0 4M18 9a2 2 0 1 0 0-4a2 2 0 0 0 0 4M6 15V9a4 4 0 0 1 4-4h6M18 9v6a4 4 0 0 1-4 4H8",
    "repeat": "M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4m18 -1v2a4 4 0 0 1-4 4H3",
    "pie": "M21 15.9A10 10 0 1 1 8 2.8M22 12A10 10 0 0 0 12 2v10z",
}

CSS = """
<style>
@keyframes rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@keyframes shimmer { 0% { background-position: 0% 50%; } 100% { background-position: 100% 50%; } }
@keyframes grow { from { width: 0; } }
[data-testid="stMainBlockContainer"] { max-width: 1320px; padding-top: 1.6rem; }
[data-testid="stSidebar"] { border-right: 1px solid #E5E7F0; }
.brand { display: flex; align-items: center; gap: 11px; margin: 0 0 14px 2px; color: #1E1B4B; }
.brand .logo { width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #4F46E5, #0D9488); color: white; font-weight: 800; font-size: 1.05rem; }
.brand b { display: block; font-size: 1.08rem; line-height: 1.15; letter-spacing: -0.02em; }
.brand small { color: #64748B; font-size: .76rem; }
.side-label { font-size: .68rem; letter-spacing: .14em; font-weight: 750; text-transform: uppercase; color: #94A3B8; margin: 10px 0 2px; }
.hero { background: linear-gradient(120deg, #4F46E5, #7C3AED, #0D9488, #4F46E5); background-size: 300% 300%;
  animation: shimmer 18s ease-in-out infinite alternate; color: white; border-radius: 22px; padding: 24px 30px; margin-bottom: 16px;
  box-shadow: 0 18px 40px -18px rgba(79,70,229,.55); }
.hero .eyebrow { color: rgba(255,255,255,.85); }
.hero h1 { color: white; font-size: 1.95rem; margin: 2px 0 6px 0; letter-spacing: -0.02em; padding: 0; }
.hero p { margin: 0; font-size: 1.0rem; opacity: .93; max-width: 900px; }
.pill { display: inline-block; background: rgba(255,255,255,.18); border: 1px solid rgba(255,255,255,.35); padding: 3px 11px;
  border-radius: 999px; font-size: .76rem; margin: 12px 6px 0 0; }
.kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin: 2px 0 6px; }
@media (max-width: 900px) { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.kpi { background: white; border-radius: 18px; padding: 16px 18px 13px; border: 1px solid #EEF0F6;
  box-shadow: 0 6px 20px -12px rgba(30,27,75,.25); animation: rise .6s ease both; transition: transform .2s ease, box-shadow .2s ease; }
.kpi:hover { transform: translateY(-3px); box-shadow: 0 14px 28px -14px rgba(30,27,75,.35); }
.kpi-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.kpi-icon { display: flex; padding: 7px; border-radius: 10px; }
.kpi .label { color: #64748B; font-size: .8rem; font-weight: 650; text-transform: uppercase; letter-spacing: .04em; }
.kpi .value { font-size: 1.85rem; font-weight: 780; margin: 4px 0 2px; letter-spacing: -0.02em; }
.kpi .note { color: #64748B; font-size: .83rem; line-height: 1.35; }
.eyebrow { font-size: .68rem; letter-spacing: .13em; font-weight: 750; text-transform: uppercase; color: var(--c, #4F46E5); }
.callouts { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; margin: 6px 0; }
.callout { background: white; border-radius: 18px; padding: 18px 20px; border-left: 6px solid var(--c);
  box-shadow: 0 6px 20px -12px rgba(30,27,75,.25); animation: rise .7s ease both; }
.callout .big { font-size: 2.0rem; font-weight: 800; color: var(--c); letter-spacing: -0.02em; }
.callout h4 { margin: 2px 0 6px; font-size: 1.02rem; padding: 0; }
.callout p { margin: 0; color: #475569; font-size: .9rem; line-height: 1.45; }
.callout.act { min-height: 318px; margin-bottom: 6px; }
@media (max-width: 640px) { .callout.act { min-height: 0; } }
.section { display: flex; align-items: center; gap: 10px; font-size: 1.25rem; font-weight: 750; margin: 22px 0 0; letter-spacing: -0.01em; }
.scope { font-size: .68rem; font-weight: 700; padding: 2px 9px; border-radius: 999px; letter-spacing: .03em; }
.scope.f { background: #EEF2FF; color: #4338CA; } .scope.a { background: #F1F5F9; color: #475569; }
.sub { color: #64748B; margin: 2px 0 8px; font-size: .93rem; }
.bars { display: grid; gap: 11px; margin-top: 6px; }
.bar-label { display: flex; justify-content: space-between; font-size: .88rem; color: #1E1B4B; margin-bottom: 4px; }
.bar-label small { color: #64748B; margin-left: 6px; }
.rail { background: #EEF0F6; height: 9px; border-radius: 6px; overflow: hidden; }
.rail div { height: 100%; border-radius: 6px; animation: grow 1s ease both; }
.foot { color: #64748B; font-size: .8rem; margin-top: 28px; border-top: 1px solid #E5E7EB; padding-top: 12px; }
.notice { display: flex; gap: 10px; align-items: flex-start; background: #FFFBEB; border: 1px solid #FDE68A; color: #78350F;
  border-radius: 14px; padding: 10px 14px; font-size: .86rem; line-height: 1.45; margin: 10px 0 2px; animation: rise .5s ease both; }
.notice.info { background: #EEF2FF; border-color: #C7D2FE; color: #312E81; }
.notice b { font-weight: 700; }
.action { margin-top: 12px; padding-top: 10px; border-top: 1px dashed #E2E8F0; display: grid; gap: 5px; }
.action div { font-size: .84rem; color: #334155; line-height: 1.4; }
.action span { display: inline-block; min-width: 74px; font-size: .66rem; font-weight: 750; letter-spacing: .08em;
  text-transform: uppercase; color: #94A3B8; }
.variants { display: grid; gap: 10px; margin-top: 4px; }
.variant { background: white; border: 1px solid #EEF0F6; border-radius: 16px; padding: 12px 16px; animation: rise .5s ease both;
  box-shadow: 0 6px 18px -14px rgba(30,27,75,.3); }
.variant-top { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; flex-wrap: wrap; }
.variant-top b { font-size: 1.02rem; color: #1E1B4B; }
.variant-top small { color: #64748B; font-size: .82rem; }
.share { height: 6px; background: #EEF0F6; border-radius: 6px; margin: 8px 0 9px; overflow: hidden; }
.share div { height: 100%; background: linear-gradient(90deg, #4F46E5, #0D9488); border-radius: 6px; animation: grow 1s ease both; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.chip { font-size: .76rem; padding: 3px 9px; border-radius: 999px; border: 1px solid var(--line); background: var(--fill); color: #1E1B4B; white-space: nowrap; }
.arrow { color: #94A3B8; font-size: .8rem; }
.legend { display: flex; flex-wrap: wrap; gap: 8px; margin: 2px 0 8px; }
.stat-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 8px 0; }
.stat { background: white; border: 1px solid #EEF0F6; border-radius: 14px; padding: 10px 14px; }
.stat .k { color: #64748B; font-size: .74rem; font-weight: 650; text-transform: uppercase; letter-spacing: .05em; }
.stat .v { font-size: 1.45rem; font-weight: 780; letter-spacing: -0.02em; color: var(--c, #1E1B4B); }
.stat .n { color: #64748B; font-size: .8rem; }
</style>
"""


def icon(name: str, color: str) -> str:
    """Streamlit strips inline SVG from HTML, so the icon is embedded as a data-URI image."""
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" '
        f'fill="none" stroke="{color}" stroke-width="1.9" stroke-linecap="round" '
        f'stroke-linejoin="round"><path d="{ICONS[name]}"/></svg>'
    )
    return f'<img alt="" src="data:image/svg+xml;base64,{b64encode(svg.encode()).decode()}">'


def html(markup: str) -> None:
    st.markdown(markup, unsafe_allow_html=True)


def pct(x, digits: int = 1) -> str:
    return "n/a" if x is None or pd.isna(x) else f"{x * 100:.{digits}f}%"


def num(x) -> str:
    return "n/a" if x is None or pd.isna(x) else f"{x:,.0f}"


def days(x) -> str:
    return "n/a" if x is None or pd.isna(x) else f"{x:.0f} d"


def brand() -> None:
    html(
        '<div class="brand"><div class="logo">P2P</div><div><b>Process Intelligence</b>'
        "<small>BPI Challenge 2019 · real ERP data</small></div></div>"
    )


def hero(eyebrow: str, title: str, text: str, pills: list[str]) -> None:
    pill_html = "".join(f'<span class="pill">{escape(p)}</span>' for p in pills)
    html(
        f'<div class="hero"><div class="eyebrow">{escape(eyebrow)}</div><h1>{escape(title)}</h1>'
        f"<p>{escape(text)}</p>{pill_html}</div>"
    )


def cards(items: list[tuple[str, str, str, str, str]]) -> None:
    """items: (label, value, note, colour, icon name)."""
    body = ""
    for i, (label, value, note, color, icon_name) in enumerate(items):
        body += (
            f'<div class="kpi" style="animation-delay:{i * 0.06:.2f}s"><div class="kpi-top">'
            f'<span class="label">{escape(label)}</span>'
            f'<span class="kpi-icon" style="background:{color}14">{icon(icon_name, color)}</span>'
            f'</div><div class="value" style="color:{color}">{escape(value)}</div>'
            f'<div class="note">{escape(note)}</div></div>'
        )
    html(f'<div class="kpis">{body}</div>')


def callout_html(c: str, tag: str, big: str, head: str, text: str, action=None, i=0) -> str:
    """One finding card; ``action`` = (owner, first step) turns it into an action card."""
    extra = ""
    if action:
        owner, step = action
        extra = (
            f'<div class="action"><div><span>Owner</span>{escape(owner)}</div>'
            f"<div><span>First step</span>{escape(step)}</div></div>"
        )
    kind = "callout act" if action else "callout"
    return (
        f'<div class="{kind}" style="--c:{c};animation-delay:{i * 0.08:.2f}s">'
        f'<div class="eyebrow">{escape(tag)}</div><div class="big">{escape(big)}</div>'
        f"<h4>{escape(head)}</h4><p>{escape(text)}</p>{extra}</div>"
    )


def callouts(items: list[tuple[str, str, str, str, str]]) -> None:
    """items: (colour, eyebrow, big number, headline, text)."""
    body = "".join(callout_html(*item, i=i) for i, item in enumerate(items))
    html(f'<div class="callouts">{body}</div>')


def notice(text: str, tone: str = "warn") -> None:
    """A one-line caveat. ``text`` may contain <b> only; everything else is escaped."""
    safe = escape(text).replace("&lt;b&gt;", "<b>").replace("&lt;/b&gt;", "</b>")
    symbol = "⚠" if tone == "warn" else "ℹ"
    html(
        f'<div class="notice {"info" if tone != "warn" else ""}"><div>{symbol}</div><div>{safe}</div></div>'
    )


def chip(text: str, fill: str, line: str) -> str:
    return f'<span class="chip" style="--fill:{fill};--line:{line}">{escape(text)}</span>'


def stats(items: list[tuple[str, str, str, str]]) -> None:
    """Small number tiles: (label, value, note, colour)."""
    body = "".join(
        f'<div class="stat" style="--c:{c}"><div class="k">{escape(k)}</div>'
        f'<div class="v">{escape(v)}</div><div class="n">{escape(n)}</div></div>'
        for k, v, n, c in items
    )
    html(f'<div class="stat-row">{body}</div>')


def section(title: str, sub: str, filtered: bool) -> None:
    scope = (
        '<span class="scope f">follows filters</span>'
        if filtered
        else '<span class="scope a">all items</span>'
    )
    html(f'<div class="section">{escape(title)} {scope}</div><p class="sub">{escape(sub)}</p>')


def bars(rows: list[tuple[str, float, str, str]]) -> None:
    """rows: (label, value 0-1 for the bar, value text, colour)."""
    top = max((v for _, v, _, _ in rows), default=0) or 1
    body = ""
    for i, (label, value, text, color) in enumerate(rows):
        body += (
            f'<div><div class="bar-label"><span>{escape(label)}</span><span><b>{escape(text)}</b>'
            f'</span></div><div class="rail"><div style="width:{100 * value / top:.2f}%;'
            f'background:{color};animation-delay:{i * 0.07:.2f}s"></div></div></div>'
        )
    html(f'<div class="bars">{body}</div>')


def plot(fig: go.Figure, height: int = 360, top: int = 8) -> None:
    fig.update_layout(
        height=height,
        margin=dict(l=8, r=12, t=top, b=8),
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        font=dict(family="Inter, system-ui, sans-serif", color=INK, size=13),
        legend=dict(orientation="h", yanchor="bottom", y=1.02, x=0, title_text=""),
        hoverlabel=dict(bgcolor=INK, font_color="white"),
        transition=dict(duration=500, easing="cubic-in-out"),
    )
    fig.update_xaxes(gridcolor="#E5E7EB", zeroline=False, automargin=True)
    fig.update_yaxes(gridcolor="#E5E7EB", zeroline=False, automargin=True)
    st.plotly_chart(fig, width="stretch", config=PLOT_CONFIG)


def footnote(m: dict) -> None:
    ds = m["dataset"]
    o = m["overview"]
    html(
        f'<div class="foot">Data: {escape(ds["author"])} ({ds["year"]}), <i>{escape(ds["name"])}</i>, '
        f"{escape(ds['publisher'])}, doi:{escape(ds['doi'])}, licensed {escape(ds['licence'])}. "
        "Names are anonymised by the data owner and money values are scaled by a fixed factor, "
        f"so shares are real but amounts are not euros. {num(o['n_items_excluded_bad_dates'])} "
        "items with impossible dates are left out. Built by Pho Duc Gia Bao.</div>"
    )
