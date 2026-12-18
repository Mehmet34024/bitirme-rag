"""Belge değişiklik tespiti (17.12.2026, Mehmet onayı): kayıtlı kaynakları yoklar, "aynı / değişti / erişilemedi" raporu yazar.

Çalıştır: npm run check:sources   (.venv\\Scripts\\python -I ingest/check_sources.py [belge-id ...])

- Veritabanına, data/raw'a ve data/parsed'a DOKUNMAZ; yeni sürümü yüklemek elle yapılır (tam otomatik hat: FIKIRLER.txt, Bitirme II).
- Karşılaştırma ayrıştırılmış METİN üzerinden yapılır (ingest/parse.py ile aynı ayrıştırıcı): HTML sayfalarında her açılışta değişen
  kısımlar (menü, sayaç, oturum belirteci) sahte "değişti" üretmesin. PDF'te ham dosya aynıysa ayrıştırmaya gerek kalmaz.
- Koşullu istek: önceki yoklamadan kalan ETag / Last-Modified (data/sources/kaynak-durumu.json) gönderilir; 304 gelirse indirilmez.
- Siteye yük bindirmemek için istekler arasında 2 sn beklenir; robots.txt (17.12.2026) üç alan adında da her şeye izin veriyor.
"""
from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I ile betik klasörü yola eklenmez; parse.py buradan alınır
import parse  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "data" / "sources" / "documents.json"
PARSED = ROOT / "data" / "parsed"
STATE = ROOT / "data" / "sources" / "kaynak-durumu.json"
REPORT = ROOT / "data" / "sources" / "degisiklik-raporu.json"

USER_AGENT = "bitirme-rag-kaynak-kontrol/1.0 (akademik proje; gunde birkac istek)"
TIMEOUT_S = 30
DELAY_S = 2.0

# fetch(url, headers) -> (http_status, body | None, response_headers); ağ hatasında OSError fırlatır.
Fetch = Callable[[str, dict], "tuple[int, bytes | None, dict]"]
# parse_bytes(doc, data) -> segment listesi
ParseBytes = Callable[[dict, bytes], "list[dict]"]


def http_fetch(url: str, headers: dict) -> tuple[int, bytes | None, dict]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, **headers})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:  # yönlendirmeler (302) izlenir
            return r.status, r.read(), {k.lower(): v for k, v in r.headers.items()}
    except urllib.error.HTTPError as e:
        if e.code == 304:
            return 304, None, {k.lower(): v for k, v in e.headers.items()}
        return e.code, None, {}


def parse_bytes(doc: dict, data: bytes) -> list[dict]:
    """Yeni indirilen içeriği ingest/parse.py ile aynı yoldan ayrıştırır (geçici dosya; data/raw'a yazılmaz)."""
    suffix = ".html" if doc["format"] == "html" else ".pdf"
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / f"yeni{suffix}"
        path.write_bytes(data)
        return parse.parse_document({**doc, "rawPath": str(path)})["segments"]  # ROOT / mutlak yol = mutlak yol


def text_hash(segments: list[dict]) -> str:
    return hashlib.sha256("\n".join(s["text"] for s in segments).encode("utf-8")).hexdigest()


def baseline_text_hash(doc_id: str) -> str | None:
    p = PARSED / f"{doc_id}.json"
    return text_hash(json.loads(p.read_text(encoding="utf-8"))["segments"]) if p.exists() else None


def check_document(doc: dict, state: dict, fetch: Fetch = http_fetch, parse_fn: ParseBytes = parse_bytes,
                   baseline: Callable[[str], "str | None"] = baseline_text_hash) -> tuple[dict, dict]:
    """Bir belgeyi yoklar. Döner: (rapor satırı, yeni durum kaydı)."""
    prev = state.get(doc["id"], {})
    headers = {}
    if prev.get("etag"):
        headers["If-None-Match"] = prev["etag"]
    if prev.get("lastModified"):
        headers["If-Modified-Since"] = prev["lastModified"]
    row = {"id": doc["id"], "url": doc["url"], "format": doc["format"]}
    try:
        status, body, resp = fetch(doc["url"], headers)
    except OSError as e:  # zaman aşımı, DNS, bağlantı reddi
        return {**row, "result": "erisilemedi", "detail": f"{type(e).__name__}: {e}"}, prev
    if status == 304:
        return {**row, "result": "ayni", "detail": "304 Not Modified (indirilmedi)"}, prev
    if status != 200 or body is None:
        return {**row, "result": "erisilemedi", "detail": f"HTTP {status}"}, prev

    new_state = {"etag": resp.get("etag"), "lastModified": resp.get("last-modified"),
                 "rawSha256": hashlib.sha256(body).hexdigest()}
    if doc["format"] == "pdf" and new_state["rawSha256"] == doc["contentSha256"]:
        return {**row, "result": "ayni", "detail": "ham dosya aynı (sha256)"}, new_state
    try:
        new_hash = text_hash(parse_fn(doc, body))
    except Exception as e:  # bozuk / beklenmeyen içerik: eski kayıt kalır, uyarı verilir
        return {**row, "result": "erisilemedi", "detail": f"ayrıştırılamadı: {type(e).__name__}: {e}"}, prev
    old_hash = baseline(doc["id"])
    if old_hash is None:
        return {**row, "result": "erisilemedi", "detail": "karşılaştırma tabanı yok (data/parsed)"}, new_state
    if new_hash == old_hash:
        detail = "metin aynı" + (" (ham dosya farklı: yalnız biçim/üstveri)" if doc["format"] == "pdf" else "")
        return {**row, "result": "ayni", "detail": detail}, new_state
    return {**row, "result": "degisti", "detail": "ayrıştırılmış metin farklı — yeni sürümü elle inceleyip yükleyin"}, new_state


def main(argv: list[str], fetch: Fetch = http_fetch, delay_s: float = DELAY_S) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    docs = json.loads(DOCS.read_text(encoding="utf-8"))
    wanted = set(argv)
    state = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    rows = []
    for i, doc in enumerate(d for d in docs if not wanted or d["id"] in wanted):
        if i:
            time.sleep(delay_s)
        row, state[doc["id"]] = check_document(doc, state, fetch)
        rows.append(row)
        mark = {"ayni": "aynı", "degisti": "!! DEĞİŞTİ", "erisilemedi": "? erişilemedi"}[row["result"]]
        print(f"{doc['id']:38} {mark:16} {row['detail']}")
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    counts = {k: sum(r["result"] == k for r in rows) for k in ("ayni", "degisti", "erisilemedi")}
    REPORT.write_text(json.dumps({"checkedAt": now, "counts": counts, "documents": rows}, ensure_ascii=False, indent=1),
                      encoding="utf-8")
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nÖzet: {counts['ayni']} aynı, {counts['degisti']} değişti, {counts['erisilemedi']} erişilemedi"
          f"  ->  {REPORT.relative_to(ROOT).as_posix()}")
    if counts["degisti"]:
        print("UYARI: değişen belge(ler) var. Eski kayıt sistemde kalmaya devam ediyor; yeni sürüm elle yüklenmeli "
              "(ingest:parse -> ingest:chunk -> ingest:load).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
