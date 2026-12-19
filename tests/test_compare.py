from p2p.compare import diff


def test_identical_except_timestamp():
    a = {"generated_at": "x", "overview": {"n": 1, "rate": 0.5}, "rows": [{"k": "a"}]}
    b = {"generated_at": "y", "overview": {"n": 1, "rate": 0.5}, "rows": [{"k": "a"}]}
    assert diff(a, b) == []


def test_reports_changed_number():
    a = {"overview": {"n": 1}}
    b = {"overview": {"n": 2}}
    assert diff(a, b) == ["overview.n: 1 != 2"]
