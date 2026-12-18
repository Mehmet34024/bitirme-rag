# Rehber 00 — Proje haritası (genel bakış)

Bu belge projenin tamamını tek yerde, kodsuz anlatır. Ayrıntı için her bölümün sonunda ilgili rehber (01–11) var.

## 1. Proje bir paragrafta

Öğrenci "Ara rapor ne zaman?" gibi bir soru sorar. Sistem Fırat Üniversitesi'nin resmî belgeleri (14 belge: takvimler, yönergeler,
duyurular, SSS) arasından **doğru dönemin, doğru müfredatın, güncel sürümün** pasajını bulur; dil modeline yalnızca o pasajları
verip kısa bir cevap yazdırır; cevaptaki her alıntının ve her tarihin belgede **birebir** geçtiğini programla denetler; cevabı
kaynak kartıyla gösterir. Bilgi eksikse netleştirme sorusu sorar, uygun kaynak yoksa "doğrulanmış cevap yok" der — **tarih uydurmaz**.

Projenin özü: aynı soru (ör. "ara rapor") farklı öğrenci için farklı cevaplıdır ve eski bir duyurudaki tarih bugün geçerli değildir.
Bu yüzden asıl iş "benzer metni bulmak" değil, **doğru kaynağı seçmek ve tarihi doğrulamaktır**.

## 2. Büyük resim (şema)

İki ayrı akış var: **hazırlık** (belgeler bir kez işlenip veritabanına konur) ve **soru anı** (her soruda çalışır).

```mermaid
flowchart TD
  subgraph H["HAZIRLIK (bir kez, elle başlatılır)"]
    A["Resmî sayfalar<br/>14 belge (PDF + HTML)"] --> B["1. Ayrıştırma<br/>metin + tablo + sayfa/bölüm"]
    B --> C["2. Parçalama<br/>madde/satır bazında 500 parça<br/>+ metaveri (dönem, müfredat, ders)"]
    C --> D["3. Gömme (bge-m3)<br/>her parça -> 1024 sayılık vektör"]
    D --> E[("PostgreSQL + pgvector<br/>belgeler, parçalar, vektörler,<br/>tam metin dizini, soru kayıtları")]
  end
  subgraph S["SORU ANI (her soruda)"]
    Q["Arayüz (React)<br/>soru + isteğe bağlı dönem/müfredat/ders"] --> API["API (Node)"]
    API --> P["4. Sorudan bağlam çıkarma<br/>dönem / müfredat / ders"]
    P --> F["5. Süzme<br/>yanlış dönem, eski sürüm,<br/>başka müfredat ELENİR"]
    F --> R["6. Hibrit arama<br/>vektör + anahtar sözcük -> birleşik sıra"]
    R --> K{"7. Üç durum kararı"}
    K -- "bağlam eksik" --> N["Netleştirme sorusu<br/>(model çağrılmaz)"]
    K -- "uygun/yeterli kaynak yok" --> X["Doğrulanmış cevap yok"]
    K -- "yeterli kanıt" --> L["8. Dil modeli (Gemini)<br/>yalnızca ilk 5 pasajı görür"]
    L -- "model: pasajlar yetersiz" --> X
    L -- "cevap + alıntılar" --> V["9. Alıntı doğrulama<br/>alıntı + tarih/sayı pasajda birebir mi?"]
    V -- "geçti" --> OK["Cevap + kaynak kartı"]
    V -- "geçmedi" --> X
  end
  E -.-> F
```

Şemanın görüntüsü (Mermaid desteklemeyen görüntüleyiciler için):

![Proje haritası şeması](img/30-proje-haritasi-sema.png)

Düz metin özeti:

```
HAZIRLIK:  belge -> ayrıştırma -> parçalama + metaveri -> gömme -> veritabanı
SORU ANI:  arayüz -> API -> bağlam çıkar -> süz -> hibrit ara -> karar
              karar = netleştir | cevap yok | model -> (yetersiz: cevap yok) | alıntı doğrula -> cevap / cevap yok
```

Netleştirme ve "kaynak yok" durumlarında dil modeli **hiç çağrılmaz** (hızlı, ücretsiz, uydurma riski sıfır).

## 3. Bir sorunun yolculuğu: "Ara rapor ne zaman?"

Projenin anahtar örneği. 2026-27 Güz'de, 2021 müfredatıyla Bitirme I'i (YMÜ401) alan öğrenci için doğru cevap
**birinci ara rapor 28.12.2026**. Tuzak: aynı takvimde aynı gün (28.12.2026) Bitirme II ve 2018 müfredatı için **kitapçık** teslimi
var; eski dönem takviminde de başka bir ara rapor tarihi (08.06.2026) var.

| Adım | Ne olur | Bu soruda |
|---|---|---|
| Bağlam çıkarma | Sorudan dönem/müfredat/ders aranır; arayüzde seçilen değerler önceliklidir | Soruda yok. Dönem verilmediği için "bugünün dönemi" (2026-2027 Güz) varsayılır ve bu varsayım cevaba yazılır |
| Süzme | Dönemi tutmayan, eskimiş sürüm ve başka müfredat pasajları veritabanı sorgusunda elenir | Eski dönem (08.06.2026) elenir |
| Hibrit arama | Anlam benzerliği + anahtar sözcük listeleri birleştirilir | Kalan ara rapor satırları gelir |
| Karar | En iyi pasaj tek bir kitleye aitse ve ilk 5 pasajın kitleleri farklıysa → netleştirme | "Hangi müfredat?" sorulur, sonra "Hangi ders?" |
| Kullanıcı seçer | 2021 → Bitirme I (YMÜ401) | Artık yalnızca o sütunun pasajları kalır; kitapçık pasajları (YMÜ414 / 2018) girmez |
| Dil modeli | İlk 5 pasaj + kullanıcı bağlamı ile JSON cevap ister; "genel olay sorulduysa her alt türü ayrı alıntıla" kuralı | Birinci ara rapor 28.12.2026 + bütünlemeye kalanların ara raporu 10.01.2027 |
| Alıntı doğrulama | Her alıntı pasajda birebir mi, cevaptaki her tarih/sayı bir alıntıda geçiyor mu? | İkisi de geçer → cevap gösterilir |
| Arayüz | Yeşil cevap kartı + kaynak kartı (belge bağlantısı, bölüm, yayın tarihi, güncel rozeti, alıntı) + "Neden bu kaynak?" izi | Görüntü: `img/26-arayuz-ara-rapor-b.png` |

Örnek "cevap yok" durumu: "Yemekhane saatleri?" → belgelerde yok, benzerlik eşik altında (0,40 < 0,5) → model hiç çağrılmaz.

## 4. Aşamalar ve dosyalar

### 4.1 Belge toplama ve ayrıştırma — Rehber 02
- **Ne:** 14 resmî belgenin ham hâli yerelde saklanır, metne çevrilir. PDF'lerde sayfa numarası, yönergelerde madde başlıkları,
  takvim tablolarında hücre-sütun eşleşmesi korunur.
- **Neden:** Kaynak kartında "hangi sayfa / hangi madde" gösterebilmek ve tablo satırlarını doğru sütuna bağlamak için.
- **Dosyalar:** `data/sources/documents.json` (14 belgenin kimliği: ad, URL, yayın tarihi, tür, dönem, geçerlilik),
  `data/raw/` (ham PDF/HTML, git dışı), `ingest/parse.py` → `data/parsed/` (git dışı, yeniden üretilebilir).
- **Komut:** `npm run ingest:parse`

### 4.2 Parçalama — Rehber 03
- **Ne:** Metin 500 parçaya bölünür. Yönergede bir madde = bir parça (uzunsa fıkra/paragraf sınırından); takvimde bir hücre = bir
  parça. Her parçaya müfredat, ders kodu, hedef kitle eklenir. Metin kaynaktan birebir kesilir, değiştirilmez.
- **Neden:** Model ve doğrulayıcı küçük, anlamı bütün parçalarla çalışır; 28.12 tuzağı burada çözülür (ara rapor ve kitapçık farklı
  ders kodlu parçalara düşer).
- **Dosyalar:** `ingest/chunk.py` → `data/chunks/` (git dışı), `ingest/test_chunk.py` (14 test).
- **Komut:** `npm run ingest:chunk`, `npm run test:ingest`

### 4.3 Gömme (embedding) ve yükleme — Rehber 04, 05
- **Ne:** Her parça (belge adı + bölüm + metin) bge-m3 modeliyle 1024 sayılık bir vektöre çevrilir ve veritabanına yazılır.
  Model bilgisayarda çalışır (internete gitmez, ücretsiz).
- **Neden:** "Anlamca benzer" pasajı bulabilmek için. Soru da aynı modelle vektöre çevrilir.
- **Dosyalar:** `api/src/embedding/bgeM3.ts` (model), `api/src/ingest/load.ts` (yükleme).
- **Komut:** `npm run ingest:load` (~14 dk, CPU)

### 4.4 Veritabanı — Rehber 01, 05, 06
- **Ne:** Docker içinde PostgreSQL 17 + pgvector. 4 tablo: `documents`, `chunks`, `chunk_embeddings`, `query_logs` (soru izi).
  Hızlı vektör araması için HNSW dizini, Türkçe tam metin araması için GIN dizini.
- **Dosyalar:** `docker-compose.yml`, `db/migrations/001_init.sql` (tablolar), `002_bge_m3_hnsw.sql` (vektör dizini),
  `003_chunks_fts.sql` (Türkçe tam metin + İ/ı düzeltmesi), `api/src/db/migrate.ts`, `api/src/db/pool.ts`.
- **Komut:** `npm run db:up`, `npm run db:migrate`

### 4.5 Erişim: bağlam, süzme, hibrit arama, karar — Rehber 06, 07
- **Ne:** Soru gelince (1) dönem/müfredat/ders çıkarılır, (2) belgeler geçerliliğe göre tutulur/elenir (gerekçesiyle),
  (3) vektör ve anahtar sözcük listeleri birleştirilir (RRF), (4) üç durumdan biri seçilir.
- **Neden:** Gün 3 ölçümünde salt vektör araması **eski dönemin tarihini 1. sıraya** koyuyordu. Süzme olmadan sızıntı 18/27,
  süzmeyle 0/27.
- **Dosyalar:** `api/src/retrieval/queryParser.ts` (bağlam), `validity.ts` (geçerlilik), `retrieve.ts` (süzme + arama + karar),
  `vectorSearch.ts`, `keywordSearch.ts` (Gün 3 ham yöntemleri), `searchCli.ts` (terminalden arama),
  `recordSelector.ts` (ilk günlerin 3 kayıtlı pilotu; artık sistemde kullanılmıyor, testleri duruyor).
- **Komut:** `npm run search -- "soru" 5` (`--mode vector|keyword|hybrid|both`, `--no-filter`)

### 4.6 Dil modeli ve alıntı doğrulama — Rehber 08, 09
- **Ne:** Model (Gemini 3.5 Flash-Lite, ücretsiz katman) yalnızca ilk 5 pasajı görür; belge metni "veri" bölümünde verilir, içindeki
  talimatlar yok sayılır (enjeksiyon savunması). Model JSON döner: cevap + alıntılar. Doğrulayıcı alıntıyı pasajda birebir arar ve
  cevaptaki her tarih/sayının bir alıntıda geçtiğini denetler. Geçmeyen cevap gösterilmez.
- **Neden:** Modeller tarih uydurabilir; doğrulama uydurmayı kullanıcıya ulaşmadan yakalar.
- **Dosyalar:** `api/src/answer/llm.ts` (model bağlantısı; sağlayıcı değiştirilebilir), `prompt.ts` (talimatlar), `verify.ts`
  (doğrulama), `ask.ts` (tüm soru akışını yönetir, iz kaydeder). Anahtar `.env` içinde (git dışı).

### 4.7 API ve arayüz — Rehber 09, 10
- **Ne:** API uçları `/ask`, `/search`, `/documents`, `/traces`, `/health` (sözleşme: `docs/api-sozlesmesi.md`). Arayüz sohbet
  akışlı; dönem/müfredat/ders isteğe bağlı seçilir; netleştirmede seçenekler tıklanır; yeşil (cevap) / sarı (netleştirme) /
  gri (cevap yok) / kırmızı (hata) kartlar; "Neden bu kaynak?" paneli.
- **Dosyalar:** `api/src/server.ts`; `web/src/App.tsx`, `api.ts` (API çağrısı + hata eşleme), `labels.ts` (Türkçe etiketler),
  `components/AskForm.tsx` (soru formu), `TurnCard.tsx` (durum kartı), `CitationCard.tsx` (kaynak kartı), `TracePanel.tsx` (iz).
- **Komut:** `npm run api` (http://localhost:3000/api/v1), `npm run web` (http://localhost:5173)

### 4.8 Değerlendirme — Rehber 07, 11
- **Ne:** 50 soruluk dondurulmuş set (cevap 39 / netleştirme 4 / cevap yok 7; tuzaklar dahil). Erişim ve yanıt ayrı ölçülür;
  sonuçlar insan tarafından kontrol edilir.
- **Dosyalar:** `data/eval/degerlendirme-seti.json` (+ `.sha256`, değiştirilmediğinin kanıtı), `mini-set.json` (15 soru),
  `tutarlilik-seti.json`, `ornek-sorular.json`; `api/src/eval/miniEval.ts` (erişim), `answerEval.ts` (yanıt),
  `scripts/tutarlilik.py`; sonuçlar `data/eval/sonuclar/` (insan kontrolü: `gun7-insan-kontrol.md`).
- **Komut:** `npm run eval:mini`, `npm run eval:answer`

### 4.9 Diğer dosyalar
| Dosya | İşi |
|---|---|
| `DEVIR.txt` | Oturumlar arası kararlar ve durum (her oturumda önce okunur) |
| `FIKIRLER.txt` | Uygulanmamış iyileştirme fikirleri (kapsam dışı tutulanlar) |
| `docs/belge-adaylari.md` | Onaylanan 14 belgenin seçim gerekçesi |
| `api/test/*.test.ts` | 50 otomatik test (sahte modelle; gerçek API'ye gitmez) |
| `scripts/pencere-goruntusu.ps1` | Rehber ekran görüntülerini almak için |
| `.env` / `.env.example` | Şifre ve API anahtarı (git dışı) / şablon |

## 5. Ölçülen sonuçlar (Gün 7-8, 50 soru)

| Ölçüt | Sonuç | Hedef |
|---|---|---|
| Recall@3 (doğru pasaj ilk 3'te) — hibrit + süzme | %87,2 (34/39) → IDF sıralama (17.12): %92,3 (36/39) | ≥ %80 **geçti** |
| Kaynak eşleşme (insan kontrolü) | Gün 7: %87,2 (34/39) → Gün 8 (e29): %92,3 (36/39) → IDF sıralama: **%94,9 / %92,3** (iki koşu); ayrı doğrulama seti 11/13 → **13/13** (iki koşu) | ≥ %90 **geçti** |
| Yanlış dönem/kitle sızıntısı (süzmeyle) | 0/27 | 0 |
| Anahtar sözcük baz yöntemi (süzmeyle) | %74,4 | karşılaştırma |
| Tutarlılık (aynı soru 4 kez) | durum 9/10, tarih/sayı 10/10 aynı | — |
| Süre | p50 1,7 sn, p95 10,4 sn | 30 sn sınırı |

## 6. Eksikler ve açık konular

1. **e29 — doğrulayıcı açığı: DÜZELTİLDİ (17.12.2026).** SSS'de soru metni pasajın bölüm başlığındaydı; doğrulayıcı yalnızca gövdeye
   bakıyordu. Artık başlığın son kısmı da doğrulanıyor (Rehber 11 §6).
2. **e20 — yanlış cevap:** "Staj eğitim-öğretim dönemi içinde yapılacaksa haftada en az kaç gün olmalı?" sorusunda doğru kural
   (3 gün, Staj Yön. Md.8(10)) erişimde gelmedi; model genel kuralı ("iş günü sayısı 5") alıntıladı. Alıntı belgede gerçekten var, bu yüzden doğrulayıcıdan geçti → "alıntı sorudaki şarta uyuyor mu"
   denetimi yok.
3. **e21 — erişim kaçırması:** yatay geçiş tarih satırı yerine yönergenin "internet sayfasında ilan edilir" maddesi geliyor
   (soruyu cevaplamayan cevap). e18 IDF sıralamayla DÜZELDİ (Rehber 11 §9).
4. **%90 kaynak hedefi:** sözcük aramasının IDF ağırlıklı yapılmasıyla 50'lik sette %94,9, ayrı doğrulama setinde 13/13 (Rehber 11
   §9; iki koşu). 8 pasaj denendi, fayda yok (§8). "Alıntı sorudaki şarta uyuyor mu" denetimi (e20) yapılmadı.
5. **Belge güncelleme elle:** yeni duyuru çıkınca ayrıştırma-parçalama-yükleme elle çalıştırılıyor. Kayıtlı belgelerin değişip
   değişmediği `npm run check:sources` ile denetlenir (Rehber 12); yeni adreste yayımlanan belge yakalanmaz (otomatik hat: `FIKIRLER.txt`).
6. **Test edilmeyenler:** arayüz bileşen testi yok; 429/504 hataları arayüzde canlı tetiklenmedi; yalnızca Edge'de denendi.
7. **Ücretsiz model sınırı:** Flash-Lite'ın günlük istek sınırı bilinmiyor (değerlendirmede ~80 çağrıda sınıra takılmadı).
8. **git:** henüz commit yok.

## 7. Çalıştırma (kısa)

```powershell
# Pencere 1
cd C:\Users\mehme\dev\bitirme-rag; npm run db:up; npm run api
# Pencere 2
cd C:\Users\mehme\dev\bitirme-rag; npm run web     # tarayıcıda http://localhost:5173
```

## 8. Rehber dizini

| No | Konu |
|---|---|
| 01 | Kurulum, Docker, veritabanı |
| 02 | Belge toplama ve ayrıştırma |
| 03 | Parçalama |
| 04 | Embedding modeli seçimi (bge-m3) |
| 05 | Vektör yükleme ve arama |
| 06 | Anahtar sözcük (tam metin) baz yöntemi |
| 07 | Metaveri süzme, hibrit arama, üç durum |
| 08 | Dil modeli seçimi |
| 09 | Yanıt modülü, alıntı doğrulama, API |
| 10 | Arayüz, hata durumları, API testleri |
| 11 | Değerlendirme (50 soru) |
| 12 | Belge değişiklik tespiti |
