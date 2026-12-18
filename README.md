# Üniversite Dokümanları İçin RAG Tabanlı Türkçe Soru-Cevap Sistemi

Fırat Üniversitesi (Yazılım Mühendisliği / Mühendislik Fakültesi) yönetmelik, yönerge, akademik takvim ve duyurularına Türkçe soru
soran öğrenciye **kaynağı ve birebir alıntısıyla** cevap veren sistem. Bitirme Projesi I (2026-2027 Güz), Mehmet Açıkgöz.

Sistemin özü: aynı tabloda farklı müfredat/ders için farklı tarih, aynı belgenin eski ve yeni sürümü gibi durumlarda **yanlış kitleye
ya da eski sürüme ait bilgiyi güncel diye vermemek**. Bunun için üç durum vardır:

| Durum | Ne zaman |
|---|---|
| `answered` | Kanıt yeterli; cevap kaynak + doğrulanmış alıntıyla verilir |
| `needs_clarification` | Cevap müfredata / bitirme dersine göre değişiyor; seçenek sunulur (dil modeli çağrılmaz) |
| `no_verified_answer` | Belgelerde yok ya da alıntı/tarih doğrulanamadı; uydurma yapılmaz |

```
Belgeler (14: PDF/HTML) -> ayrıştırma -> parçalama (500 parça) -> bge-m3 gömme -> PostgreSQL + pgvector
Soru -> bağlam çıkarımı -> metaveri/sürüm süzmesi -> hibrit arama (vektör + IDF ağırlıklı tam metin, RRF)
     -> karar (cevap / netleştirme / yok) -> Gemini (ilk 5 pasaj) -> alıntı + tarih/sayı doğrulama -> cevap
```

Ayrıntılı, kodsuz anlatım ve şema: [docs/rehber/00-genel-bakis.md](docs/rehber/00-genel-bakis.md).

## Sonuçlar (50 soruluk dondurulmuş set + 16 soruluk ayrı doğrulama seti)

| Ölçüt | Sonuç | Hedef |
|---|---|---|
| Recall@3 (hibrit + süzme) | %92,3 (36/39) | ≥ %80 |
| Eski sürüm / yanlış kitle sızıntısı (ilk 3) | 0/27 | — |
| Doğru cevap (insan kontrolü, iki koşu) | %94,9 / %92,3; doğrulama seti 13/13 iki kez | ≥ %90 |
| Üç durumlu davranış | 50/50 ve 48/50 | — |

Ölçüm ayrıntısı ve dürüst okuma: [docs/rehber/11-degerlendirme.md](docs/rehber/11-degerlendirme.md). Bilinen sınırlar aşağıda.

## Ekran görüntüleri

Arayüz 18.12.2026'daki canlı denemeden sonra yeniden tasarlandı. Soldaki görüntüler ilk sürüm, sağdakiler güncel sürümdür; sorular
[demo senaryosundaki](docs/demo-senaryosu.md) D1–D6 adımlarıdır.

| | İlk sürüm | Güncel sürüm |
|---|---|---|
| **Cevap** (D1) — kaynak kartı, birebir alıntı, dönem varsayımı | ![İlk sürüm: cevap](docs/rehber/img/41-once-D1.png) | ![Güncel: cevap](docs/rehber/img/44-yeni-D1.png) |
| **Netleştirme** (D3a) — müfredat seçenekleri, dil modeli çağrılmaz | ![İlk sürüm: netleştirme](docs/rehber/img/41-once-D3a.png) | ![Güncel: netleştirme](docs/rehber/img/44-yeni-D3a.png) |
| **Cevap yok** (D5) — belgelerde olmayan soru | ![İlk sürüm: cevap yok](docs/rehber/img/41-once-D5.png) | ![Güncel: cevap yok](docs/rehber/img/44-yeni-D5.png) |
| **İz paneli** — hangi belge neden tutuldu/elendi | ![İlk sürüm: iz](docs/rehber/img/41-once-D1-iz.png) | ![Güncel: iz](docs/rehber/img/44-yeni-D1-iz.png) |
| **Hata** — veritabanı kapalı | ![İlk sürüm: hata](docs/rehber/img/41-once-H-db.png) | ![Güncel: hata](docs/rehber/img/42-sonra-H-db.png) |

Güncel sürümün diğer görünümleri:

| Telefon (375 px) | Koyu tema | "Neler sorabilirim?" paneli |
|---|---|---|
| ![Telefon](docs/rehber/img/45-mobil-D1.png) | ![Koyu tema](docs/rehber/img/46-koyu-D1.png) | ![Kapsam paneli](docs/rehber/img/47-kapsam-K.png) |

Sistemin akışı: [proje haritası](docs/rehber/00-genel-bakis.md) ([şema görüntüsü](docs/rehber/img/30-proje-haritasi-sema.png)).

## Gereksinimler

Windows 11 + PowerShell üzerinde denendi. Node.js ≥ 22.18 (geliştirmede 24.15), Docker Desktop, Python 3.12, internet
(ilk yüklemede gömme modeli ~2,3 GB indirilir), Gemini API anahtarı (ücretsiz katman: https://aistudio.google.com/apikey).

## İlk kurulum (bir kez)

```powershell
cd C:\Users\<kullanıcı>\dev\bitirme-rag
npm install
copy .env.example .env          # .env'i açıp POSTGRES_PASSWORD, DATABASE_URL, LLM_MODEL, LLM_API_KEY değerlerini doldurun
python -m venv .venv
.venv\Scripts\python -m pip install -r ingest\requirements.txt
```

Ham belgeler (`data/raw`) depoda tutulmaz; kaynak listesi `data/sources/documents.json`'dadır. İndirmek için (istekler arası 2 sn):

```powershell
$docs = Get-Content data\sources\documents.json -Raw -Encoding utf8 | ConvertFrom-Json
foreach ($d in $docs) { New-Item -ItemType Directory -Force (Split-Path $d.rawPath) | Out-Null; if (-not (Test-Path $d.rawPath)) { Invoke-WebRequest $d.url -OutFile $d.rawPath -UseBasicParsing; Start-Sleep 2 } }
```

Ardından (Docker Desktop açıkken) ayrıştır, parçala, yükle:

```powershell
npm run db:up
npm run db:migrate
npm run ingest:parse
npm run ingest:chunk
npm run ingest:load
```

## Başlatma (her seferinde, tek komut)

```powershell
npm run baslat
```

Veritabanını açar, sağlıklı olmasını bekler, bekleyen migration'ları uygular, API'yi (`RAG-API`) ve arayüzü (`RAG-WEB`) ayrı
pencerelerde başlatır ve API sağlık kontrolünü bekler. Arayüz: http://localhost:5173 — API: http://localhost:3000/api/v1
(sözleşme: [docs/api-sozlesmesi.md](docs/api-sozlesmesi.md)). Kapatmak: iki pencerede Ctrl+C, sonra `npm run db:down`.

Demo için soru listesi ve beklenen sonuçlar: [docs/demo-senaryosu.md](docs/demo-senaryosu.md).

## Test ve ölçüm komutları

| Komut | Ne yapar |
|---|---|
| `npm test` | API testleri (52; veritabanı açık olmalı) |
| `npm run test:ingest` | Python ayrıştırma/parçalama/değişiklik tespiti testleri (23) |
| `npm run search -- "soru" 5` | Erişim izini gösterir (süzme kararları, sıralar, durum) |
| `npm run eval:mini -- --set data/eval/degerlendirme-seti.json --out ad.json` | Erişim ölçümü (model çağrılmaz) |
| `npm run eval:answer -- --set data/eval/degerlendirme-seti.json --out ad.json --delay-ms 4000` | Yanıt ölçümü (gerçek model, ~44 çağrı) |
| `npm run check:sources` | Kayıtlı 14 belgenin kaynakta değişip değişmediğini denetler ([Rehber 12](docs/rehber/12-degisiklik-tespiti.md)) |

`--out` vermeyi unutmayın: verilmezse eski sonuç dosyasının üzerine yazılır.

## Bilinen sınırlar

- **Şartlı kural (e20):** soru bir şart içeriyorsa ("dönem içinde yapılacaksa") model genel kuralı alıntılayabilir; alıntı belgede
  gerçekten olduğu için doğrulayıcıdan geçer. "Alıntı sorudaki şarta uyuyor mu" denetimi yok.
- **e21:** kurum içi yatay geçiş tarih satırı yerine yönergenin "internet sayfasında ilan edilir" maddesi geliyor.
- **Belge güncelleme elle:** `check:sources` değişikliği bildirir ama yeni sürümü yüklemez; yeni adreste yayımlanan belgeyi yakalamaz.
- **Soru yazımı:** Türkçe karaktersiz yazım külliyattan tamamlanır ("butunleme" → "bütünleme"), ama yazım hatası ("zmn"),
  eş anlamlı ("vize" = ara sınav) ve devam sorusu ("peki 2018 için?") tanınmaz (rehber 10, insansı deneme).
- **Dil modeli:** ücretsiz katman (dakikalık / günlük sınır); aynı soru farklı koşuda biraz farklı cevaplanabilir (bkz. iki koşu).
- **Denenmeyenler:** başka bir bilgisayarda sıfırdan kurulum; arayüz bileşen testi; yalnızca Edge tarayıcısı.

## Klasörler

`api/` Node API (erişim, yanıt, doğrulama, değerlendirme) · `web/` React + Vite arayüz · `ingest/` Python ayrıştırma ve parçalama ·
`db/migrations/` şema · `data/sources/` belge listesi ve kayıtlar · `data/eval/` dondurulmuş soru setleri ve sonuçlar ·
`docs/rehber/` adım adım anlatım (01–12) · `scripts/` başlatma ve ekran görüntüsü betikleri.
