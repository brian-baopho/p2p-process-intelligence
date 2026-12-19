from pathlib import Path

from streamlit.testing.v1 import AppTest

APP = Path(__file__).resolve().parents[1] / "app" / "streamlit_app.py"


def test_app_renders_without_errors(pipeline, monkeypatch):
    monkeypatch.setenv("P2P_REPORTS_DIR", str(pipeline["reports"]))
    at = AppTest.from_file(str(APP), default_timeout=120).run()
    assert not at.exception
    text = " ".join(m.value for m in at.markdown)
    assert "P2P Process Intelligence" in text
    assert "Three findings" in text
