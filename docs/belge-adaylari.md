# Belge koleksiyonu — liste (ONAYLANDI 15.12.2026)

Kaynak: yazmf.firat.edu.tr (bölüm), muhendislikf.firat.edu.tr (fakülte), firat.edu.tr (üniversite).
Hepsi indirildi (data/raw, gitignore'da). "Metin" = pdftotext 4.06 ile çıkan karakter sayısı (>0 → metin tabanlı).

| # | Belge | Tür | Biçim | Sayfa | Durum | Not |
|---|---|---|---|---|---|---|
| 1 | 2026-27 Güz Bitirme Projesi Takvimi (2021 müf.) — yazmf 53632 | takvim | HTML | – | güncel | Gün 1'de doğrulandı, 3 sütunlu tablo |
| 2 | 2025-26 Bahar Bitirme Projesi Duyurusu — yazmf 50829 | takvim | HTML | – | eski | Eski dönem tuzağı |
| 3 | Staj S.S.S. — yazmf page/20739 | duyuru | HTML | – | güncel | 10 soru-cevap; tarih yok |
| 4 | FÜ Ön Lisans ve Lisans Eğitim-Öğretim Yönetmeliği (RG 08.07.2024, sayı 32596) — firat.edu.tr/documents/1720427028.pdf | yönetmelik | PDF | 9 | güncel | Metin: 36 087 kr |
| 5 | Müh. Fak. Bitirme Projesi Yönergesi — muhendislikf file/61370 | yönerge | PDF | 3 | güncel | Künye alanları (senato no/tarih) boş |
| 6 | Müh. Fak. Staj Yönergesi (güncel bağlantı) — muhendislikf file/72588 | yönerge | PDF | 6 | güncel | Tarih belgede yok; fakülte "Staj Yönergesi" sayfasının bağlantısı |
| 7 | Müh. Fak. Staj Yönergesi 18.03.2021 — mf files/16 | yönerge | PDF | 6 | eski | #6'dan farkı: Md.8 (10) eklenmiş, Md.8 (4) istisna almış → sürüm tuzağı |
| 8 | Müh. Fak. Uygulamalı Mühendislik Eğitimi (UME) Yönergesi — yazmf files/2236 | yönerge | PDF | 11 | güncel | Senato 2020-2021/18, ilk yayın 22.09.2021 |
| 9 | FÜ Önlisans ve Lisans Yatay Geçiş Yönergesi — documents/1695379863.pdf | yönerge | PDF | 8 | güncel | Senato 2022-2023/22.15, 11.08.2023 |
| 10 | FÜ Çift Anadal ve Yandal Yönergesi — documents/1733993859.pdf | yönerge | PDF | 6 | güncel | |
| 11 | 2026-27 Genel Akademik Takvim (06.11.2026 sürümü) — documents/1793974235.pdf | takvim | PDF | 3 | güncel | pdftotext'te büyük "I" → "İ" bozuluyor (FİRAT, YİLİ) |
| 12 | 2026-27 Genel Akademik Takvim (13.07.2026 ilk sürüm) — documents/1783941388.pdf | takvim | PDF | 3 | eski (yerini 11 aldı) | Çelişki: ara sınav 8-9 → 8-9-10. hafta; uluslararası kesin kayıt 30 Kas → 27 Kas |
| 13 | 2025-26 Genel Akademik Takvim — documents/1756819266.pdf | takvim | PDF | ? | eski | Eski dönem |
| 14 | 2026-27 Güz Bölüm Ara Sınav Programı — yazmf files/2153 | takvim | PDF | 2 | güncel | Yoğun tablo; isteğe bağlı |

## Dışarıda bırakılanlar
- Müh. Fak. Yönetmeliği (mf files/3084) — **taranmış PDF**, metin yok → kapsam dışı.
- Bölüm Staj Esasları (yazmf tr/document/018) ve bitirme şablonları — **.docx** → kapsam PDF/HTML.
- Bitirme Projesi Dokümanları sayfası (page/20184) — yalnızca şablon adları listesi, cevaplanabilir içerik yok (Gün 1'de documents.json'a girdi; çıkarılması önerilir).
- Danışman–öğrenci dağılımı duyurusu (53918) — öğrenci adları, **kişisel veri**.
- Komisyon / staj bilgilendirme sayfaları — personel iletişim bilgisi ağırlıklı, içerik zayıf.
- Muafiyet ve İntibak Yönergesi — bağlantı 404.
- Lisansüstü yönetmelik — hedef kitle (lisans öğrencisi) dışı.

## Ayrıştırma bulguları (karar için)
- Takvim PDF'lerinde düz metin çıkarımı (pdftotext -layout) tablo satır etiketleriyle tarihleri karıştırıyor
  (yatay geçiş / ÇAP bloğu, iki sürümde de). Tablo-farkında ayrıştırma şart.
- Yönerge PDF'leri madde/fıkra yapısıyla temiz çıkıyor (MADDE n – (k)).
- HTML takvimler: tablo hücreleri colspan/rowspan ile ayrıştırılmalı (Gün 1'de yapıldı).
