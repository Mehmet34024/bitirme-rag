"""ingest/chunk.py testleri. Çalıştır: .venv\\Scripts\\python -I -m unittest discover -s ingest -v"""
import json
import re
import unittest
from pathlib import Path

import chunk as ch

ROOT = Path(__file__).resolve().parent.parent
COL_I = ("2021 MÜFREDATI Bahar Döneminde Bitirme Projesi–I dersini ilk defa alarak KALAN ve/veya Güz Döneminde "
         "Bitirme Projesi–I dersini İLK DEFA alarak süreci yeniden başlayan öğrenciler için Bitirme Projesi süreci:")
COL_II = ("2021 MÜFREDATI Bahar Döneminde Bitirme Projesi–I dersini ilk defa alarak BAŞARILI olan ve Güz Döneminde "
          "Bitirme Projesi–II dersini alan öğrenciler için Bitirme Projesi süreci:")
COL_2018 = "2018 MÜFREDATI Bu müfredata tabi olan öğrenciler için Bitirme Projesi süreci:"


def seg(text, kind="text", section="MADDE 1 – Deneme", row=None, ordinal=0):
    s = {"ordinal": ordinal, "kind": kind, "section": section, "pageFrom": 1, "pageTo": 1, "text": text}
    if row:
        s["row"] = row
    return s


class ColumnMetaTest(unittest.TestCase):
    def test_bitirme_columns(self):
        self.assertEqual(ch.column_meta(COL_I)["course_codes"], ["YMU401"])
        self.assertEqual(ch.column_meta(COL_II)["course_codes"], ["YMU414"])
        self.assertEqual(ch.column_meta(COL_2018), {"curricula": ["2018"], "course_codes": [], "audience": "2018 müfredatı"})

    def test_bahar_wording(self):
        # 2025-26 Bahar duyurusundaki farklı yazım ("Bitirme Projesi – II dersini alan", küçük harf)
        col = ("2021 MÜFREDATI Güz dönemi Bitirme Projesi – I dersini ilk defa alarak başarılı olan ve Bahar döneminde "
               "Bitirme Projesi – II dersini alan öğrenciler için bitirme ödevi süreci:")
        self.assertEqual(ch.column_meta(col)["course_codes"], ["YMU414"])

    def test_non_curriculum_column(self):
        self.assertIsNone(ch.column_meta("Güz yarıyılı"))


class TableRowTest(unittest.TestCase):
    def test_trap_28_12_split_by_column(self):
        """28.12.2026: 2021/Bitirme I için ARA RAPOR, 2021/Bitirme II ve 2018 için KİTAPÇIK tarihi."""
        ara = seg("x", "table_row", row={"group": None, "label": "Birinci ara rapor teslimi",
                                         "values": {COL_II: "-", COL_I: "28.12.2026", COL_2018: "06.11.2026"}})
        kit = seg("x", "table_row", row={"group": None, "label": "Kitapçık teslimi",
                                         "values": {COL_II: "28.12.2026", COL_I: "-", COL_2018: "28.12.2026"}})
        a, k = ch.chunk_segment(ara), ch.chunk_segment(kit)
        self.assertEqual(len(a), 2)  # "-" hücre parça üretmez
        ara_2812 = [c for c in a if c["text"].endswith("28.12.2026")]
        self.assertEqual([(c["curricula"], c["courseCodes"]) for c in ara_2812], [(["2021"], ["YMU401"])])
        self.assertNotIn("YMU401", {code for c in k for code in c["courseCodes"]})
        self.assertTrue(all(c["kind"] == "table_cell" for c in a + k))

    def test_term_columns_stay_whole(self):
        row = {"group": None, "label": "Ders kayıtları", "values": {"Güz yarıyılı": "1 Eylül", "Bahar yarıyılı": "1 Şubat"}}
        out = ch.chunk_segment(seg("Ders kayıtları: Güz yarıyılı: 1 Eylül; Bahar yarıyılı: 1 Şubat", "table_row", row=row))
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["kind"], "table_row")


class SplitTest(unittest.TestCase):
    def test_short_article_single_chunk(self):
        out = ch.chunk_segment(seg("MADDE 1- (1) Kısa madde. (2) İkinci fıkra."))
        self.assertEqual(len(out), 1)
        self.assertNotIn("part", out[0])

    def test_long_article_split_on_fikra_and_header_kept(self):
        body = " ".join(f"({i}) " + "Bu fıkra uzun bir metindir. " * 20 for i in range(1, 6))
        text = "MADDE 7- " + body
        out = ch.chunk_segment(seg(text))
        self.assertGreater(len(out), 1)
        self.assertTrue(out[0]["text"].startswith("MADDE 7- (1)"))  # başlık ilk fıkradan kopmaz
        for c in out:
            self.assertLessEqual(c["charCount"] if "charCount" in c else len(c["text"]), ch.MAX_CHARS)
            self.assertIn(c["text"], text)  # kaynaktan birebir dilim
            self.assertRegex(c["text"], r"^(MADDE 7- )?\(\d\)")  # fıkra sınırında başlar
        self.assertEqual(re.sub(r"\s", "", "".join(c["text"] for c in out)), re.sub(r"\s", "", text))

    def test_cross_reference_not_a_cut(self):
        text = "MADDE 3- (1) Birinci. " + "x " * 700 + "Bu maddenin (5) nci fıkrası saklıdır. (2) İkinci fıkra."
        self.assertEqual(ch.fikra_cuts(text), [text.index("(2) İkinci")])

    def test_annex_separated(self):
        text = "MADDE 20- (1) Bu esaslar Dekan tarafından yürütülür. FIRAT ÜNİVERSİTESİ MÜHENDİSLİK FAKÜLTESİ FORM KRİTER PUAN 1 Devam 0-10"
        out = ch.chunk_segment(seg(text, section="MADDE 20 – Yürütme"))
        self.assertEqual(len(out), 2)
        self.assertEqual(out[0]["text"], "MADDE 20- (1) Bu esaslar Dekan tarafından yürütülür.")
        self.assertIn("/ EK — FIRAT ÜNİVERSİTESİ MÜHENDİSLİK FAKÜLTESİ FORM KRİTER PUAN", out[1]["section"])

    def test_document_header_not_annex(self):
        out = ch.chunk_segment(seg("T.C.\nFIRAT ÜNİVERSİTESİ MÜHENDİSLİK FAKÜLTESİ STAJ YÖNERGESİ ve açıklama.", section="Giriş"))
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["section"], "Giriş")

    def test_title_only_skipped(self):
        self.assertTrue(ch.is_title_only(seg("İzinli Sayılma, Kayıt Sildirme ve İlişik Kesme", section="X")))
        self.assertFalse(ch.is_title_only(seg("MADDE 29- (1) Esaslar Senato tarafından belirlenir.")))

    def test_course_codes(self):
        self.assertEqual(ch.course_codes("YMÜ401 ve YMU414, YMÜ 1101"), ["YMU1101", "YMU401", "YMU414"])


@unittest.skipUnless((ROOT / "data" / "chunks").exists(), "data/chunks yok: önce ingest/chunk.py çalıştırın")
class RealDataTest(unittest.TestCase):
    """Gerçek çıktı üzerinde: kaynak bütünlüğü ve 28.12 tuzağı."""

    def test_integrity(self):
        for f in (ROOT / "data" / "chunks").glob("*.json"):
            c = json.loads(f.read_text(encoding="utf-8"))
            p = json.loads((ROOT / "data" / "parsed" / f.name).read_text(encoding="utf-8"))
            segs = {s["ordinal"]: s for s in p["segments"]}
            for x in c["chunks"]:
                self.assertLessEqual(x["charCount"], ch.MAX_CHARS, (f.name, x["ordinal"]))
                if x["kind"] != "table_cell":
                    self.assertIn(x["text"], segs[x["segmentOrdinal"]]["text"], (f.name, x["ordinal"]))

    def test_guz_2026_ara_rapor(self):
        d = json.loads((ROOT / "data" / "chunks" / "yazmf-2026-27-guz-bitirme-takvimi.json").read_text(encoding="utf-8"))
        hits = [x for x in d["chunks"] if "28.12.2026" in x["text"]]
        ara = [x for x in hits if "birinci ara rapor" in x["text"]]
        self.assertEqual([(x["curricula"], x["courseCodes"]) for x in ara], [(["2021"], ["YMU401"])])
        self.assertTrue(all("kitapçık" in x["text"] for x in hits if x not in ara))


if __name__ == "__main__":
    unittest.main()
