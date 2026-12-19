"""P2P Process Intelligence dashboard: five pages, three filters, no item-level data.

Run with ``make app`` (or ``streamlit run app/streamlit_app.py``). It reads only
``reports/metrics.json`` and ``reports/app_data/*.parquet`` written by ``p2p export``.
"""

from __future__ import annotations

import pandas as pd
import streamlit as st

import dashboard_data as dd
import dashboard_views as views
from dashboard_ui import CSS, brand, html

st.set_page_config(page_title="P2P Process Intelligence", page_icon="🔎", layout="wide")
html(CSS)


def sidebar_filters() -> dd.Filters:
    cube = dd.load("kpi_cube")
    flows = sorted(cube["flow"].unique())
    areas = sorted(cube["spend_area"].unique())
    months = sorted(pd.to_datetime(cube["po_month"]).unique())
    with st.sidebar:
        html('<div class="side-label">Filters</div>')
        sel_flows = st.multiselect("Flow", flows, key="flows", placeholder="All flows")
        sel_areas = st.multiselect("Spend area", areas, key="areas", placeholder="All spend areas")
        if len(months) > 1:
            rng = st.select_slider(
                "Order month",
                options=months,
                value=(months[0], months[-1]),
                format_func=lambda x: pd.Timestamp(x).strftime("%b %Y"),
                key="months",
            )
        else:
            rng = (months[0], months[0]) if months else None
        if st.button("Reset filters", width="stretch"):
            for key in ("flows", "areas", "months"):
                st.session_state.pop(key, None)
            st.rerun()
        html(
            '<p style="color:#64748B;font-size:.78rem;margin-top:6px">Sections marked '
            "<b>follows filters</b> change; sections marked <b>all items</b> do not.</p>"
        )
    full = (
        bool(months)
        and rng is not None
        and (
            pd.Timestamp(rng[0]) == pd.Timestamp(months[0])
            and pd.Timestamp(rng[1]) == pd.Timestamp(months[-1])
        )
    )
    return dd.Filters(
        flows=tuple(sel_flows),
        spend_areas=tuple(sel_areas),
        months=None if full or rng is None else (pd.Timestamp(rng[0]), pd.Timestamp(rng[1])),
    )


with st.sidebar:
    brand()

PAGES = [
    ("Overview", views.overview, ":material/dashboard:"),
    ("Process", views.process, ":material/route:"),
    ("Compliance", views.compliance, ":material/verified_user:"),
    ("Vendors", views.vendors, ":material/storefront:"),
    ("Efficiency", views.efficiency, ":material/speed:"),
]

filters = sidebar_filters()


def _page(fn):
    def run() -> None:
        fn(filters)

    run.__name__ = fn.__name__
    return run


nav = st.navigation(
    [
        st.Page(_page(fn), title=title, icon=icon, url_path=fn.__name__, default=i == 0)
        for i, (title, fn, icon) in enumerate(PAGES)
    ],
    position="sidebar",
)
nav.run()
