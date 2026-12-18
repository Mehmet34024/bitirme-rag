"""Parçalama: data/parsed/<id>.json segmentleri -> data/chunks/<id>.json parçaları.

Kurallar (Gün 3 planı, Mehmet onayı 15.12.2026):
1. Madde / tablo satırı = parça. MAX_CHARS'ı aşan metin önce fıkra "(1) (2)…", sonra paragraf,
   sonra cümle, en son boşluk sınırından bölünür. Parça metni kaynaktan kesilmiş dilimdir (yeniden yazılmaz):
   alıntı doğrulama bu metne karşı yapılır.
2. Sütun adı müfredat içeren tablo satırları (bitirme takvimleri) sütun sütun bölünür; her parça
   curricula / course_codes / audience alır. "-" hücreler parça üretmez.
3. Metin içinde büyük harfli "FIRAT ÜNİVERSİTESİ MÜHENDİSLİK FAKÜLTESİ" başlığıyla başlayan form ekleri
   ayrı "EK" bölümlü parçalara ayrılır.
4. Embedding girdisi (belge adı + bölüm + metin) burada üretilmez; yükleme adımında oluşturulur.

Çalıştır: .venv\\Scripts\\python -I ingest\\chunk.py [belge-id ...]
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "data" / "sources" / "documents.json"
PARSED = ROOT / "data" / "parsed"
OUT = ROOT / "data" / "chunks"

CHUNKER_VERSION = "1"
MAX_CHARS = 1500   # ~350-450 token (Türkçe); çok dilli embedding modellerinin 512 token sınırının altında
MIN_TAIL = 200     # bundan kısa son dilim bir öncekiyle birleştirilir (sınır aşılmıyorsa)

# --- Müfredat / ders kodu ----------------------------------------------------

COURSE_RE = re.compile(r"\bYM[ÜU]\s?(\d{3,4})\b")
CURRICULUM_RE = re.compile(r"\b(\d{4})\s+MÜFREDAT")
# 2021 müfredatında bitirme dersleri: bitirme takviminin giriş metninde yazılı
# ("YMÜ401 Bitirme Projesi I", "YMÜ414 Bitirme Projesi II").
BITIRME_2021 = {"I": "YMU401", "II": "YMU414"}


def course_codes(text: str) -> list[str]:
    return sorted({f"YMU{m}" for m in COURSE_RE.findall(text)})


def tr_lower(s: str) -> str:
    return s.replace("I", "ı").replace("İ", "i").lower()


def column_meta(name: str) -> dict | None:
    """Takvim sütun adı -> {curricula, course_codes, audience}. Müfredat yazmıyorsa None."""
    m = CURRICULUM_RE.search(name)
    if not m:
        return None
    cur = m.group(1)
    low = tr_lower(name)
    codes: list[str] = []
    audience = f"{cur} müfredatı"
    if cur == "2021":
        if re.search(r"bitirme projesi\s*[–-]\s*ıı\s+dersini alan", low):
            codes = [BITIRME_2021["II"]]
            audience += ", Bitirme Projesi II alan (YMÜ414)"
        elif "yeniden başlayan" in low:
            codes = [BITIRME_2021["I"]]
            audience += ", Bitirme Projesi I'i ilk kez alan veya süreci yeniden başlayan (YMÜ401)"
    return {"curricula": [cur], "course_codes": codes, "audience": audience}


# --- Metin bölme ---------------------------------------------------------------

ANNEX_RE = re.compile(r"FIRAT ÜNİVERSİTESİ\s+MÜHENDİSLİK FAKÜLTESİ")
FIKRA_RE = re.compile(r"\((\d{1,2})\)\s")
SENTENCE_RE = re.compile(r"(?<=[.;:])\s+(?=[A-ZÇĞİÖŞÜ0-9(])")


def fikra_cuts(text: str) -> list[int]:
    """Sıralı (1),(2),(3)… fıkra başlangıçları. Sıra dışı numara ("…(2) nci fıkrası") atıftır, kesilmez."""
    cuts, expect = [], None
    for m in FIKRA_RE.finditer(text):
        n = int(m.group(1))
        if expect is None:
            # İlk fıkrada kesilmez: "MADDE 4- (1) …" başlığı ilk fıkrayla aynı parçada kalır
            if n in (1, 2):
                expect = n + 1
        elif n == expect:
            cuts.append(m.start())
            expect += 1
    return cuts


def cuts_for(text: str, level: str) -> list[int]:
    if level == "fikra":
        return fikra_cuts(text)
    if level == "paragraph":
        return [m.end() for m in re.finditer(r"\n+", text) if m.end() < len(text)]
    if level == "sentence":
        return [m.end() for m in SENTENCE_RE.finditer(text)]
    return [m.end() for m in re.finditer(r"\s+", text) if m.end() < len(text)]


LEVELS = ["fikra", "paragraph", "sentence", "space"]


def split_spans(text: str, start: int, end: int, level: int = 0) -> list[tuple[int, int]]:
    """[start,end) aralığını MAX_CHARS'ı aşmayan, sınırlara oturan aralıklara böler."""
    if end - start <= MAX_CHARS:
        return [(start, end)]
    if level >= len(LEVELS):
        return [(s, min(s + MAX_CHARS, end)) for s in range(start, end, MAX_CHARS)]
    sub = text[start:end]
    cuts = [start + c for c in cuts_for(sub, LEVELS[level]) if c > 0]
    if not cuts:
        return split_spans(text, start, end, level + 1)
    pieces = list(zip([start] + cuts, cuts + [end]))
    # Küçük parçaları sınırı aşmadan birleştir (greedy)
    packed: list[tuple[int, int]] = []
    for s, e in pieces:
        if packed and e - packed[-1][0] <= MAX_CHARS:
            packed[-1] = (packed[-1][0], e)
        else:
            packed.append((s, e))
    out: list[tuple[int, int]] = []
    for s, e in packed:
        out.extend(split_spans(text, s, e, level + 1) if e - s > MAX_CHARS else [(s, e)])
    if len(out) > 1 and out[-1][1] - out[-1][0] < MIN_TAIL and out[-1][1] - out[-2][0] <= MAX_CHARS:
        out[-2:] = [(out[-2][0], out[-1][1])]
    return out


def clean_span(text: str, s: int, e: int) -> str:
    return text[s:e].strip()


def annex_title(text: str) -> str:
    """Ek başlığı: büyük harfli ilk sözcük dizisi (ör. '... ARASINAV DEĞERLENDİRMESİ')."""
    words = []
    for w in text.split():
        if w.upper() != w or not re.search(r"[A-ZÇĞİÖŞÜ]", w):
            break
        words.append(w)
    return " ".join(words[:14])


# --- Parçalama ------------------------------------------------------------------

def is_title_only(seg: dict) -> bool:
    """Bilgi taşımayan başlık segmentleri: bölüm adının aynısı ya da cümle içermeyen kısa ara başlık
    ("İzinli Sayılma, Kayıt Sildirme ve İlişik Kesme"). Belge adı embedding girdisine zaten eklenecek."""
    if seg["kind"] != "text":
        return False
    norm = lambda s: re.sub(r"\s+", " ", (s or "")).strip()
    text = norm(seg["text"])
    if text == norm(seg["section"]):
        return True
    return len(text) < 100 and not re.search(r"[.?!:;)]\s*$", text) and not re.search(r"\d", text)


def chunk_segment(seg: dict) -> list[dict]:
    base = {
        "segmentOrdinal": seg["ordinal"],
        "kind": seg["kind"],
        "section": seg["section"],
        "pageFrom": seg["pageFrom"],
        "pageTo": seg["pageTo"],
    }
    row = seg.get("row")
    if seg["kind"] == "table_row" and row:
        metas = {name: column_meta(name) for name in row["values"]}
        if any(metas.values()):
            out = []
            for name, value in row["values"].items():
                if not value or value.strip() == "-":
                    continue
                meta = metas[name] or {"curricula": None, "course_codes": [], "audience": None}
                text = f"{row['label']}: {name} {value}" if name.endswith(":") else f"{row['label']}: {name}: {value}"
                out.append({**base, "kind": "table_cell", "text": text, "column": name,
                            "curricula": meta["curricula"],
                            "courseCodes": sorted(set(meta["course_codes"]) | set(course_codes(text))),
                            "audience": meta["audience"]})
            return out

    text = seg["text"]
    # Form ekleri: metnin başında değil, ortasında başlayan büyük harfli fakülte başlıkları
    parts: list[tuple[str | None, int, int]] = []
    # Yalnızca bir madde metninden SONRA gelen başlık ek sayılır (belge başındaki "T.C. FIRAT ÜNİVERSİTESİ…" değil)
    annex_starts = [m.start() for m in ANNEX_RE.finditer(text)
                    if m.start() > 0 and re.search(r"MADDE\s*\d+", text[:m.start()])]
    bounds = [0] + annex_starts + [len(text)]
    for i in range(len(bounds) - 1):
        s, e = bounds[i], bounds[i + 1]
        label = None if i == 0 else f"EK — {annex_title(text[s:e])}"
        parts.append((label, s, e))

    out = []
    for label, ps, pe in parts:
        spans = split_spans(text, ps, pe)
        for k, (s, e) in enumerate(spans, 1):
            t = clean_span(text, s, e)
            if not t:
                continue
            section = seg["section"] if label is None else f"{seg['section']} / {label}"
            c = {**base, "section": section, "text": t, "curricula": None,
                 "courseCodes": course_codes(t), "audience": None}
            if len(spans) > 1:
                c["part"] = [k, len(spans)]
            out.append(c)
    return out


def chunk_document(parsed: dict) -> dict:
    chunks = []
    skipped = []
    for seg in parsed["segments"]:
        if is_title_only(seg):
            skipped.append(seg["ordinal"])
            continue
        chunks.extend(chunk_segment(seg))
    for i, c in enumerate(chunks):
        c["ordinal"] = i
        c["charCount"] = len(c["text"])
    # Alan sırası okunur olsun
    chunks = [{k: c[k] for k in ("ordinal", "segmentOrdinal", "kind", "section", "pageFrom", "pageTo",
                                  "curricula", "courseCodes", "audience", "charCount", "text")} |
              {k: c[k] for k in ("column", "part") if k in c} for c in chunks]
    return {
        "documentId": parsed["documentId"],
        "chunker": {"name": "ingest/chunk.py", "version": CHUNKER_VERSION, "maxChars": MAX_CHARS,
                    "parserVersion": parsed["parser"]["version"]},
        "chunkCount": len(chunks),
        "skippedTitleOnlySegments": skipped,
        "chunks": chunks,
    }


def main(argv: list[str]) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    docs = json.loads(DOCS.read_text(encoding="utf-8"))
    wanted = set(argv)
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for doc in docs:
        if wanted and doc["id"] not in wanted:
            continue
        parsed = json.loads((PARSED / f"{doc['id']}.json").read_text(encoding="utf-8"))
        result = chunk_document(parsed)
        (OUT / f"{doc['id']}.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
        lens = [c["charCount"] for c in result["chunks"]]
        total += len(lens)
        print(f"{doc['id']}: {parsed['segmentCount']} segment -> {len(lens)} parça "
              f"(en kısa {min(lens)}, en uzun {max(lens)} karakter)")
    print(f"TOPLAM: {total} parça")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
