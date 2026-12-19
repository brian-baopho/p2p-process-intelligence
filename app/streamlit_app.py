"""P2P Process Intelligence dashboard: five pages, shareable filters, no item-level data.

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

KEYS = ("flows", "areas", "months", "settled")


def _from_url(flows: list[str], areas: list[str], months: list[str]) -> None:
    """On a fresh session, take the filters from the link (?flow=...&area=...&from=...)."""
    if "flows" in st.session_state:
        return
    q = st.query_params
    st.session_state["flows"] = [x for x in q.get_all("flow") if x in flows]
    st.session_state["areas"] = [x for x in q.get_all("area") if x in areas]
    if months:
        start = q.get("from") if q.get("from") in months else months[0]
        end = q.get("to") if q.get("to") in months else months[-1]
        st.session_state["months"] = (start, end) if start <= end else (months[0], months[-1])
    st.session_state["settled"] = q.get("settled") == "1"


def _valid_range(value: object, months: list[str]) -> bool:
    """A month range is two known months; anything else is a state Streamlit left behind."""
    return isinstance(value, tuple | list) and len(value) == 2 and all(x in months for x in value)


def _to_url(f_flows, f_areas, rng, months, settled) -> None:
    """Write the filters into the address bar, so the exact view can be shared as a link."""
    params: dict[str, str | list[str]] = {}
    if f_flows:
        params["flow"] = list(f_flows)
    if f_areas:
        params["area"] = list(f_areas)
    if months and rng and (rng[0] != months[0] or rng[1] != months[-1]):
        params["from"], params["to"] = rng[0], rng[1]
    if settled:
        params["settled"] = "1"
    wanted = {k: v if isinstance(v, list) else [v] for k, v in params.items()}
    current = {k: st.query_params.get_all(k) for k in st.query_params}
    if wanted != current:  # only touch the address bar when something changed
        st.query_params.from_dict(params)


def sidebar_filters() -> dd.Filters:
    cube = dd.load("kpi_cube")
    flows = sorted(cube["flow"].unique())
    areas = sorted(cube["spend_area"].unique())
    # Months as "YYYY-MM" text: plain strings survive page switches in widget state and in
    # the address bar; they turn back into dates only for filtering.
    months = sorted({pd.Timestamp(m).strftime("%Y-%m") for m in cube["po_month"]})
    _from_url(flows, areas, months)
    # Streamlit can drop a range slider's state on a page switch, so a plain copy ("_months")
    # keeps the last chosen range and puts it back.
    if months and not _valid_range(st.session_state.get("months"), months):
        saved = st.session_state.get("_months")
        ok = _valid_range(saved, months)
        st.session_state["months"] = tuple(saved) if ok else (months[0], months[-1])
    with st.sidebar:
        html('<div class="side-label">Filters</div>')
        sel_flows = st.multiselect("Flow", flows, key="flows", placeholder="All flows")
        sel_areas = st.multiselect("Spend area", areas, key="areas", placeholder="All spend areas")
        rng = None
        if len(months) > 1:
            rng = st.select_slider(
                "Order month",
                options=months,
                format_func=lambda x: pd.Timestamp(x + "-01").strftime("%b %Y"),
                key="months",
            )
        elif months:
            rng = (months[0], months[0])
        st.session_state["_months"] = rng
        settled = st.toggle(
            "Settled months only",
            key="settled",
            help="Leave out order months that were still open when the log ended: many of their "
            "items were not yet paid, so their times and rates look too good (ADR 0007).",
        )
        if st.button("Reset filters", width="stretch", icon=":material/restart_alt:"):
            for key in (*KEYS, "_months"):
                st.session_state.pop(key, None)
            st.query_params.clear()
            st.rerun()
        html(
            '<p style="color:#64748B;font-size:.78rem;margin-top:6px">Sections marked '
            "<b>follows filters</b> change; sections marked <b>all items</b> do not. "
            "The address bar keeps your filters: copy it to share this exact view.</p>"
        )
    _to_url(sel_flows, sel_areas, rng, months, settled)
    window = (pd.Timestamp(rng[0] + "-01"), pd.Timestamp(rng[1] + "-01")) if rng else None
    if settled and window:
        sel = dd.Filters(flows=tuple(sel_flows), spend_areas=tuple(sel_areas))
        span = dd.settled_range(dd.month_maturity(dd.apply(cube, sel)))
        if span:
            window = (max(window[0], span[0]), min(window[1], span[1]))
    full = bool(months) and window == (
        pd.Timestamp(months[0] + "-01"),
        pd.Timestamp(months[-1] + "-01"),
    )
    return dd.Filters(
        flows=tuple(sel_flows),
        spend_areas=tuple(sel_areas),
        months=None if full or window is None else window,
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


pages = [
    st.Page(_page(fn), title=title, icon=icon, url_path=fn.__name__, default=i == 0)
    for i, (title, fn, icon) in enumerate(PAGES)
]
views.PAGE_LINKS.update({fn.__name__: page for (_, fn, _), page in zip(PAGES, pages, strict=True)})
nav = st.navigation(pages, position="sidebar")
nav.run()
