import shutil

from p2p import itempack
from p2p.compare import diff, diff_packs


def test_identical_except_timestamp():
    a = {"generated_at": "x", "overview": {"n": 1, "rate": 0.5}, "rows": [{"k": "a"}]}
    b = {"generated_at": "y", "overview": {"n": 1, "rate": 0.5}, "rows": [{"k": "a"}]}
    assert diff(a, b) == []


def test_reports_changed_number():
    a = {"overview": {"n": 1}}
    b = {"overview": {"n": 2}}
    assert diff(a, b) == ["overview.n: 1 != 2"]


def test_packs_differ_when_one_item_does(tmp_path):
    shutil.copytree(itempack.WEB_PACK, tmp_path / "same")
    assert diff_packs(itempack.WEB_PACK, tmp_path / "same") == []
    path = tmp_path / "same" / "values.bin"
    head, columns = itempack.loads(path.read_bytes())
    value = columns["value"].copy()
    value[17] += 1
    path.write_bytes(itempack.dumps(head, [itempack.column("value", value)]))
    assert diff_packs(itempack.WEB_PACK, tmp_path / "same") == ["values: column value differs"]
