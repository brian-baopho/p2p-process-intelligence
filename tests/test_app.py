"""Smoke tests for the five-page dashboard, run against the fixture pipeline's outputs."""

from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

APP_DIR = Path(__file__).resolve().parents[1] / "app"
PAGES = ["overview", "process", "compliance", "vendors", "efficiency"]
FILTERS = [
    ((), ()),
    (("3-way, invoice after GR",), ()),
    ((), ("Packaging",)),
    (("Consignment",), ("no such area",)),  # matches nothing: pages must not crash
]


def test_entry_point_renders(pipeline, monkeypatch):
    monkeypatch.setenv("P2P_REPORTS_DIR", str(pipeline["reports"]))
    at = AppTest.from_file(str(APP_DIR / "streamlit_app.py"), default_timeout=120).run()
    assert not at.exception
    text = " ".join(m.value for m in at.markdown)
    assert "Three findings" in text
    assert len(at.sidebar.multiselect) == 2


def page_script(app_dir, page, flows, areas):
    import sys

    sys.path.insert(0, app_dir)
    import dashboard_data as dd
    import dashboard_views as views

    getattr(views, page)(dd.Filters(flows=tuple(flows), spend_areas=tuple(areas)))


@pytest.mark.parametrize("page", PAGES)
@pytest.mark.parametrize(("flows", "areas"), FILTERS)
def test_every_page_with_filters(pipeline, monkeypatch, page, flows, areas):
    monkeypatch.setenv("P2P_REPORTS_DIR", str(pipeline["reports"]))
    at = AppTest.from_function(
        page_script, args=(str(APP_DIR), page, flows, areas), default_timeout=120
    ).run()
    assert not at.exception, at.exception
