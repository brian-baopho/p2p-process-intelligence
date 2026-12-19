"""Download the BPI Challenge 2019 event log from its official home, 4TU.ResearchData.

The file (~695 MB, IEEE XES) is not committed to git. We resolve the download link
through the 4TU API instead of hard-coding it, verify the MD5 checksum 4TU publishes,
and record the dataset's licence and DOI next to the file in ``source.json``.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
from pathlib import Path

import requests

from p2p.paths import raw_dir

# 4TU.ResearchData record of "BPI Challenge 2019" (B.F. van Dongen, 2019).
FOURTU_ARTICLE_ID = "12715853"
FOURTU_API = "https://data.4tu.nl/v2/articles"
DOI = "10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1"
TARGET_NAME = "BPI_Challenge_2019.xes"
CHUNK = 1 << 20


def _get_json(url: str) -> dict | list:
    resp = requests.get(url, timeout=60)
    resp.raise_for_status()
    return resp.json()


def resolve() -> dict:
    """Return metadata and the XES file entry for the dataset from the 4TU API."""
    article = _get_json(f"{FOURTU_API}/{FOURTU_ARTICLE_ID}")
    files = _get_json(f"{FOURTU_API}/{FOURTU_ARTICLE_ID}/files")
    xes = [f for f in files if str(f.get("name", "")).lower().endswith(".xes")]
    if not xes:
        names = [f.get("name") for f in files]
        raise RuntimeError(f"No .xes file in 4TU record {FOURTU_ARTICLE_ID}: {names}")
    licence = article.get("license") or {}
    return {
        "title": article.get("title"),
        "doi": article.get("doi") or DOI,
        "licence": licence.get("name") if isinstance(licence, dict) else licence,
        "licence_url": licence.get("url") if isinstance(licence, dict) else None,
        "file": xes[0],
    }


def md5sum(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(CHUNK), b""):
            h.update(block)
    return h.hexdigest()


def download(dest_dir: Path | None = None, force: bool = False) -> Path:
    dest_dir = dest_dir or raw_dir()
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / TARGET_NAME

    override = os.environ.get("P2P_XES_URL")
    meta = {"file": {"download_url": override}} if override else resolve()
    entry = meta["file"]
    expected_md5 = entry.get("computed_md5") or entry.get("supplied_md5")

    if dest.exists() and not force:
        if not expected_md5 or md5sum(dest) == expected_md5:
            print(f"Already downloaded: {dest}")
            _write_source(dest_dir, meta)
            return dest
        print("Checksum mismatch on existing file, downloading again.")

    url = entry["download_url"]
    print(f"Downloading {url} -> {dest}")
    tmp = dest.with_suffix(".part")
    with requests.get(url, stream=True, timeout=120) as resp:
        resp.raise_for_status()
        total = int(resp.headers.get("content-length", 0))
        done = 0
        with tmp.open("wb") as fh:
            for block in resp.iter_content(CHUNK):
                fh.write(block)
                done += len(block)
                if total:
                    print(f"\r  {done / total:6.1%}", end="", file=sys.stderr)
    print(file=sys.stderr)

    if expected_md5:
        got = md5sum(tmp)
        if got != expected_md5:
            tmp.unlink()
            raise RuntimeError(f"MD5 mismatch: expected {expected_md5}, got {got}")
    tmp.replace(dest)
    _write_source(dest_dir, meta)
    return dest


def _write_source(dest_dir: Path, meta: dict) -> None:
    info = {k: v for k, v in meta.items() if k != "file"}
    info["file_name"] = meta["file"].get("name", TARGET_NAME)
    info["file_size"] = meta["file"].get("size")
    info["md5"] = meta["file"].get("computed_md5")
    (dest_dir / "source.json").write_text(json.dumps(info, indent=2))


if __name__ == "__main__":
    download(force="--force" in sys.argv)
