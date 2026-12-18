# Rehber 7 — Metaveri/geçerlilik filtresi, hibrit erişim, üç durum (Gün 4)

```powershell
npm run search -- "Ara rapor ne zaman?"                         # hibrit + filtre (varsayılan), k=3
npm run search -- "soru" 3 --mode vector                        # aynı akış, yalnızca vektör listesi
npm run search -- "soru" 3 --mode hybrid --no-filter            # filtre kapalı (karşılaştırma için)
npm run search -- "soru" 3 --today 2026-12-16                   # "bugün"ü sabitle
npm run search -- "soru" 4 --mode both                          # Gün 3 ham karşılaştırması (değişmedi)
npm run eval:mini                                               # 15 soruluk mini set ölçümü
```

**Neden var:** Gün 3'te iki yöntem de dönemi ayırt edemedi: "2021 Bitirme I birinci ara rapor" sorusunda vektör araması
eski dönemin 08.06.2026 tarihini 1. sıraya koydu. Öneri formu (kapsam 4) "önce metaveri filtresi, sonra anlamsal arama" diyor.

## 1. Akış

| Adım | Dosya | Ne yapar |
|---|---|---|
| 1. Bağlam çıkarımı | `api/src/retrieval/queryParser.ts` | Sorudan yıl (`2025-2026`, `2025/26`), dönem (güz/bahar/yaz dönemi), müfredat (`2021 müfredatı`), bitirme dersi (`Bitirme I/II`, `YMÜ401/414`). İstemcinin `context`'i bunu ezer. |
| 2. Kapsam | `validity.ts` → `resolveScope` | Dönem verilmediyse **bugünün dönemi** varsayılır ve `assumptions`'a yazılır. |
| 3. Belge kararı | `validity.ts` → `decideDocuments` | 14 belgenin her biri için tutuldu/elendi + **neden** (iz). |
| 4. Pasaj filtresi | `retrieve.ts` (SQL `WHERE`) | Müfredat (pasajda yoksa belgeden devralınır), bitirme dersi. Filtre SQL'de: k sonuç hep uygun pasajlardan gelir. |
| 5. Sıralama | `retrieve.ts` | Vektör (kosinüs) ve FTS listeleri (her biri 20 aday) **RRF** ile birleşir: `1/(60+sıra_vektör) + 1/(60+sıra_anahtar)`. |
| 6. Karar | `retrieve.ts` | Aday yok → `no_matching_source`; en iyi kosinüs < eşik → `insufficient_evidence`; ilk sıralar kitleye göre ayrışıyorsa → `needs_clarification`; yoksa `answered`. |

**Neden RRF:** Kosinüs (0,4–0,8) ve `ts_rank` (0,01–0,1) farklı ölçekte; puanları toplamak birini ezer. RRF yalnızca sıraları kullanır,
ayar gerektiren tek sabiti (60) literatürdeki varsayılandır.

## 2. Geçerlilik kuralları

| Belge türü | Kural |
|---|---|
| Dönemlik (yıl dolu) | Yıl/dönem kapsamla eşleşmeli. Takvimi bitmiş ama dönem eşleşiyorsa tutulur, izde "takvimi X'te bitti" yazar (ara sınav programı). |
| Dönemlik, **eski** | Aynı tür + yıl + dönemde güncel sürüm varsa **her zaman elenir** (akademik takvim v1 → v2). Yoksa yalnızca dönem açıkça sorulunca tutulur. |
| Dönemsiz (mevzuat, SSS) | Yalnızca güncel ve bugün yürürlükte olan. Eski staj yönergesi elenir. |
| `validUntil = null` + dönemlik | **"Bugünün dönemi"ni belirlemede kullanılmaz** (Gün 2 notundaki açık kapatıldı); dönemi açıkça sorulursa tutulur ve izde uyarı yazar. |

![Hibrit arama ve belge kararları](img/15-hibrit-ara-rapor.png)

**Görüntüde neye bakmalı:**
- **Kapsam satırı:** soru dönem içermiyor → `2026-2027 Güz (varsayılan)`; altında varsayım cümlesi (API cevabında `assumptions`).
- **Belgeler (+/−):** `fu-akademik-takvim-2026-27-ilk` → "eski sürüm; yerine geçen: …-2026-27"; bahar duyurusu → "farklı akademik yıl".
- **DURUM: needs_clarification:** ilk sıralarda 2018 (#18) ve 2021 (#19) pasajları var → "Hangi müfredata tabisiniz?".
- **Satır sonundaki `<- vektör 1 (0.586), anahtar -`:** pasajın iki listedeki sırası; RRF puanı bunlardan hesaplanır.

## 3. Mini set ölçümü (15 soru, bugün = 2026-12-16)

`data/eval/mini-set.json`: her soruda beklenen pasaj **belge id + birebir metin parçası** ile tanımlı (yeniden parçalamada id değişse de
geçerli); betik önce her altın pasajın veritabanında olduğunu doğrular. `forbidden`: ilk 3'te çıkmaması gereken eski sürüm / başka kitle.

| Yapılandırma | Recall@3 | Sızıntı (ilk 3'te yasaklı) | Ort. süre |
|---|---|---|---|
| Vektör (filtresiz, Gün 3) | 10/11 = %90,9 | 3/6 | 87 ms |
| Anahtar sözcük (filtresiz, Gün 3) | 10/11 = %90,9 | 3/6 | 88 ms |
| Vektör + filtre | 11/11 = %100 | 0/6 | 86 ms |
| Anahtar sözcük + filtre | 10/11 = %90,9 | 0/6 | 84 ms |
| **Hibrit + filtre** | **11/11 = %100** | **0/6** | 89 ms |

![Mini set ölçümü](img/16-mini-set-olcum.png)

**Okuma:**
- Recall@3 tek başına yanıltıcı: filtresiz yöntemler de %91 buluyor, ama 6 tuzak sorunun **3'ünde eski/yanlış kitle pasajını da** ilk 3'e
  koyuyor (ör. m08'de eski staj yönergesi, m07'de akademik takvim v1). Projenin özü bu ikinci sütun.
- Anahtar sözcük + filtre m08'i ("kaç iş günü") kaçırıyor: kök bulucu `işgünüdür` ↔ `iş günü` eşleştiremiyor. Hibritte vektör telafi ediyor.
- Süre: sorgu başına ~82–90 ms (model önceden yüklü; filtre sorgusu ek maliyet getirmedi).
- Tekrarlanabilirlik: ölçüm iki kez çalıştırıldı (Docker yeniden başlatma öncesi/sonrası); Recall, sızıntı ve kosinüsler birebir aynı.
- **Ham dosya notu (17.12.2026):** özgün `gun4-mini.json`, doğrulama seti ölçülürken `--out` verilmediği için yanlışlıkla üzerine
  yazıldı (hata Claude'un). Mini set bugünkü veritabanıyla yeniden ölçüldü → `gun4-mini-yeniden.json`: beş yapılandırmanın Recall@3 ve
  sızıntı değerleri yukarıdaki tabloyla **birebir aynı**; yalnızca süreler 1-7 ms oynadı (hibrit 86 ms).
- Gün 4 kontrol noktası (Recall@3 ≥ %70): **geçti**. 15 soru küçük bir örneklem; asıl ölçüm Gün 7-8'deki 40-50 soruluk sette.

## 4. Kanıt eşiği (açık konu)

| Soru | En iyi kosinüs | Beklenen |
|---|---|---|
| m14 Yemekhane menüsü | 0,401 | doğrulanmış cevap yok |
| m15 Erasmus başvuruları | 0,551 | doğrulanmış cevap yok |
| m03 Ara rapor ne zaman? | 0,586 | netleştirme |
| m11 NTP ara sınavı | 0,598 | cevap |
| diğer cevaplanabilir | 0,687–0,815 | cevap |

Eşik 0,500'de davranış doğruluğu 13/15; 0,575'te 14/15 ama 0,551 ile 0,586 arasındaki 0,035'lik fark 15 soruya göre ayarlamak
(aşırı uyum) olur. **Karar: eşik 0,5 kaldı** — yalnızca açıkça konu dışı soruları keser. "Konuyla ilgili ama belgede cevabı yok"
türü (m15 Erasmus, m04 Bitirme II'de birinci ara rapor) Gün 5'te dil modeli + alıntı doğrulama adımında yakalanacak; eşik Gün 7-8'de
büyük setle yeniden ölçülecek.

## 5. Testler

`npm test`: 31 test (9 yeni: `api/test/retrieval.test.ts` — bağlam çıkarımı, belirsiz ifadelerin bağlam üretmemesi, kapsam/sürüm
kuralları, `validUntil=null` kuralı, netleştirme kuralı, filtre SQL'i). Uçtan uca davranış `npm run eval:mini` ile ölçülür.

## PowerShell notu (düzeltilen hata)

Windows PowerShell 5.1, `npm.cmd`'ye argüman geçirirken tırnakları düşürüyor: `npm run search -- "Ara rapor ne zaman?" 3`
CLI'ya `Ara`, `rapor`, `ne`, `zaman?`, `3` diye ayrı ayrı ulaşıyordu → `k = "rapor"` → SQL'de `LIMIT NaN` (`22P02`).
Bash'te görünmüyordu. Düzeltme (`searchCli.ts`): sondaki sayı `k`, kalan sözcükler birleştirilip soru; `k` 1–20 dışındaysa kullanım hatası.

## Bilinen sınırlar

- Bağlam çıkarımı kural tabanlı: "geçen dönem", "bu bahar" gibi göreli ifadeler tanınmıyor.
- Netleştirme ilk 5 sonucun kitleye göre ayrışmasına bakar; en iyi pasaj genelse (müfredattan bağımsız) soru sorulmaz.
- Filtreli k-NN şu an tam tarama (500 satır, kesin). Külliyat büyürse pgvector `hnsw.iterative_scan` değerlendirilmeli.
- `query_logs`'a iz yazımı API uç noktasıyla birlikte (Gün 5).
