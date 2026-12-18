"""Ham belgeleri (data/raw) yapılandırılmış metne çevirir: data/parsed/<id>.json

Kullanım:  .venv\\Scripts\\python -I ingest\\parse.py [belge-id ...]

Çıktıdaki her "segment" sonraki adımda (Gün 3) parçalara bölünecek birimdir ve
kaynağını gösterir: sayfa aralığı, bölüm (MADDE / soru / tablo başlığı), tür (text | table_row).
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

import pdfplumber
from bs4 import BeautifulSoup, NavigableString, Tag

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "data" / "sources" / "documents.json"
OUT = ROOT / "data" / "parsed"

PARSER_VERSION = "2"   # 2: HTML tablo satırlarına yapılandırılmış "row" eklendi

# --- Türkçe düzeltmeler -------------------------------------------------------

# Bazı PDF'lerde yazı tipi tablosu büyük "I" harfini "İ" olarak eşliyor (pdftotext ve
# pdfplumber'da aynı). Yalnızca tamamı büyük harf olan ve doğrulanmış sözcükler düzeltilir.
UPPER_I_FIXES = {
    "FİRAT": "FIRAT",
    "YİLİ": "YILI",
    "YARİYİLİ": "YARIYILI",
    "KURUMLARARASİ": "KURUMLARARASI",
    "AÇİKLAMALAR": "AÇIKLAMALAR",
}
_UPPER_FIX_RE = re.compile(r"\b(" + "|".join(map(re.escape, UPPER_I_FIXES)) + r")\b")


def _nfkc_math(m: re.Match) -> str:
    return unicodedata.normalize("NFKC", m.group(0))


def fix_text(s: str) -> str:
    s = s.replace("­", "")  # yumuşak tire
    s = re.sub(r"[\U0001D400-\U0001D7FF]", _nfkc_math, s)  # formüllerdeki 𝑃, 𝚤 -> P, ı
    s = re.sub(r"[-]", "•", s)  # Symbol yazı tipinin özel alan madde işaretleri
    s = _UPPER_FIX_RE.sub(lambda m: UPPER_I_FIXES[m.group(1)], s)
    s = re.sub(r"[ \t ]+", " ", s)
    return s.strip()


def one_line(s: str | None) -> str:
    return fix_text(re.sub(r"\s*\n\s*", " ", s or ""))


# --- Segment yardımcıları ------------------------------------------------------

class Segments:
    def __init__(self) -> None:
        self.items: list[dict] = []

    def add(self, kind: str, text: str, section: str | None, page_from: int | None, page_to: int | None = None,
            extra: dict | None = None) -> None:
        text = text.strip()
        if not text:
            return
        seg = {
            "ordinal": len(self.items),
            "kind": kind,
            "section": section,
            "pageFrom": page_from,
            "pageTo": page_to if page_to is not None else page_from,
            "text": text,
        }
        if extra:
            seg.update(extra)
        self.items.append(seg)


# --- PDF: düz metin (yönetmelik / yönerge) ------------------------------------

# Yalnızca büyük harfli madde başlığı ("MADDE 4-", "MADDE 4 –"); metin içi "Madde 4'de" atıflarını almaz.
MADDE_RE = re.compile(r"^(MADDE)\s*(\d+)\s*[-–‒]")

# Bazı PDF'lerde harf aralıkları dar: varsayılan 3 ile sözcükler bitişiyor ("FIRATÜNİVERSİTESİ").
X_TOL = 1.5
BOLUM_RE = re.compile(r"^(BİRİNCİ|İKİNCİ|ÜÇÜNCÜ|DÖRDÜNCÜ|BEŞİNCİ|ALTINCI|YEDİNCİ|SEKİZİNCİ|DOKUZUNCU|ONUNCU)\s+BÖLÜM\b")


def _norm_for_repeat(line: str) -> str:
    return re.sub(r"\d+", "#", line.strip())


def page_lines(pdf) -> list[list[str]]:
    """Sayfa sayfa satırlar; sayfaların yarısından fazlasında tekrarlanan üst/alt bilgi satırları atılır."""
    pages = [[fix_text(l) for l in (p.extract_text(x_tolerance=X_TOL) or "").splitlines()] for p in pdf.pages]
    pages = [[l for l in ls if l] for ls in pages]
    if len(pages) >= 3:
        counts = Counter(_norm_for_repeat(l) for ls in pages for l in set(ls))
        repeated = {k for k, c in counts.items() if c > len(pages) / 2 and len(k) < 120}
        pages = [[l for l in ls if _norm_for_repeat(l) not in repeated] for ls in pages]
    return pages


def parse_pdf_text(pdf, segs: Segments) -> None:
    pages = page_lines(pdf)
    part: str | None = None
    section = "Giriş"
    buf: list[str] = []
    start_page = 1
    last_page = 1

    def flush() -> None:
        if buf:
            sec = f"{part} / {section}" if part else section
            segs.add("text", " ".join(buf), sec, start_page, last_page)
        buf.clear()

    for pno, lines in enumerate(pages, 1):
        for i, line in enumerate(lines):
            if BOLUM_RE.match(line):
                flush()
                # Bölüm adı genelde bir sonraki satırdadır ("Amaç, Kapsam, Dayanak ve Tanımlar")
                nxt = lines[i + 1] if i + 1 < len(lines) else ""
                part = f"{line} — {nxt}" if nxt and not MADDE_RE.match(nxt) else line
                section = part
                start_page = pno
                continue
            m = MADDE_RE.match(line)
            if m:
                # Madde başlığı: hemen önceki kısa satır (ör. "Amaç"); tampondaysa önceki maddeden çıkarılır
                title = ""
                prev = buf[-1] if buf else ""
                if prev and len(prev) < 80 and not prev.endswith((".", ";", ":", ",")) and not MADDE_RE.match(prev):
                    title = prev
                    buf.pop()
                flush()
                section = f"MADDE {m.group(2)}" + (f" – {title}" if title else "")
                start_page = pno
            if part and section == part and line == part.split(" — ")[-1] and not buf:
                continue  # bölüm adı satırı
            buf.append(line)
            last_page = pno
    flush()


# --- PDF: tablolu takvim ------------------------------------------------------

VERTICAL_RE = re.compile(r"^(?:\S{1,2} ){2,}\S{1,2}$")  # "İ Z E K R E M" gibi harf harf dikey yazı

# Dikey grup başlıkları ters ve bazen karışık sırada geliyor; harf kümesi bilinen başlıklarla eşlenir.
KNOWN_GROUP_LABELS = [
    "MERKEZİ YATAY GEÇİŞLER",
    "KURUMİÇİ YATAY GEÇİŞLER",
    "KURUMLARARASI YATAY GEÇİŞLER",
    "ÇİFT ANADAL VE YANDAL",
]


def _letters(s: str) -> str:
    return "".join(sorted(s.replace(" ", "").replace("İ", "I")))


def resolve_vertical(parts: list[str]) -> str:
    raw = " ".join("".join(reversed(p.split(" "))) for p in parts)
    for known in KNOWN_GROUP_LABELS:
        if _letters(known) == _letters(raw):
            return known
    return fix_text(raw)


def tr_lower(s: str) -> str:
    return s.replace("I", "ı").replace("İ", "i").lower()


def tr_capitalize(s: str) -> str:
    s = tr_lower(s)
    return (s[:1].replace("i", "İ").replace("ı", "I").upper() + s[1:]) if s else s


def _has_digit(s: str) -> bool:
    return any(ch.isdigit() for ch in s)


def _overlap(a: tuple, b: tuple) -> float:
    return max(0.0, min(a[1], b[1]) - max(a[0], b[0]))


def table_rows(table, header_rows: int | None = None) -> list[dict] | None:
    """Başlık hücrelerini x-konumuna göre sütunlara eşleyip her veri satırını {grup, etiket, değerler} yapar.
    header_rows verilmezse: rakam içermeyen ilk satırlar başlıktır. Başlık yoksa None (sayfa düz metin alınır)."""
    rows = table.rows
    texts = table.extract()
    nonempty = [i for i, cells in enumerate(texts) if " ".join(c or "" for c in cells).strip()]
    if header_rows is not None:
        header_idx = nonempty[:header_rows]
    else:
        header_idx = []
        for i in nonempty:
            if _has_digit(" ".join(c or "" for c in texts[i])):
                break
            header_idx.append(i)
    if not header_idx:
        return None

    def cells_of(i):
        return [(one_line(t), r) for t, r in zip(texts[i], rows[i].cells) if r is not None and one_line(t)]

    leaf = cells_of(header_idx[-1])
    parents = [c for h in header_idx[:-1] for c in cells_of(h)]
    # sütun: (ad, x0, x1, üst başlık)
    columns = []
    for name, (x0, _, x1, _) in leaf:
        cx = (x0 + x1) / 2
        left = [p for p in parents if p[1][0] <= cx + 1]
        parent = max(left, key=lambda p: p[1][0])[0] if left else None
        label = f"{tr_capitalize(parent) if parent else ''} {tr_lower(name)}".strip()
        columns.append((label, x0, x1, tr_capitalize(parent) if parent else None))
    first_x = min(c[1] for c in columns)
    # Altında yaprak başlık olmayan, ilk sütunun sağındaki üst başlıklar da sütundur (ör. "Sınıflar")
    for name, (x0, _, x1, _) in parents:
        if x0 >= first_x - 1 and not any(_overlap((x0, x1), (c[1], c[2])) > 0 for c in columns):
            columns.append((name, x0, x1, None))
    columns.sort(key=lambda c: c[1])

    out = []
    group = None
    for i in range(header_idx[-1] + 1, len(texts)):
        label_parts, vertical, values = [], [], {}
        for t, bbox in zip(texts[i], rows[i].cells):
            if bbox is None:
                continue
            raw = re.sub(r"\s*\n\s*", " ", (t or "")).strip()
            if not raw:
                continue
            x0, _, x1, _ = bbox
            if x1 <= first_x + 1:  # başlık sütunlarının solu = etiket alanı
                if VERTICAL_RE.match(raw):
                    vertical.append(raw)
                elif fix_text(raw) not in label_parts:
                    label_parts.append(fix_text(raw))
                continue
            hits = [c for c in columns if _overlap((x0, x1), (c[1], c[2])) > 0.5 * (c[2] - c[1])]
            if not hits:
                best = max(columns, key=lambda c: _overlap((x0, x1), (c[1], c[2])))
                hits = [best] if _overlap((x0, x1), (best[1], best[2])) > 0 else []
            if not hits:
                label_parts.append(fix_text(raw))
                continue
            # Birden çok alt sütunu kaplayan birleşik hücre: başlangıç/bitiş ayrımı yok, üst başlık kullanılır
            parents_hit = {c[3] for c in hits}
            key = hits[0][3] if len(hits) > 1 and len(parents_hit) == 1 and hits[0][3] else hits[0][0]
            values[key] = fix_text(raw)
        if vertical:
            group = resolve_vertical(vertical)
        label = " ".join(label_parts)
        if not values:
            continue  # yalnız etiketli satır (ör. "Diğer şubeler için tıklayınız.")
        if not label:
            if not out:
                return None  # etiketi kaybolmuş satır: tablo güvenilmez
            # Etiketsiz devam satırı (ör. aynı dersin ikinci şubesi): önceki satıra eklenir
            for k, v in values.items():
                prev = out[-1]["values"].get(k)
                out[-1]["values"][k] = f"{prev}, {v}" if prev and v not in prev else (prev or v)
            continue
        out.append({"group": group, "label": label, "values": values})
    return out


def row_text(r: dict) -> str:
    vals = "; ".join(f"{k}: {v}" for k, v in r["values"].items() if v and v != "-")
    head = f"{r['group']} — {r['label']}" if r["group"] else r["label"]
    return f"{head}: {vals}" if vals else head


def parse_pdf_tables(pdf, segs: Segments, header_rows: int | None = None) -> None:
    for pno, page in enumerate(pdf.pages, 1):
        tables = page.find_tables()
        parsed = [(t, table_rows(t, header_rows)) for t in tables]
        good = [(t, rs) for t, rs in parsed if rs]
        if not good or len(good) != len(parsed):
            # Tablo yok ya da güvenilmez: sayfa düz metin olarak
            text = "\n".join(l for l in (fix_text(x) for x in (page.extract_text(x_tolerance=X_TOL) or "").splitlines()) if l)
            first = text.splitlines()[0] if text else None
            segs.add("text", text, first, pno)
            continue
        outside = page
        for t, _ in good:
            outside = outside.outside_bbox(t.bbox)
        outer_lines = [l for l in (fix_text(x) for x in (outside.extract_text(x_tolerance=X_TOL) or "").splitlines()) if l]
        title = next((l for l in outer_lines if "TAKVİM" in l.upper()), outer_lines[0] if outer_lines else None)
        segs.add("text", "\n".join(outer_lines), title, pno)
        for _, rs in good:
            for r in rs:
                segs.add("table_row", row_text(r), title, pno,
                         extra={"row": {"group": r["group"], "label": r["label"], "values": r["values"]}})


# --- HTML ---------------------------------------------------------------------

QUESTION_RE = re.compile(r"^\d{1,2}\)\s")  # S.S.S. sayfasında "1) ..." soruları
HEADING_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
BLOCK_TAGS = {"p", "li", "div", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote"}


def html_table_rows(table: Tag) -> list[list[str]]:
    """rowspan/colspan açılmış hücre ızgarası."""
    grid: dict[tuple[int, int], str] = {}
    for r, tr in enumerate(table.find_all("tr")):
        c = 0
        for cell in tr.find_all(["td", "th"], recursive=False):
            while (r, c) in grid:
                c += 1
            text = one_line(cell.get_text(" "))
            rs, cs = int(cell.get("rowspan", 1) or 1), int(cell.get("colspan", 1) or 1)
            for dr in range(rs):
                for dc in range(cs):
                    grid[(r + dr, c + dc)] = text
            c += cs
    if not grid:
        return []
    nr = max(k[0] for k in grid) + 1
    nc = max(k[1] for k in grid) + 1
    return [[grid.get((r, c), "") for c in range(nc)] for r in range(nr)]


def html_table_segments(table: Tag, section: str | None, segs: Segments) -> None:
    raw_rows = [tr for tr in table.find_all("tr")]
    rows = [r for r in html_table_rows(table) if any(r)]
    # Başlık: <th> içeren satırlar; yoksa ilk satır (bitirme takvimlerinde müfredat/ders sütun adları burada)
    n_th = sum(1 for tr in raw_rows if tr.find("th"))
    header = [rows.pop(0) for _ in range(min(max(n_th, 1), len(rows)))]
    names = []
    if header:
        for c in range(len(header[-1])):
            parts = []
            for h in header:
                if h[c] and h[c] not in parts:
                    parts.append(h[c])
            names.append(" / ".join(parts))
    for r in rows:
        label = r[0]
        extra = None
        if names:
            vals = []
            values: dict[str, str] = {}
            for c in range(1, len(r)):
                if r[c] and r[c] != label and (c == 1 or r[c] != r[c - 1] or names[c] != names[c - 1]):
                    vals.append(f"{names[c]}: {r[c]}" if names[c] else r[c])
                if names[c] and names[c] not in values:
                    values[names[c]] = r[c]
            text = f"{label}: " + "; ".join(vals) if vals else label
            # PDF tablolarıyla aynı yapı: parçalama sütun -> müfredat/ders eşlemesini buradan yapar
            extra = {"row": {"group": None, "label": label, "values": values}}
        else:
            text = " | ".join(dict.fromkeys(x for x in r if x))
        segs.add("table_row", text, section, None, extra=extra)


def _is_heading(el: Tag) -> bool:
    if el.name in HEADING_TAGS:
        return True
    if el.name == "p":
        text = el.get_text(" ", strip=True)
        strong = " ".join(s.get_text(" ", strip=True) for s in el.find_all(["strong", "b"]))
        return bool(text) and strong == text and len(text) < 200
    return False


def parse_html(html: str, segs: Segments) -> str:
    soup = BeautifulSoup(html, "lxml")
    title = one_line(soup.title.get_text()).split("|")[0].strip() if soup.title else ""
    root = soup.select_one("div.index-content-info") or soup.body
    section = title
    buf: list[str] = []

    def flush():
        if buf:
            segs.add("text", "\n".join(buf), section, None)
        buf.clear()

    def walk(node: Tag):
        nonlocal section
        for child in node.children:
            if isinstance(child, NavigableString):
                t = fix_text(str(child))
                if t:
                    buf.append(t)
                continue
            if not isinstance(child, Tag) or child.name in {"script", "style"}:
                continue
            if child.name == "table":
                flush()
                html_table_segments(child, section, segs)
            elif _is_heading(child) or (child.name in {"p", "li"} and QUESTION_RE.match(child.get_text(" ", strip=True))):
                flush()
                section = one_line(child.get_text(" "))
            elif child.name in BLOCK_TAGS and not child.find(["table", "p", "li", "div"]):
                t = one_line(child.get_text(" "))
                if t:
                    buf.append(t)
            else:
                walk(child)

    walk(root)
    flush()
    return title


# --- Ana akış -----------------------------------------------------------------

def parse_document(doc: dict) -> dict:
    raw = ROOT / doc["rawPath"]
    data = raw.read_bytes()
    segs = Segments()
    info: dict = {}
    if doc["format"] == "html":
        info["htmlTitle"] = parse_html(data.decode("utf-8"), segs)
    else:
        with pdfplumber.open(raw) as pdf:
            info["pages"] = len(pdf.pages)
            mode = "tables" if doc["docType"] == "takvim" else "text"
            info["mode"] = mode
            if mode == "tables":
                parse_pdf_tables(pdf, segs, doc.get("tableHeaderRows"))
            else:
                parse_pdf_text(pdf, segs)
    return {
        "documentId": doc["id"],
        "rawPath": doc["rawPath"],
        "rawSha256": hashlib.sha256(data).hexdigest(),
        "parser": {"name": "ingest/parse.py", "version": PARSER_VERSION, "pdfplumber": pdfplumber.__version__},
        **info,
        "segmentCount": len(segs.items),
        "charCount": sum(len(s["text"]) for s in segs.items),
        "segments": segs.items,
    }


def main(argv: list[str]) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    docs = json.loads(DOCS.read_text(encoding="utf-8"))
    wanted = set(argv)
    OUT.mkdir(parents=True, exist_ok=True)
    for doc in docs:
        if wanted and doc["id"] not in wanted:
            continue
        result = parse_document(doc)
        (OUT / f"{doc['id']}.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{doc['id']}: {result['segmentCount']} segment, {result['charCount']} karakter")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
