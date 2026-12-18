# Rehber 5 — Vektörleri üretip veritabanına yüklemek (Gün 3)

```powershell
npm run db:up          # veritabanı konteyneri
npm run db:migrate     # bekleyen migration'lar (002: HNSW indeksi)
npm run ingest:load    # documents.json + data/chunks -> documents, chunks, chunk_embeddings
npm run search -- "soru" 5    # deneme araması
```

## 1. Mimari karar: embedding tek yerde, Node'da

Ayrıştırma ve parçalama Python'da kaldı. Vektörler ise hem yüklemede hem sorgu anında **aynı Node modülüyle** üretiliyor (`api/src/embedding/bgeM3.ts`).
**Neden:** Parçaları Python'da, soruyu Node'da vektörleseydik iki farklı çalışma ortamı aynı metne küçük farklarla farklı sayılar verebilirdi. Ayrı bir Python servisine de gerek kalmadı.

| Parça | Sürüm / kaynak | Lisans |
|---|---|---|
| `@huggingface/transformers` (transformers.js) | 4.3.2 (onnxruntime-node 1.30.0) | Apache-2.0 |
| `pg` (PostgreSQL istemcisi) | 8.23.1 | MIT |
| Model dosyası | `Xenova/bge-m3` → `onnx/model.onnx` + `model.onnx_data` (2.162 MiB, fp32) | MIT |

Model `.cache/transformers` altına iner (`.gitignore`'da, depoya girmez). Yalnızca ilk çalıştırmada indirilir.
bge-m3'ün yoğun vektörü = `[CLS]` çıktısı + L2 normalizasyon (`pooling: "cls", normalize: true`).
**Embedding girdisi:** `belge adı + bölüm + metin`. `chunks.text` alanı ise saf kalır (alıntı doğrulama için).

## 2. Migration aracı

![Migration çıktısı](img/08-migration.png)

**Görüntüde neye bakmalı:**
- **`001_init.sql: zaten kurulu (initdb), işaretlendi`:** 001'i ilk açılışta Docker çalıştırmıştı. Araç onu yeniden çalıştırmadan yalnızca kaydetti (taban çizgisi).
- **`002_bge_m3_hnsw.sql: uygulandı`:** Yeni indeks kuruldu.
- **`schema_migrations` tablosu:** Hangi dosyanın ne zaman uygulandığını tutuyor. Dosyanın SHA-256 özeti de saklanıyor; uygulanmış bir dosya sonradan değişirse araç uyarı veriyor.
- **`\di` listesi:** `chunk_embeddings_bge_m3_hnsw` indeksi orada.

**Kural:** 002 ve sonraki migration'lar **idempotent** yazılır (`IF NOT EXISTS`). Boş volume'da Docker hepsini initdb ile de çalıştırır, bu yüzden tekrar zararsız olmalı.

**İndeks neden "ifade indeksi":** `chunk_embeddings.embedding` sütununun boyutu sabit değil; ileride ikinci bir model aynı tabloya farklı boyutla eklenebilir. HNSW sabit boyut ister. Bu yüzden indeks `embedding::vector(1024)` ifadesi üzerinde ve yalnızca `model = 'BAAI/bge-m3'` satırları için kuruldu (kısmi indeks). Sorgu da birebir aynı ifadeyi kullanmalı.

## 3. Yükleme

![Yükleme çıktısı](img/09-yukleme.png)

**Görüntüde neye bakmalı:**
- **İlk satır 315,7 sn:** Sürenin çoğu 2,2 GB'lık modelin indirilmesi. Sonraki belgeler parça başına ~1–1,5 sn (CPU, fp32).
- **`en uzun ... token`:** En uzun parça 482 token (UME eki). 1.500 karakter sınırının bge-m3 tokenizer'ında ≤ ~500 token'a denk geldiği doğrulandı.
- **TOPLAM: 500 parça.**

Betik tekrar çalıştırılabilir: belge `ON CONFLICT` ile güncellenir; parçaları tek transaction'da silinip yeniden yazılır (embedding'ler `ON DELETE CASCADE` ile gider). Hata olursa o belge eski haliyle kalır.

**Doğrulama (SQL, gerçek çıktı):**
```
 belge | parca | vektor | boyut_min | boyut_max | norm_min | norm_max | token_bos
    14 |   500 |    500 |      1024 |      1024 |   1.0000 |   1.0000 |         0
```
Normların hepsi 1 → vektörler normalize. Bu yüzden kosinüs benzerliği iç çarpımla aynı sonucu verir.

## 4. İlk vektör araması

![İlk arama](img/10-ilk-vektor-aramasi.png)

**Görüntüde neye bakmalı (projenin neden metaveri filtresine ihtiyaç duyduğunun kanıtı):**
- 4 sonucun **hepsi "birinci ara rapor"** satırı; kitapçık satırı gelmedi. Model **konuyu** doğru anlıyor.
- Ama **1. sırada eski dönem (2025-26 Bahar) tarihi 08.06.2026** var. Doğru cevap (2026-27 Güz, 2021, YMU401 → **28.12.2026**) 3. sırada.
- Skorlar neredeyse eşit (0,752 / 0,750 / 0,741): Vektör, "hangi dönem / hangi müfredat" farkını ayırt edemiyor; metinler zaten neredeyse aynı.
- **Sonuç:** Yalnızca vektör aramasıyla sistem **eski tarihi** söyleyebilirdi. Gün 4'te arama önce metaveriye göre süzecek: `status='guncel'`, dönem, müfredat, `course_codes`. Parçalamada sütun sütun bölüp `curricula` / `courseCodes` yazmamızın sebebi buydu.
- **Süre:** Soru embedding'i + arama ~80–115 ms (model belleğe yüklendikten sonra).

## 5. HNSW indeksi gerçekten kullanılıyor mu?

`EXPLAIN ANALYZE` ile kontrol edildi:
- 500 satırda planlayıcı **tam taramayı** seçiyor (~1,1 ms). Küçük tabloda tam tarama hem daha ucuz hem **kesin** sonuç veriyor (HNSW yaklaşık arar). Yani bu doğru bir karar.
- Seçenekler kapatılınca (`enable_seqscan/bitmapscan/sort = off`) `Index Scan using chunk_embeddings_bge_m3_hnsw` görülüyor (0,86 ms). Yani indeks geçerli ve kullanılabilir; veri büyüyünce planlayıcı kendisi seçer.
- **Düzeltilen hata:** İlk yazdığım sorgu sıralamayı tabloları birleştirdikten (join) sonra yapıyordu; o biçimde indeks hiç kullanılamaz. Sorgu önce yalnızca `chunk_embeddings` üzerinde en yakın k komşuyu seçecek, sonra metni ekleyecek şekilde yeniden yazıldı (`api/src/retrieval/vectorSearch.ts`).

## 6. Testler

- `npm test`: 15/15 (12 eski + 3 yeni: `passageText`, `toPgVector`, arama sorgusunun indeks ifadesini kullanması).
- Veritabanı ve model gerektiren uçtan uca test henüz otomatik değil; doğrulama yukarıdaki SQL ve arama çıktısıyla yapıldı.

## 7. Yaşanan sorun

Yükleme sırasında Docker Desktop yine `Docker\run\dockerInference` socket hatasıyla kapandı (Rehber 1, bölüm 4'teki sorunun aynısı). Aynı komutla düzeltildi. Kalıcı çözüm (Docker Desktop güncellemesi) ayrı iş olarak bekliyor.
