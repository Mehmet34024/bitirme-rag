"""ingest/check_sources.py testleri (ağ yok: sahte fetch / ayrıştırıcı). Çalıştır: npm run test:ingest"""
import hashlib
import unittest

import check_sources as cs

PDF = {"id": "pdf-belge", "url": "https://ornek.test/a.pdf", "format": "pdf", "docType": "yonerge",
       "contentSha256": hashlib.sha256(b"ESKI").hexdigest()}
HTML = {"id": "html-belge", "url": "https://ornek.test/duyuru", "format": "html", "docType": "takvim",
        "contentSha256": hashlib.sha256(b"<html>eski</html>").hexdigest()}
SEGS = [{"text": "MADDE 1- Eski metin."}]


def fetcher(status, body=b"", headers=None, calls=None):
    def f(url, req_headers):
        if calls is not None:
            calls.append(req_headers)
        return status, (body if status == 200 else None), headers or {}
    return f


def never_parse(doc, data):
    raise AssertionError("ayrıştırma çağrılmamalıydı")


class CheckDocumentTest(unittest.TestCase):
    def check(self, doc, fetch, parse_fn=never_parse, base=cs.text_hash(SEGS), state=None):
        return cs.check_document(doc, state or {}, fetch, parse_fn, lambda _id: base)

    def test_pdf_ham_dosya_ayni_ayristirmaz(self):
        row, st = self.check(PDF, fetcher(200, b"ESKI", {"etag": '"e1"'}))
        self.assertEqual(row["result"], "ayni")
        self.assertEqual(st["etag"], '"e1"')

    def test_pdf_metni_degisti(self):
        row, st = self.check(PDF, fetcher(200, b"YENI"), lambda d, b: [{"text": "MADDE 1- Yeni metin."}])
        self.assertEqual(row["result"], "degisti")
        self.assertEqual(st["rawSha256"], hashlib.sha256(b"YENI").hexdigest())

    def test_pdf_yalniz_bicim_degisti_metin_ayni(self):
        row, _ = self.check(PDF, fetcher(200, b"YENI-URETIM"), lambda d, b: SEGS)
        self.assertEqual(row["result"], "ayni")
        self.assertIn("biçim", row["detail"])

    def test_html_her_zaman_metinle_karsilastirilir(self):
        row, _ = self.check(HTML, fetcher(200, b"<html>sayac 42</html>"), lambda d, b: SEGS)
        self.assertEqual(row["result"], "ayni")  # ham sayfa farklı, ayrıştırılmış metin aynı -> sahte uyarı yok
        row, _ = self.check(HTML, fetcher(200, b"<html>yeni</html>"), lambda d, b: [{"text": "Yeni tarih: 01.02.2027"}])
        self.assertEqual(row["result"], "degisti")

    def test_kosullu_istek_ve_304(self):
        calls = []
        state = {"pdf-belge": {"etag": '"e1"', "lastModified": "Fri, 06 Nov 2026 14:10:35 GMT"}}
        row, st = self.check(PDF, fetcher(304, calls=calls), state=state)
        self.assertEqual(calls[0], {"If-None-Match": '"e1"', "If-Modified-Since": "Fri, 06 Nov 2026 14:10:35 GMT"})
        self.assertEqual(row["result"], "ayni")
        self.assertEqual(st, state["pdf-belge"])  # durum korunur

    def test_erisilemedi_http_hatasi_ve_ag_hatasi(self):
        row, _ = self.check(PDF, fetcher(404))
        self.assertEqual((row["result"], row["detail"]), ("erisilemedi", "HTTP 404"))

        def down(url, headers):
            raise TimeoutError("zaman aşımı")
        row, _ = self.check(PDF, down)
        self.assertEqual(row["result"], "erisilemedi")

    def test_ayristirilamayan_icerik_uyari_eski_durum_kalir(self):
        def bad(d, b):
            raise ValueError("bozuk PDF")
        row, st = self.check(PDF, fetcher(200, b"BOZUK"), bad, state={"pdf-belge": {"etag": '"e0"'}})
        self.assertEqual(row["result"], "erisilemedi")
        self.assertEqual(st, {"etag": '"e0"'})

    def test_taban_yoksa_degisti_denmez(self):
        row, _ = self.check(HTML, fetcher(200, b"<html/>"), lambda d, b: SEGS, base=None)
        self.assertEqual(row["result"], "erisilemedi")


class RealParserTest(unittest.TestCase):
    def test_kayitli_html_kendi_tabaniyla_ayni(self):
        """Gerçek ayrıştırıcı: diskteki ham HTML yeniden ayrıştırılınca data/parsed tabanıyla aynı özeti verir."""
        import json
        doc = next(d for d in json.loads(cs.DOCS.read_text(encoding="utf-8")) if d["id"] == "yazmf-staj-sss")
        raw = (cs.ROOT / doc["rawPath"])
        if not raw.exists() or cs.baseline_text_hash(doc["id"]) is None:
            self.skipTest("yerel data/raw veya data/parsed yok")
        self.assertEqual(cs.text_hash(cs.parse_bytes(doc, raw.read_bytes())), cs.baseline_text_hash(doc["id"]))


if __name__ == "__main__":
    unittest.main()
