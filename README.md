# Üniversite Dokümanları İçin RAG Tabanlı Türkçe Soru-Cevap Sistemi

[![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-blue.svg)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.18-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17%20%2B%20pgvector-4169E1?logo=postgresql&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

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

**İçindekiler:** [Sonuçlar](#sonuçlar-50-soruluk-dondurulmuş-set--16-soruluk-ayrı-doğrulama-seti) ·
[Ekran görüntüleri](#ekran-görüntüleri) · [Kurulum](#kurulum-sıfırdan-çalışır-hâle-getirme-windows) ·
[Test ve ölçüm](#test-ve-ölçüm-komutları) · [Bilinen sınırlar](#bilinen-sınırlar) · [Klasörler](#klasörler) · [Lisans](#lisans)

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

## Kurulum: sıfırdan çalışır hâle getirme (Windows)

Proje **Windows 10/11 + PowerShell** için hazırlanmıştır (betikler `.ps1`, Python yolu `.venv\Scripts`). macOS/Linux'ta
`npm run baslat` ve `ingest:*` komutları bu hâliyle çalışmaz.

İlk kurulum toplam ~30–40 dakika sürer; bunun çoğu gömme modelinin indirilmesi (~2,3 GB) ve 500 parçanın gömülmesidir (~14 dk,
CPU). Bu yalnızca **bir kez** yapılır; sonraki açılışlar tek komuttur.

### 1. Gerekli programlar

| Program | Sürüm | Not |
|---|---|---|
| [Git](https://git-scm.com/download/win) | güncel | Depoyu indirmek için |
| [Node.js](https://nodejs.org/) | ≥ 22.18 (geliştirmede 24.15) | npm ile birlikte gelir |
| [Python](https://www.python.org/downloads/) | 3.12 | Kurulumda **"Add python.exe to PATH"** kutusunu işaretleyin |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | güncel | Veritabanı (PostgreSQL + pgvector) bunun içinde çalışır |

Kurulumdan sonra **yeni** bir PowerShell penceresi açıp kontrol edin; her biri bir sürüm yazmalı:

```powershell
git --version
node --version
npm --version
python --version
docker --version
```

Docker Desktop'ı açın ve sol altta **Engine running** yazana kadar bekleyin.

### 2. Gemini API anahtarı (ücretsiz)

Sistem cevap üretmek için Google Gemini'nin ücretsiz katmanını kullanır.

1. https://aistudio.google.com/apikey adresini açın, Google hesabınızla girin.
2. **Create API key** düğmesine basın, çıkan anahtarı kopyalayın.
3. Anahtarı kimseyle paylaşmayın ve depoya koymayın; yalnızca 4. adımdaki `.env` dosyasına yazılır.

Ücretsiz katmanda sorular Google tarafından ürün geliştirmede kullanılabilir: kişisel bilgi içeren soru sormayın.

### 3. Depoyu indirme ve bağımlılıklar

```powershell
mkdir C:\dev
cd C:\dev
git clone https://github.com/Mehmet34024/bitirme-rag.git
cd bitirme-rag
npm install
python -m venv .venv
.venv\Scripts\python -m pip install -r ingest\requirements.txt
```

Bundan sonraki **tüm komutlar** `bitirme-rag` klasörünün içinde çalıştırılır.

### 4. Ayar dosyası (.env)

```powershell
copy .env.example .env
notepad .env
```

Açılan dosyada şu satırları değiştirip kaydedin (diğerlerine dokunmayın):

| Satır | Ne yazılır |
|---|---|
| `POSTGRES_PASSWORD=` | Kendi seçtiğiniz bir şifre (yalnız harf ve rakam), ör. `rag2026sifre` |
| `DATABASE_URL=` | Aynı şifre `degistir` yerine: `postgres://rag:rag2026sifre@localhost:5432/rag` |
| `LLM_API_KEY=` | 2. adımda kopyaladığınız anahtar (boşluk ve tırnak olmadan) |

`LLM_MODEL=gemini-3.5-flash-lite` hazır gelir. Şifre iki satırda **aynı** olmalıdır.

### 5. Belgeleri indirme (~1 dk)

Belgeler depoda tutulmaz; listesi `data/sources/documents.json`'dadır. Okulun sitesinden indirmek için (istekler arası 2 sn beklenir):

```powershell
$docs = Get-Content data\sources\documents.json -Raw -Encoding utf8 | ConvertFrom-Json
foreach ($d in $docs) { New-Item -ItemType Directory -Force (Split-Path $d.rawPath) | Out-Null; if (-not (Test-Path $d.rawPath)) { Invoke-WebRequest $d.url -OutFile $d.rawPath -UseBasicParsing; Start-Sleep 2 } }
```

Sonunda `data\raw` altında 14 dosya olmalı: `(Get-ChildItem data\raw -Recurse -File).Count` → `14`.

### 6. Belgeleri işleme

```powershell
npm run ingest:parse      # PDF/HTML -> metin (data\parsed)
npm run ingest:chunk      # metin -> parçalar; son satır "TOPLAM: 500 parça" olmalı
npm run test:ingest       # 23 test, sonda "OK"
```

### 7. Veritabanı ve yükleme (Docker Desktop açık olmalı)

```powershell
npm run db:up             # veritabanı konteynerini açar (ilk seferde imaj iner)
npm run db:migrate        # şemayı günceller
npm run ingest:load       # gömme modeli iner (~2,3 GB, bir kez) ve 500 parça yüklenir (~14 dk)
```

`ingest:load` sırasında uzun süre yeni satır çıkmaması normaldir (model indiriliyor). Yarıda kalırsa aynı komut yeniden
çalıştırılabilir.

### 8. Çalıştırma (her seferinde, tek komut)

```powershell
npm run baslat
```

Veritabanını açar, sağlıklı olmasını bekler, bekleyen migration'ları uygular, API'yi (`RAG-API`) ve arayüzü (`RAG-WEB`) ayrı
pencerelerde başlatır ve API sağlık kontrolünü bekler. Tarayıcıda **http://localhost:5173** adresini açın.
API: http://localhost:3000/api/v1 (sözleşme: [docs/api-sozlesmesi.md](docs/api-sozlesmesi.md)).

Kapatmak: `RAG-API` ve `RAG-WEB` pencerelerinde Ctrl+C, sonra `npm run db:down` (veriler korunur).

### 9. Çalıştığını doğrulama

1. http://localhost:3000/api/v1/health → `"status":"ok"`, `"db":"ok"`, `"llm":"ok"` görünmeli.
2. Arayüzde **"Ara rapor ne zaman?"** yazın → müfredat sorulur → **2021** → ders sorulur → **Bitirme Projesi I (YMÜ401)** →
   cevap **28.12.2026** (bütünlemeye kalanlar için 10.01.2027), altında kaynak kartı ve "doğrulandı" işareti.
   Diğer örnek sorular ve beklenen sonuçlar: [docs/demo-senaryosu.md](docs/demo-senaryosu.md).
3. **"Yemekhane menüsünde bu hafta ne var?"** → "doğrulanmış cevap yok" (belgelerde olmadığı için, doğru davranış).
4. İsteğe bağlı: `npm test` → 60 test, `fail 0` (1 test ham belge önbelleğine göre atlanabilir).

### Sorun giderme

| Belirti | Çözüm |
|---|---|
| `npm.ps1 cannot be loaded because running scripts is disabled` | PowerShell'de bir kez: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (sonra pencereyi yeniden açın) |
| `python` yazınca Microsoft Store açılıyor | Python 3.12'yi python.org'dan "Add to PATH" işaretli kurun, yeni pencere açın |
| `db:up`: Docker'a bağlanamıyor | Docker Desktop açık ve "Engine running" olmalı. Açılmıyorsa tamamen kapatıp (sistem tepsisinden Quit) yeniden açın. **"Reset to factory defaults" kullanmayın** (veritabanı silinir) |
| `db:up`: `port is already allocated` (5432) | Bilgisayarda başka PostgreSQL çalışıyor: `.env`'de `POSTGRES_PORT=5433` yapın ve `DATABASE_URL`'deki `5432`'yi de `5433` yapın |
| `password authentication failed` | `.env`'deki iki şifre farklı. Düzeltin; veritabanı **ilk** şifreyle oluşturulduysa `docker compose down -v` (veritabanını siler) ve 7. adımı tekrarlayın |
| Arayüzde "API'ye ulaşılamadı" | `RAG-API` penceresindeki hatayı okuyun; genellikle Docker kapalıdır |
| Her soruya "doğrulanmış cevap yok" / sağlıkta `"llm":"unconfigured"` | `LLM_API_KEY` boş ya da yanlış; `.env`'i düzeltip `npm run baslat` |
| `429` / "çok fazla istek" | Gemini ücretsiz katman sınırı; arayüzdeki geri sayım bitince tekrar sorun |
| Port 3000 veya 5173 dolu | Açık kalan eski `RAG-API` / `RAG-WEB` pencerelerini kapatın |

Demo için soru listesi ve beklenen sonuçlar: [docs/demo-senaryosu.md](docs/demo-senaryosu.md).

## Test ve ölçüm komutları

| Komut | Ne yapar |
|---|---|
| `npm test` | API testleri (60; veritabanı açık olmalı) |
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
- **Denenmeyenler:** macOS/Linux; arayüz bileşen testi; yalnızca Edge tarayıcısı.

## Klasörler

`api/` Node API (erişim, yanıt, doğrulama, değerlendirme) · `web/` React + Vite arayüz · `ingest/` Python ayrıştırma ve parçalama ·
`db/migrations/` şema · `data/sources/` belge listesi ve kayıtlar · `data/eval/` dondurulmuş soru setleri ve sonuçlar ·
`docs/rehber/` adım adım anlatım (00–12) · `docs/FIKIRLER.txt` Bitirme II için fikir havuzu ·
`scripts/` başlatma ve ekran görüntüsü betikleri.

## Lisans

[MIT](LICENSE) © 2026 Mehmet Açıkgöz. Belgeler (`data/`) Fırat Üniversitesi'nin herkese açık sayfalarından indirilir ve
kurumun kendi koşullarına tabidir; depoda belge dosyalarının kendisi yoktur, yalnızca adresleri, kayıtları ve ölçüm
sonuçlarındaki kısa alıntılar bulunur.
