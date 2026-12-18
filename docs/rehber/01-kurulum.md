# Rehber 1 — Ortam kurulumu (Gün 1–2)

Bu rehber projeyi sıfırdan kurarken yapılan her adımı sırasıyla anlatır: **ne yaptık, nereden yaptık, neden yaptık, nasıl doğruladık**.
Komutlar PowerShell'de çalıştırılır (proje klasörü: `C:\Users\mehme\dev\bitirme-rag`). Çıktılar gerçek çalıştırmalardan alınmıştır.

> Ekran görüntüleri `img/` klasöründe (15.12.2026'da alındı).

---

## 0. Büyük resim: hangi parça ne işe yarıyor?

```
Fırat Üni. siteleri ──(indir, önbelleğe al)──> data/raw/        (ham HTML/PDF)
data/raw ──(Python: ingest/)──> metin + sayfa/bölüm bilgisi ──> PostgreSQL (Docker içinde)
PostgreSQL + pgvector ──(Node.js API: api/)──> soru-cevap ──> React arayüz
```

| Parça | Ne işe yarar | Neden bu |
|---|---|---|
| Docker | PostgreSQL'i bilgisayara kurmadan, "kutu" (konteyner) içinde çalıştırır | Herkeste aynı sürüm; tek komutla kurulur/silinir; hocanın bilgisayarında da aynen çalışır |
| PostgreSQL 17 + pgvector | Belgeleri, parçaları ve vektörleri (embedding) saklar, benzerlik araması yapar | Öneri formunda onaylı teknoloji |
| Python (venv) | PDF/HTML'den metin çıkarma (ingestion) | Tablo çıkarabilen en olgun PDF kütüphaneleri Python'da |
| Node.js + TypeScript | REST API ve cevap mantığı | Öneri formunda onaylı teknoloji |

---

## 1. Önkoşulların kontrolü

**Nereden:** Başlat menüsü → "Windows PowerShell".

```powershell
node --version      # v24.15.0
npm --version       # 11.12.1
git --version       # git version 2.56.0
python --version    # Python 3.12.10
docker --version    # Docker 29.5.2
docker compose version   # v5.1.4
```

**Neden:** Bir aracın kurulu olduğunu varsaymak yerine önce sürümünü görürüz. Rapora da bu sürümler yazılır.

---

## 2. Proje klasörü (OneDrive dışında)

```powershell
mkdir C:\Users\mehme\dev\bitirme-rag
cd C:\Users\mehme\dev\bitirme-rag
git init -b main
```

**Neden OneDrive dışında:** OneDrive, `node_modules` ve veritabanı gibi binlerce küçük dosyayı senkronlamaya çalışır; hem yavaşlar hem dosya kilitleme hatası verir.
**Neden git init ama commit yok:** Değişiklik geçmişi yerelde tutulur; commit ve GitHub'a yükleme senin "yap" demenle olur.

---

## 3. Gizli bilgiler: `.env` ve `.env.example`

- `.env.example` → depoya girer, **sahte** değerler içerir (`POSTGRES_PASSWORD=degistir`). Başkası projeyi indirince neyi doldurması gerektiğini görür.
- `.env` → yalnızca bu bilgisayarda; gerçek şifre burada. `.gitignore` içinde olduğu için git'e asla girmez.

```powershell
copy .env.example .env     # sonra .env içindeki şifreyi değiştir
git check-ignore .env      # çıktı ".env" ise dosya git'ten gizli demektir
```

**Neden:** Şifre/API anahtarı koda yazılırsa GitHub'a yüklendiği an herkese açılır (Kota kuralı 16).

---

## 4. Docker Desktop'ı açmak

**Nereden:** Başlat menüsü → "Docker Desktop". Sol altta motor durumu yeşil ("Engine running") olana kadar bekle.

![Docker Desktop açılış](img/01-docker-acilis.png)

**Görüntüde neye bakmalı:**
- **Sol alt köşe, "Engine running" (yeşil):** Docker motoru çalışıyor. Bu yazı yoksa `docker` komutları "cannot connect" hatası verir.
- **Sol menü, Containers:** Açılış ekranı burası; konteynerlerin listesi.
- **Alt çubuk (RAM / CPU / Disk):** Docker'ın bilgisayardan aldığı kaynak. Bizim tek konteynerimiz ~32 MB bellek kullanıyor, yani çok hafif.

**Doğrulama (PowerShell):**
```powershell
docker info --format "{{.ServerVersion}}"    # 29.5.2 -> motor çalışıyor
```

### Yaşadığımız sorun ve çözümü
Docker açılışta çöküyordu: `...\Docker\run\dockerInference: The file cannot be accessed`, ardından `docker-secrets-engine\engine.sock`.
**Neden:** Önceki bir kapanıştan kalan eski "socket" dosyalarını (Windows'ta özel bağlantı dosyaları) Docker silemiyordu.
**Çözüm:** Docker Desktop tamamen kapatıldı (görev çubuğu simgesinden "Quit"), hata mesajında adı geçen kalıntı dosyalar silindi ve
Docker yeniden açıldı; silme işlemi yönetici olmayan kendi PowerShell'inde yapıldı.
**Kullanma:** "Reset to factory defaults" — tüm konteyner ve verileri siler.

---

## 5. Veritabanını tanımlamak: `docker-compose.yml`

Bu dosya "hangi kutu, hangi ayarlarla çalışsın" tarifidir:

```yaml
services:
  db:
    image: pgvector/pgvector:pg17          # PostgreSQL 17 + pgvector hazır imajı
    container_name: bitirme-rag-db
    environment:                           # değerler .env'den gelir; yoksa hata verir (:?)
      POSTGRES_USER: ${POSTGRES_USER:?...}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?...}
      POSTGRES_DB: ${POSTGRES_DB:?...}
    ports:
      - "${POSTGRES_PORT:-5432}:5432"      # bilgisayardaki 5432 -> kutudaki 5432
    volumes:
      - pgdata:/var/lib/postgresql/data    # veriler kutu silinse de kalır
      - ./db/migrations:/docker-entrypoint-initdb.d:ro   # ilk açılışta tablo kurulum SQL'i çalışır
    healthcheck:                           # "veritabanı hazır mı?" otomatik kontrolü
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
```

**Neden `image: pgvector/pgvector:pg17`:** Düz PostgreSQL'de vektör araması yok; pgvector eklentisi kurulu gelen resmi imajı kullanıyoruz.
**Neden volume:** Konteyner silinip yeniden kurulsa bile belgeler kaybolmaz.

---

## 6. Veritabanını başlatmak

```powershell
npm run db:up        # = docker compose up -d db
docker compose ps
```
Gerçek çıktı:
```
NAME             IMAGE                    STATUS                  PORTS
bitirme-rag-db   pgvector/pgvector:pg17   Up 16 hours (healthy)   0.0.0.0:5432->5432/tcp
```
`(healthy)` = healthcheck başarılı, veritabanı bağlantı kabul ediyor.

**Docker Desktop'ta nerede görünür:** Sol menü → **Containers** → `bitirme-rag-db` satırı (yeşil nokta = çalışıyor). Satıra tıklayınca **Logs** sekmesinde açılış kayıtları görünür.

![Containers listesi](img/02-docker-containers.png)

**Görüntüde neye bakmalı:**
- **`bitirme-rag` satırı:** Compose projesinin adı (klasör adından gelir). Altındaki girintili satırlar bu projenin konteynerleri.
- **`db` satırı:** `docker-compose.yml`'deki `services: db`. Yeşil nokta = çalışıyor.
- **Image `pgvector/pgvector:pg17`:** Compose dosyasında yazdığımız imaj.
- **Port(s) `5432:5432`:** Soldaki bilgisayarın portu, sağdaki kutunun içindeki port. API'miz `localhost:5432`'ye bağlanacak.
- **Actions, kare (Stop) ve çöp kutusu (Delete):** Delete konteyneri siler ama volume'daki veri kalır. Yine de terminalden `npm run db:up` / `docker compose down` kullanmak tercih edilir: ne yaptığımız komut olarak kayıtta kalır.

![Konteyner logları](img/03-docker-logs.png)

**Görüntüde neye bakmalı (konteynere tıklayınca açılan Logs sekmesi, aşağıdan yukarı okunur):**
- **`CREATE INDEX` ... `server stopped` ... `PostgreSQL init process complete`:** İlk açılışta `db/migrations/001_init.sql` çalıştı, ardından geçici sunucu kapatıldı. Bu "initdb" aşamasıdır ve yalnızca volume boşken bir kez olur.
- **`starting PostgreSQL 17.12`:** Asıl sunucu açılıyor; sürüm burada da doğrulanıyor.
- **`listening on IPv4 address "0.0.0.0", port 5432`:** Dışarıdan bağlantı bekliyor.
- **`database system is ready to accept connections`:** Bu satır görüldüyse veritabanı hazırdır (healthcheck'in `healthy` demesinin karşılığı).
- **En alttaki `FATAL: role "postgres" does not exist` ve `syntax error at or near "dt"`:** Bunlar hata değil, denemelerimizin izi. Önce varsayılan `postgres` kullanıcısıyla bağlanmayı denedik; bizim kullanıcımız ise `rag`. Sonra da `\dt` komutu terminalde ters eğik çizgisi kaybolup `dt` olarak gitti. Logların faydası bu: her denemenin ne olduğunu sonradan görebiliyoruz.
- **Üst sekmeler (Inspect, Exec, Files, Stats):** Exec, kutunun içinde terminal açar. Bizim `docker exec ... psql` komutumuzun görsel karşılığıdır.

---

## 7. Tablo şeması: `db/migrations/001_init.sql`

Dört tablo:

| Tablo | Ne tutar |
|---|---|
| `documents` | Her belge: başlık, URL, tür (takvim/yönerge…), dönem, müfredat, **güncel/eski**, geçerlilik tarihleri |
| `chunks` | Belgenin parçaları: metin, bölüm başlığı, sayfa no, ders kodları |
| `chunk_embeddings` | Her parçanın vektörü (model adına göre ayrı satır) |
| `query_logs` | Sorulan soru, sonuç durumu, iz (trace), süre |

**Neden `status` ve `valid_from/valid_until`:** Eski dönem duyurusu güncel soruya cevap olmasın diye. Projenin ana farkı bu.

**Doğrulama:**
```powershell
docker exec bitirme-rag-db psql -U rag -d rag -c "\dt"
```
```
 public | chunk_embeddings | table | rag
 public | chunks           | table | rag
 public | documents        | table | rag
 public | query_logs       | table | rag
```
```powershell
docker exec bitirme-rag-db psql -U rag -d rag -c "select extname, extversion from pg_extension;"
```
```
 plpgsql | 1.0
 vector  | 1.0.0
```
**Not:** `psql` bilgisayara kurulmadı; `docker exec` ile kutunun içindeki psql kullanılıyor.

---

## 8. Node.js tarafı ve testler

```powershell
npm test
```
```
ℹ tests 12
ℹ pass 12
ℹ fail 0
```
**Neden test:** `recordSelector.ts` "hangi takvim kaydı bu soruya uyar" kararını veriyor. Tuzak soru (2021 YMU414'te 28.12.2026 kitapçık tarihidir, ara rapor değil) gibi durumlar testle sabitlendi; ileride kod değişince bozulursa hemen görürüz.

---

## 9. Python sanal ortamı (venv) — Gün 2

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r ingest\requirements.txt
.venv\Scripts\python -m pip list
```
`ingest/requirements.txt`:
```
pdfplumber==0.11.11
beautifulsoup4==4.15.0
lxml==6.2.1
```
Kurulumla gelen bağımlılıklar: `pdfminer.six 20260107`, `pypdfium2 5.15.2`.

**Neden venv:** Paketler yalnızca bu projeye kurulur; bilgisayardaki diğer Python projeleri etkilenmez. `.venv` `.gitignore`'da; başkası `requirements.txt` ile aynısını kurar.
**Neden sürüm sabit (`==`):** Bir ay sonra yeni sürüm çıkınca sonuçlar değişmesin; raporda hangi sürümle ölçtüğümüz belli olsun.

| Kütüphane | Görevi | Neden seçildi |
|---|---|---|
| pdfplumber (MIT) | PDF'ten sayfa sayfa metin ve **tablo** çıkarma | Takvim tablolarında satır–tarih eşleşmesini koruyor |
| beautifulsoup4 + lxml | HTML'den metin çıkarma | Standart, hızlı, MIT/BSD |
| (seçilmeyen) PyMuPDF | — | AGPL-3.0 lisansı yükümlülük getirir |
| (seçilmeyen) docling | — | Derin öğrenme modelleri indirir; 14 belge için ağır |

---

## 10. pdfplumber denemesi: neden düz metin yetmedi?

`pdftotext -layout` ile 2026-27 akademik takvimin yatay geçiş tablosunda **satır adları ile tarihler karışıyordu**.
pdfplumber'ın `extract_tables()` fonksiyonu tabloyu hücre hücre okuduğu için eşleşme doğru çıktı:

```
Başvuru dönemi | 31 Temmuz 2026 (Cuma) | 17 Ağustos 2026 (P.tesi) | 08 Ocak 2027 (Cuma) | 11 Ocak 2027 (P.tesi)
```

Bulunan ve ayrıştırıcıda düzeltilecek sorunlar:
1. Eski sürümde birleşik hücreler → boş sütunlar (atılacak).
2. Dikey yazılmış grup başlıkları ters ve harf harf geliyor: `İ Z E K R E M` = MERKEZİ (eşleme tablosuyla düzeltilecek).
3. Resmî tatiller sayfasında bazı satır adları tabloda boş → o sayfa düz metin olarak alınacak.
4. 06.11.2026 sürümünde büyük `I` harfi `İ` çıkıyor (`FİRAT`, `YİLİ`). pdfplumber'da da aynı → sorun PDF'in kendi yazı tipi tablosunda, araçta değil.
