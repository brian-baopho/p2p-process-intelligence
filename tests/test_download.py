import hashlib

import pytest

from p2p import download


class FakeResponse:
    def __init__(self, payload=None, body=b""):
        self.payload, self.body = payload, body
        self.headers = {"content-length": str(len(body))}

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload

    def iter_content(self, _size):
        yield self.body

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def fake_get(body: bytes, md5: str):
    def get(url, **_kwargs):
        if url.endswith("/files"):
            return FakeResponse(
                [
                    {
                        "name": "BPI_Challenge_2019.xes",
                        "download_url": "https://x/f",
                        "computed_md5": md5,
                        "size": len(body),
                    }
                ]
            )
        if url.endswith(download.FOURTU_ARTICLE_ID):
            return FakeResponse(
                {
                    "title": "BPI Challenge 2019",
                    "doi": download.DOI,
                    "license": {"name": "CC BY 4.0", "url": "https://cc"},
                }
            )
        return FakeResponse(body=body)

    return get


def test_download_verifies_checksum_and_records_licence(tmp_path, monkeypatch):
    body = b"<log/>"
    monkeypatch.setattr(download.requests, "get", fake_get(body, hashlib.md5(body).hexdigest()))
    path = download.download(tmp_path)
    assert path.read_bytes() == body
    assert '"licence": "CC BY 4.0"' in (tmp_path / "source.json").read_text()


def test_download_rejects_bad_checksum(tmp_path, monkeypatch):
    monkeypatch.setattr(download.requests, "get", fake_get(b"<log/>", "0" * 32))
    with pytest.raises(RuntimeError, match="MD5 mismatch"):
        download.download(tmp_path)
    assert not (tmp_path / download.TARGET_NAME).exists()
