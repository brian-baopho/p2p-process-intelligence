from p2p.report import build


def test_report_builds_from_fixture_outputs(pipeline, tmp_path):
    text = build(pipeline["reports"], tmp_path)
    assert text.startswith("# Findings")
    assert len(list((tmp_path / "charts").glob("*.svg"))) == 6
    o = pipeline["metrics"]["overview"]
    assert f"{o['n_sod_conflict_items']:,} items break segregation of duties" in text
