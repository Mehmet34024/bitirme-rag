# Rehber 6 — Anahtar sözcük araması: temel çizgi (Gün 3)

```powershell
npm run db:migrate                                   # 003: tr_fts_norm + chunks.fts + GIN indeksi
npm run search -- "soru" 4                           # iki yöntem art arda (varsayılan --mode both)
npm run search -- "soru" 4 --mode keyword            # yalnızca anahtar sözcük
npm run search -- "soru" 4 --mode vector             # yalnızca vektör
```

**Neden var:** Öneri formu (kapsam 4 ve 8), vektör aramasının bir **temel yönteme** karşı ölçülmesini istiyor.
Gün 7-8'deki Recall@3 karşılaştırma tablosu bu modülü kullanacak. Metaveri filtresi ve hibrit birleştirme bu modülde **yok** (Gün 4).

## 1. Türkçe normalizasyon sorunu

Veritabanı `en_US.utf8` ile kurulu. Bu ayarda PostgreSQL'in `lower()` fonksiyonu Türkçe I'yı yanlış küçültüyor:

| İfade | Sonuç | Doğrusu |
|---|---|---|
| `lower('İ')` | `i` | `i` ✔ |
| `lower('IŞIK')` | `işik` | `ışık` ✘ |

500 parçanın 256'sında büyük İ/I geçiyor (ör. `MÜFREDATINA`, `YARIYILI`). Bu yüzden 003'teki `tr_fts_norm` fonksiyonu önce `I→ı, İ→i` çeviriyor, sonra `lower` uyguluyor.
**Sorgu da aynı fonksiyondan geçiyor:** indeks ile sorgu farklı normalleşirse eşleşme kaybolur.

## 2. Migration 003

![003 migration](img/11-fts-migration.png)

**Görüntüde neye bakmalı:**
- **`003_chunks_fts.sql: uygulandı`:** 001 ve 002 zaten kayıtlı olduğu için yalnızca 003 çalıştı.
- **`Migration tamam (3 dosya)`:** klasörde 3 dosya var, hepsi `schema_migrations` tablosunda.

003'ün içeriği (`db/migrations/003_chunks_fts.sql`):
- `tr_fts_norm(text)`: `IMMUTABLE` olarak tanımlı. Generated column ve indeks ifadesi için bu şart.
- `chunks.fts`: `GENERATED ALWAYS AS (...) STORED`. **Bölüm başlığı A ağırlığı, metin B ağırlığı** alıyor. Parça eklenince veya değişince kendiliğinden güncelleniyor, yükleyicide değişiklik gerekmedi.
- `chunks_fts_gin`: GIN indeksi. `EXPLAIN` çıktısında `Bitmap Index Scan on chunks_fts_gin` görülerek doğrulandı.
- Hepsi `IF NOT EXISTS` / `OR REPLACE` ile yazıldı. Testte aynı dosya ikinci kez çalıştırılıyor ve hata vermiyor.

**Bilinen sınır:** Belge adı `documents` tablosunda duruyor. Generated column başka tabloyu okuyamadığı için `fts` içinde **belge adı yok**. Vektör girdisinde ise belge adı var. Karşılaştırmada bu fark not edilmeli.

## 3. Sorgu: neden VE değil VEYA?

`plainto_tsquery` terimleri **VE** (`&`) ile bağlar. Örnek soru 11 terime dönüşüyor:
`'2021' & 'müfredat' & 'bitirme' & 'projes' & 'ı' & 'birinci' & 'ar' & 'rapor' & 'zama' & 'tesl' & 'edilecek'`.
Hiçbir parça "zaman" ya da "edilecek" içermediği için bu sorgu **sıfır sonuç** döndürür.
Bu yüzden sorgunun metin biçiminde `&` işareti `|` ile değiştirilip `::tsquery` ile geri okunuyor. Sözcükler zaten kök hâlinde olduğu için ikinci kez kök bulma yapılmıyor.
Sıralama `ts_rank(fts, q, 1)` ile yapılıyor (1 = belge uzunluğuna göre log normalizasyon). Puanı eşit sonuçlarda parça id'si sırayı belirliyor (`api/src/retrieval/keywordSearch.ts`).

Snowball kök bulucusunun kusurları görülüyor: `ara → ar`, `zaman → zama`, `teslim → tesl`. "Ek/kök sorunu" (öneri iyileştirmesi b) budur.

## 4. Testler

![Testler](img/12-anahtar-sozcuk-testleri.png)

**Görüntüde neye bakmalı:**
- **`tests 22 / pass 22`:** önceki 15 test ile yeni 7 test birlikte geçiyor.
- Yeni testler (`api/test/keywordSearch.test.ts`):
  - SQL indeksteki sütunu ve aynı normalizasyonu kullanıyor.
  - 003 tekrar çalıştırılabiliyor.
  - `tr_fts_norm('IŞIK İNCİ YARIYILI') = 'ışık inci yarıyılı'`.
  - `ŞIRINGALI` sorgusu `şırıngalı` geçen parçayı buluyor.
  - VEYA davranışı çalışıyor.
  - Başlıktaki terim metindekinden önce geliyor.
  - Boş veya yalnızca durak sözcüklerinden oluşan sorgu sonuç döndürmüyor.
- **`Ran 14 tests ... OK`:** Python tarafındaki `npm run test:ingest` de bozulmadı.
- Veritabanı testleri tek transaction içinde sahte bir belge ekliyor ve sonunda `ROLLBACK` yapıyor. Test sonrası `chunks` hâlâ 500 satır, test belgesi yok (kontrol edildi). Veritabanı kapalıysa bu testler hata yerine `skipped` olarak görünür.

## 5. Karşılaştırma: "2021 müfredatı Bitirme Projesi I birinci ara rapor ne zaman teslim edilecek"

![Vektör araması](img/13-arama-vektor.png)
![Anahtar sözcük araması](img/14-arama-anahtar-sozcuk.png)

| Sıra | Vektör (bge-m3) | Anahtar sözcük (FTS) |
|---|---|---|
| 1 | #51 2025-26 Bahar, 2021 → **08.06.2026** ✘ (0,752) | #17 2026-27 Güz, 2021 → **28.12.2026** ✔ (0,064) |
| 2 | #18 2026-27 Güz, 2018 → 06.11.2026 (0,750) | #51 2025-26 Bahar, 2021 → 08.06.2026 (0,063) |
| 3 | #17 2026-27 Güz, 2021 → **28.12.2026** ✔ (0,741) | #18 2026-27 Güz, 2018 → 06.11.2026 (0,062) |
| 4 | #52 2025-26 Bahar, 2018 → 10.04.2026 (0,738) | #52 2025-26 Bahar, 2018 → 10.04.2026 (0,062) |

**Görüntüde neye bakmalı:**
- **İki yöntem aynı 4 parçayı getiriyor.** Hepsi "birinci ara rapor" satırı. Sadece sıraları farklı. Kitapçık tuzağı (28.12 kitapçık satırları) hiçbirinde ilk 4'e girmiyor.
- Doğru cevap (#17) anahtar sözcükte 1., vektörde 3. sırada.
- **Bu, anahtar sözcük yönteminin daha iyi olduğu anlamına GELMİYOR.** FTS puanları 0,064 / 0,063 / 0,062 / 0,062, yani neredeyse eşit. #17'nin öne geçmesinin nedeni metninde "Bitirme Projesi" geçmesi; #51'de bunun yerine "bitirme ödevi" yazıyor. "Güz", "2026" gibi dönem bilgisi sorguda yok. Yani doğru sonuç tesadüfen öne çıktı.
- Süre (ilk çağrı): vektör 78 ms (soru embedding'i dahil), anahtar sözcük 33 ms. Sıcak çağrıda anahtar sözcük ~8 ms.

**Anlamı:** İki yöntem de 4 aday arasında **dönemi ayırt edemiyor**. Doğru kaydı seçecek olan şey metaveri filtresi (dönem / müfredat / geçerlilik). Bu Gün 4'ün işi.
Tek soruyla yöntem kıyaslanmaz. Gerçek karşılaştırma değerlendirme setinde Recall@3 ile yapılacak.
