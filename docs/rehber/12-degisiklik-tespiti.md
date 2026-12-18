# Rehber 12 — Belge değişiklik tespiti (18.12.2026)

```powershell
npm run check:sources
```

## Ne yapar?

Sistemin kullandığı 14 belgenin kaynak adresini sırayla yoklar ve her biri için **aynı / değişti / erişilemedi** der.
Sonuç konsola ve `data/sources/degisiklik-raporu.json` dosyasına yazılır. **Hiçbir şeyi güncellemez**: veritabanı, `data/raw`
ve `data/parsed` aynı kalır. "Değişti" çıkarsa yeni sürüm elle incelenip yüklenir (`ingest:parse` → `ingest:chunk` → `ingest:load`).
Tam otomatik güncelleme hattı Bitirme II işidir (`docs/FIKIRLER.txt`).

**Neden:** yeni takvim ya da yönerge yayımlandığında eski kaydın sistemde sessizce kalmasını önlemek. Projenin özü "eski sürümü
güncel diye vermemek"; bu araç bunun belge toplama tarafındaki uyarı adımı.

## Nasıl karar verir?

| Durum | Ne yapılır | Sonuç |
|---|---|---|
| Sunucu "değişmedi" der (304) | Dosya indirilmez | aynı |
| PDF, ham dosya aynı | Ayrıştırılmaz | aynı |
| PDF, ham dosya farklı, metin aynı | `ingest/parse.py` ile ayrıştırılır | aynı ("yalnız biçim/üstveri") |
| Ayrıştırılmış metin farklı | — | **değişti** |
| Ağ / HTTP hatası, ayrıştırılamayan içerik | Eski kayıt kalır | erişilemedi |

- **Metin karşılaştırması:** HTML sayfalarında her açılışta değişebilen parçalar (menü, sayaç) sahte uyarı üretmesin diye karşılaştırma
  ham sayfa üzerinden değil, sistemin kullandığı ayrıştırıcının çıkardığı metin üzerinden yapılır (taban: `data/parsed`).
- **Koşullu istek:** önceki yoklamadan kalan `ETag` / `Last-Modified` (`data/sources/kaynak-durumu.json`) gönderilir. Ana site ve
  mühendislik fakültesi PDF'leri bunu destekliyor; bölüm sitesinin duyuru sayfaları desteklemiyor (her seferinde indirilir, metni karşılaştırılır).
- **Siteye saygı:** istekler arası 2 sn; tanıtıcı bir User-Agent. `robots.txt` (17.12.2026): `www.firat.edu.tr`,
  `muhendislikf.firat.edu.tr`, `yazmf.firat.edu.tr` üçü de `User-agent: * / Disallow:` (her şeye izin). Kullanım koşulları sayfası bulunamadı.

Kod: `ingest/check_sources.py`; testler: `ingest/test_check_sources.py` (`npm run test:ingest`).

## Gerçek çalıştırma

İlk çalıştırma: 14 belge indirildi, **14 aynı, 0 değişti, 0 erişilemedi** (3 HTML "metin aynı", 11 PDF "ham dosya aynı").
İkinci çalıştırmada 11 PDF'in hepsi **304 Not Modified** döndü (indirilmedi); 3 HTML yeniden indirilip metni karşılaştırıldı.

![Kaynak kontrolü, ilk çalıştırma](img/39-kaynak-kontrol.png)

## Ne test edildi, ne edilemedi

- Test edildi (birim, ağsız): PDF aynı / metni değişti / yalnız biçim değişti; HTML metin karşılaştırması (ham farklı + metin aynı →
  uyarı yok); koşullu istek başlıkları ve 304; HTTP 404 ve ağ hatası; ayrıştırılamayan içerik (eski durum korunur); tabansız belge.
  Gerçek ayrıştırıcıyla: diskteki SSS sayfası yeniden ayrıştırılınca tabanla aynı özet. `npm run test:ingest` 23/23.
- Gerçek sitelerde **"değişti" yolu görülmedi** (hiçbir belge değişmemişti); bu yol yalnız birim testiyle doğrulandı.
- **Yeni belge** (ör. bahar takvimi yeni bir adreste yayımlanırsa) bu araçla **yakalanmaz**: yalnızca kayıtlı adresler yoklanır.
  Duyuru listesini izlemek Bitirme II'deki otomatik hattın parçası.
- Zamanlayıcı yok: komut elle (ya da Windows Görev Zamanlayıcı ile) çalıştırılır.
