# Rehber 10 — Arayüz, hata durumları, otomatik API testleri (Gün 6)

```powershell
npm run db:up          # veritabanı (Docker)
npm run api            # API: http://localhost:3000/api/v1
npm run web            # arayüz: http://localhost:5173  (ayrı pencerede)
npm test               # 50 test (api), DB kapalıysa DB testleri "skip"
npm run web:build      # tip denetimi (tsc --noEmit) + üretim derlemesi -> web/dist
```

## 1. Kurulum ve kararlar

- **`web/`** npm çalışma alanı (kök `package.json` → `workspaces: ["api","web"]`). Paketler sabit sürüm:
  react/react-dom 19.3.1, vite 8.4.4, @vitejs/plugin-react 6.3.1, typescript 7.0.2, @types/react 19.3.4,
  @types/react-dom 19.3.0 (sürümler `npm view` ile doğrulandı; lisanslar MIT / Apache-2.0; `npm audit` 0).
- Bileşen kütüphanesi yok; tek CSS dosyası (`web/src/styles.css`). Bağımlılık yüzeyi dar.
- API adresi `VITE_API_URL` (varsayılan `http://localhost:3000/api/v1`). API'nin `CORS_ORIGIN`'i `http://localhost:5173`
  (vite `strictPort`: port doluysa başka porta kaymaz, CORS uyumsuzluğu oluşmaz).
- **Sözleşme v1 DEĞİŞMEDİ.** Arayüz yalnızca `/ask`, `/health`, `/traces/:id` kullanır.

## 2. Dosyalar (`web/src`)

| Dosya | Görev |
|---|---|
| `api.ts` | Sözleşme tipleri + istemci. HTTP hatası → `ApiError{kind,status,retryAfterSec}`; istemci zaman aşımı 45 sn (sunucunun 30 sn model sınırından uzun, 504'ü sunucudan almak için) |
| `labels.ts` | Tüm arayüz metinleri, seçenekler, tarih biçimi (`2026-12-28` → `28.12.2026`) |
| `App.tsx` | Sohbet akışı (turlar), sağlık rozeti, netleştirme → aynı soru + genişletilmiş bağlamla yeni tur |
| `components/AskForm.tsx` | Dönem / müfredat / ders seçimi + soru (3–500 karakter, sunucuyla aynı sınır) |
| `components/TurnCard.tsx` | Üç durum kartı + hata kartı (429'da geri sayım, yeniden dene) |
| `components/CitationCard.tsx` | Kaynak: belge bağlantısı, bölüm, sayfa, yayın tarihi, güncel/eski rozeti, alıntı, doğrulama işareti |
| `components/TracePanel.tsx` | "Neden bu kaynak?" — ilk açılışta `/traces/:id`'den yüklenir |

Güvenlik: React tüm metni kaçışlar (HTML enjeksiyonu yok, `dangerouslySetInnerHTML` kullanılmadı); belge bağlantıları
`rel="noopener noreferrer"`. Alt bilgide kişisel veri uyarısı var (ücretsiz katmanda içerik Google'ın ürün geliştirmesinde kullanılabilir).

## 3. Hata durumları

| Durum | Arayüz | Yeniden dene |
|---|---|---|
| 400 VALIDATION_ERROR | "Soru geçersiz" + sunucu mesajı | hayır |
| 413 | "Soru çok uzun" | hayır |
| 429 | "İstek sınırına ulaşıldı" + `retry-after` geri sayımı | sayım bitince |
| 503 | "Hizmet şu an kullanılamıyor" (model yapılandırılmamış / DB kapalı), sağlık rozeti yenilenir | evet |
| 504 | "Zaman aşımı" | evet |
| ağ hatası | "Bağlantı hatası — sunucu çalışıyor mu?", rozet "API kapalı" | evet |
| 500 | "Beklenmeyen sunucu hatası" (iç hata metni dışarı sızmaz) | evet |

## 4. Otomatik API testleri — `api/test/server.test.ts` (5 yeni test; toplam 50/50)

Gerçek HTTP sunucusu + gerçek DB + SAHTE model. `answer.test.ts`'teki HTTP testi (doğrulama/404/413/429/CORS) zaten vardı;
yeni dosya şunları ekler:
1. Üç durum HTTP üzerinden sözleşme şekliyle; netleştirme seçeneğiyle ikinci turun cevaplanması; **seçilen bağlamın modele
   iletildiği** (regresyon, aşağıda §6).
2. `/traces`: paneldeki alanlar (kapsam, belge kararları + gerekçe, pasaj puanları, model, doğrulama); olmayan/bozuk kimlik 404.
3. Model hataları: yapılandırılmamış/erişilemez → 503, zaman aşımı → 504, beklenmeyen → 500; hata gövdesi `{error:{code,message,details}}`.
4. CORS ön uçuşu (204, `expose-headers: retry-after`) ve 9 hatalı gövde (bozuk JSON, boş, dizi, yanlış tür, kısa soru,
   ardışık olmayan yıl, bilinmeyen dönem/alan) → 400.
5. DB kapalı: `/health` 503 `degraded`, `/ask` 503.

Testler yalnızca kendi `query_logs` satırlarını siler. (DB'de 15.12 22:32 UTC'den kalma 4 satır var: Gün 5 canlı API
denemesinden, testlerden değil.)

## 5. Uçtan uca demo (gerçek model `gemini-3.5-flash-lite`, 16.12.2026)

Edge headless + DevTools Protokolü ile arayüzde soru yazılıp düğmeye basıldı (betik projeye eklenmedi; görüntüler gerçek ekran).

![Cevap](img/20-arayuz-cevap.png)
*Bilgi tam: "2021 müfredatındayım, Bitirme I alıyorum. Birinci ara rapor ne zaman?" → 28.12.2026, varsayılan dönem sarı kutuda,
kaynak kartında birebir alıntı ve "doğrulandı" işareti.*

![Netleştirme](img/21-arayuz-netlestirme.png)
*Eksik bilgi: "Ara rapor ne zaman?" → model çağrılmadan (0,1–0,5 sn) müfredat sorulur; seçenekler düğme.*

![Netleştirme sonrası](img/22-arayuz-netlestirme-sonrasi.png)
*"Birinci ara rapor ne zaman?" → 2021 müfredatı → Bitirme Projesi I → doğrulanmış cevap 28.12.2026. Seçimler alttaki
forma da yansır; eski turların düğmeleri pasifleşir.*

![İz](img/23-arayuz-iz.png)
*"Neden bu kaynak?": dönem kapsamı (varsayıldı), 14 belgeden 10'u kaldı / 4'ü elendi (gerekçeleriyle: farklı akademik yıl,
eski sürüm), modele giden 5 pasajın RRF/kosinüs/sıra bilgisi, alıntı doğrulamada desteklenen her sayı.*

![Cevap yok](img/24-arayuz-cevap-yok.png)
*Belgede yok: "Erasmus başvuruları ne zaman yapılıyor?" → "doğrulanmış cevap yok" + gerekçe + ilgili olabilecek belgeler
(cevabı desteklediği iddia edilmez).*

![Hata](img/25-arayuz-hata.png)
*API kapatıldı → bağlantı hatası kartı, "Tekrar dene", rozet "API kapalı".*

## 6. Demoda bulunan hata ve düzeltmesi

- **Hata (Gün 5 modülünde):** netleştirmede seçilen bağlam (müfredat/ders) dil modeline **iletilmiyordu**; model yalnızca
  "Ara rapor ne zaman?" metnini görüp "hangi ders/müfredat belirtilmemiş" diyerek reddetti. Sahte model bağlama bakmadığı için
  testler yakalamamıştı.
- **Düzeltme:** `prompt.ts` → `describeUserContext()`; `<baglam>` bölümüne "Kullanıcının bağlamı: 2021 müfredatı; ders
  Bitirme Projesi I (YMU401)" satırı (sorudan çıkarılan + istemcinin gönderdiği bağlam). İstem kural 3'e "soruyu bağlamla
  birlikte değerlendir" eklendi. Doğrulayıcının izinli bağlam metinlerine de eklendi. Regresyon testi: `server.test.ts` test 1.
- **Yeniden ölçüm** (istem değiştiği için, `data/eval/sonuclar/gun6-yanit.json`): davranış 15/15, kaynak 11/11, alıntı reddi 0,
  ort. üretim 6,1 sn (Gün 5: 3,2 sn — aynı istek sayısı; fark sağlayıcı gecikme dalgalanması olarak görülüyor, ayrıca ölçülmedi).

## 7. "Ara rapor ne zaman?" (olay belirtilmemiş) — çözüm B

**Sorun:** bağlam modele ulaştıktan sonra da model reddetti; gerekçesi haklıydı: 2021 takviminde hem "birinci ara rapor"
(#17, 28.12.2026) hem "bütünlemeye kalan öğrencilerin ara raporu" (#29, 10.01.2027) satırı var, soru hangisini sormuyor.

**Seçenekler:** (A) erişim netleştirmesine "hangi ara rapor?" adımı (sözleşme değişir, yalnızca ara rapora özgü) →
`docs/FIKIRLER.txt`'ye yazıldı; (B) istem düzeyinde çözüm → **uygulandı** (Mehmet kararı, 16.12.2026); (C) olduğu gibi bırakmak.

**B — `prompt.ts`:**
- Kural 3: soru olayı BELİRLİ adlandırıyorsa yalnızca o olay ("birinci ara rapor" ≠ "ikinci" ≠ "kitapçık") — m04 gibi
  sorular yine reddedilir.
- Yeni kural 4: soru olayı GENEL adlandırıyorsa ("ara rapor") ve bağlama uyan birden çok alt tür varsa, HER biri adı,
  tarihi ve kendi alıntısıyla verilir; bağlama uymayanlar (başka müfredat/ders/kitle) yazılmaz. Cevap en fazla 4 cümle.

**Yan bulgu ve düzeltme — yalnızca tarihten oluşan alıntı:** B'nin ilk denemesinde model alıntı olarak yalnızca
"28.12.2026" ve "10.01.2027" verdi. Doğrulayıcı (en az 6 karakter) bunu kabul etti; ama tek başına bir tarih, hangi olaya ait
olduğunu kanıtlamaz (aynı takvimde 10.01.2027 hem bütünleme ara raporu hem bütünleme kitapçığı). Düzeltme:
- `verify.ts`: alıntıda en az 3 harfli sözcük olmalı, yoksa red ("alıntı yalnızca sayı/tarih"). Birim testi eklendi; kısa
  alıntı kullanan 2 eski test, olay adını içeren alıntıyla güncellendi.
- `prompt.ts` kural 7: "Alıntı yalnızca tarih/sayı olamaz; olay adı + tarihi birlikte içeren kesintisiz parçayı al."

![Ara rapor çözüm B](img/26-arayuz-ara-rapor-b.png)
*"Ara rapor ne zaman?" → 2021 müfredatı → Bitirme Projesi I → "birinci ara rapor 28.12.2026, bütünlemeye kalanların ara raporu
10.01.2027"; iki ayrı kaynak alıntısı, ikisinde de olay adı görünüyor.*

Doğruluk kontrolü (DB): #17 {2021}/{YMU401} birinci ara rapor 28.12.2026; #29 {2021}/{YMU401} bütünleme ara raporu 10.01.2027;
ikinci ara rapor (#19) yalnızca {YMU414} → Bitirme I için iki alt tür var, cevap eksiksiz.

**Yeniden ölçüm** (`data/eval/sonuclar/gun6-yanit-b.json`, flash-lite): davranış 15/15, kaynak 11/11, alıntı reddi 0,
ort. üretim 3,4 sn, en kısa alıntı 51 karakter. Önceki koşuya göre cevap sayıları 9 soruda aynı; değişen 2:
- m06 (2021 Bitirme II kitapçık): artık bütünleme kitapçığı 10.01.2027'yi de veriyor (#31 {2021}/{YMU414}, doğru).
- m13 (bitirme dersi hangi yarıyıllarda): içerik aynı, ama "2026-2027 Güz dönemindeki … Yönergesi'ne göre" diye başlıyor;
  yönerge dönemden bağımsız → gereksiz dönem ifadesi (kural 6 "bağlamı belirt"in yan etkisi). Yanlış bilgi değil; düzeltilmedi.

Sınır: model yalnızca erişimin ilk 5 pasajını görür; bir alt tür ilk 5'e girmezse cevapta eksik kalır (uydurmaz, eksik verir).

## Ne test edildi, ne edilemedi

- **Edildi:** tip denetimi + derleme (`npm run web:build`); 50/50 API testi; gerçek modelle arayüzde 6 senaryo (§5);
  mini set gerçek modelle 15/15.
- **Edilemedi / yapılmadı:** arayüz için otomatik bileşen testi yok (plan "otomatik API testleri" diyor); 429 ve 504 arayüzde
  canlı tetiklenmedi (API testlerinde eşleme doğrulandı, arayüz tarafı `api.ts` eşlemesiyle); yalnızca Edge (Chromium)
  ve 1100 px genişlikte denendi; mobil görünüm yalnızca CSS kuralı olarak var, denenmedi.

## Canlı deneme ve yeni tasarım (18.12.2026, donma sonrası; yalnız görünüm + hata düzeltme)

```powershell
npm run baslat
node scripts/demo-goruntuleri.mjs 42-sonra                    # D0-D6 masaüstü (1280 px)
node scripts/demo-goruntuleri.mjs 43-mobil --mobil --yalniz D0,D1,D3a   # telefon (390 px)
node scripts/demo-goruntuleri.mjs 42-sonra --yalniz H-429,H-504         # dil modeli hataları (istek tarayıcıda yakalanır)
docker compose stop db; node scripts/demo-goruntuleri.mjs 42-sonra --yalniz H-db; docker compose start db
```

- **Görüntü betiği** (`scripts/demo-goruntuleri.mjs`): ek paket yok; Edge'i başsız açar, DevTools protokolüyle `docs/demo-senaryosu.md`
  adımlarını arayüze yazar, cevabı bekler, tam sayfa PNG kaydeder. Tasarım değişince aynı görüntüler tek komutla yeniden alınır.
- **Tasarım:** Fırat Üniversitesi kurumsal bordosu (#6D131F; site menüsü ve logo dosyasından ölçüldü; logo kopyalanmadı) tek marka
  rengi; durum renkleri (yeşil/amber/gri/kırmızı) anlam taşıdığı için ayrı. Bordo degrade başlık + ince altın çizgi, gölgeli kartlar,
  durum etiket hapları, hap biçimli netleştirme düğmeleri, altta yüzen soru kartı, klavye odak halkası, telefon kırılımı,
  azaltılmış hareket tercihi. Uzun alıntı 4 satır + "Tamamını göster" (yalnız metin gerçekten taşıyorsa). Dosyalar: `styles.css`,
  `App.tsx` (başlık simgesi), `CitationCard.tsx`.
- **Bulunan hata ve düzeltme:** veritabanı durdurulunca **API süreci çöküyordu** (pg havuzunda boştaki bağlantı koptu → dinlenmeyen
  `'error'` olayı → Node kapandı; veritabanı dönse de API kapalı kalıyordu). `api/src/db/pool.ts`'e hata dinleyicisi eklendi;
  `api/test/pool.test.ts`. Yeniden üretim: düzeltmeden önce süreç öldü; sonra `/health` "degraded" → veritabanı dönünce "ok", süreç ayakta.
- **429 / 504:** dil modeli kotası ve 30 sn zaman aşımı canlı tetiklenemediği için `/ask` isteği tarayıcıda yakalanıp sunucunun bu
  durumlarda döndürdüğü gövdeyle (server.ts: `RATE_LIMITED` + `Retry-After`, `UPSTREAM_TIMEOUT`) cevaplandı: 429'da geri sayımlı
  "… sn sonra tekrar deneyin" düğmesi, 504'te zaman aşımı uyarısı doğrulandı. Sunucu tarafı eşlemesi `npm test`'te.

| Önce | Sonra |
|---|---|
| ![](img/41-once-D1.png) | ![](img/42-sonra-D1.png) |
| ![](img/41-once-D3c.png) | ![](img/42-sonra-D3c.png) |

Diğerleri: `img/42-sonra-{D0,D1-iz,D2,D3a,D3b,D4,D5,D6,H-db,H-429,H-504}.png`, telefon `img/43-mobil-{D0,D1,D3a}.png`.
Test: `npm test` 53/53, `npm run web:build` geçti. Denenmeyen: gerçek telefon (yalnız 390 px öykünme), Edge dışı tarayıcı.

## İnsansı deneme ve modern tasarım (18.12.2026)

Arayüzde ve API'de bir öğrencinin yazacağı gibi ~35 soru denendi: Türkçe karaktersiz ("final sinavlari ne zaman"), yazım
hatalı ("ara rapor ne zmn"), tek sözcük ("staj?"), devam sorusu ("peki 2018 için?"), İngilizce, emoji, istem saldırısı, boş
soru, Enter'a art arda basma, netleştirme düğmeleri, "Neden bu kaynak?", kaynak bağlantıları.

**Düzeltilen hatalar**

| Bulgu | Neden | Düzeltme |
|---|---|---|
| D3 akışında (Ara rapor → 2021 → Bitirme I) bir kez "doğrulanmış cevap yok" | Model "17.01.2027dir" yazdı (kesmesiz ek). Tarih ifadesindeki `\b` sondaki harf yüzünden tarihi tanımadı, "17.01" sayısı ayıklandı → kaynakta yok → red | `verify.ts` NUM_DATE sonu `(?!\d)`; test `answer.test.ts` |
| Türkçe karaktersiz sorular cevapsız ("butunleme ne zaman", "staj kac gun") | Anahtar sözcük araması hiç eşleşmiyor, vektör benzerliği 0,5 eşiğinin altına düşüyor | `retrieval/turkishRestore.ts`: soruda hiç ç/ğ/ı/ö/ş/ü yoksa her sözcük külliyatta Türkçe harfli daha sık biçimiyle değiştirilir (sözlük yok, yalnız külliyat sıklığı). İzde "Aranan metin" olarak görünür. Test `turkishRestore.test.ts` |
| Yeni cevap sabit soru kutusunun altında kalıyordu | Sona `block: "end"` ile kaydırma | Son turun başı görünür yapılıyor (`scroll-margin`) |

Ölçüm etkisi: düzeltme yalnızca Türkçe harf içermeyen sorularda devreye girer; setlerdeki bu 3 soru ("Ara rapor ne zaman?" vb.)
değişmiyor (denendi). Erişim ölçümü üç sette yeniden koşuldu (`sonuclar/tr-erisim-{mini,50,dogrulama}.json`): IDF sonuçlarıyla
süreler hariç **birebir aynı**. Kayıtlı yanıt ölçümlerinde "tarih+ek" kalıbı hiç yok → yanıt ölçümleri de değişmez.

**Bulunan ama düzeltilmeyen (yeni özellik; Bitirme II, docs/FIKIRLER.txt):** "vize" = "ara sınav" eş anlamlısı tanınmıyor; devam
sorusu ("peki 2018 için?") önceki soruyu bilmiyor (sunucu oturum tutmaz, sözleşme gereği); "final/bütünleme ne zaman" genel
takvim sorusu bitirme takvimine çekilip müfredat soruyor (bilinen yönlendirme sorunu; müfredat seçilince doğru genel tarih
geliyor); yazım hatası ("zmn") düzeltilmiyor; "2021" tek başına müfredat sayılmıyor (bilerek dar).

**Tasarım:** katlanır bağlam çubuğu (özet hapı + "Temizle"), özel açılır kutular, soru kutusu içinde ok düğmesi ve
otomatik büyüyen metin alanı, boş ekranda tıklanınca gönderilen 4 örnek soru (demo senaryosundan), "yazıyor" noktaları,
başlıkta "Yeni sohbet", buzlu cam soru kartı. Yalnız `web/src`; API sözleşmesi değişmedi (izde isteğe bağlı
`restoredQuestion` alanı eklendi).

| Boş ekran | Cevap | İz (Türkçe karaktersiz soru) |
|---|---|---|
| ![](img/44-yeni-D0.png) | ![](img/44-yeni-D1.png) | ![](img/44-yeni-ascii-iz.jpg) |

Diğerleri: `img/44-yeni-{D1-iz,D2,D3a,D3b,D3c,D4,D5,D6}.png`, bağlam açık `img/44-yeni-baglam-acik.jpg`. Hepsi beklenen sonucu verdi.
Test: `npm test` 58/58, `npm run web:build` (tsc + vite) geçti. Telefon görünümü bu turda denenmedi (Mehmet en son bakacak).

### Telefon kontrolü (18.12.2026, 375–390 px öykünme)

| Bulgu | Düzeltme |
|---|---|
| Başlık ~160 px yer kaplıyordu (alt yazı 2 satır, düğmeler ayrı satır) | Telefonda tek satır: alt yazı gizli, "Yeni sohbet" yalnız simge (`aria-label` korunur) → 53 px |
| "Neden bu kaynak?" açılınca sayfa yana taşıyordu (453 px / 375 px) | Esnek öğenin `min-width: 0` eksikti; açık iz tam genişlik, tablo kendi kutusunda kayar → 375 px |
| Uzun yer tutucu metni boş soru kutusunu 2 satıra büyütüyordu | Yer tutucu "Sorunuzu yazın…" (örnekler boş ekranda) |
| Açılır kutu 14 px → iOS'ta odakta sayfa yakınlaşır | Telefonda açılır kutu ve soru kutusu 16 px |
| Bağlam özeti ("2021 müfredatı · Bitirme Projesi I (YMÜ401)") 2 satıra bölünüyordu | Tek satır + "…", tam metin `title`'da |

Görüntüler: `img/45-mobil-{D0,D1,D1-iz,D3a,D3c,D5}.png` (hepsi beklenen sonuç; D3c'de model "17.01.2027" komisyon
tarihini de verdi ve doğrulamadan geçti — doğrulayıcı düzeltmesinin canlı örneği). Masaüstü `44-yeni-*` yeniden çekildi.
Denenmeyen: gerçek telefon cihazı (yalnız Edge/Chromium öykünmesi), Safari/iOS. Eski `43-mobil-*` eski tasarıma aittir.

### Modernlik ve erişilebilirlik denetimi (18.12.2026)

Ölçülebilir denetim (tarayıcıda betikle, cevap + netleştirme + cevap yok kartları ve açık iz paneliyle):

| Kontrol | Sonuç |
|---|---|
| Metin kontrastı (WCAG 2.1 AA, 4,5:1; büyük metin 3:1) | Açık tema 333 metin, en düşük 4,76 · koyu tema 334 metin, en düşük 7,55 → **ihlal 0** |
| Klavye: Tab → örnek → Enter → netleştirme seçenekleri (Enter) → cevap | Baştan sona çalışıyor; odak her adımda yeni seçeneğe, sonunda soru kutusuna geçiyor |
| Odak halkası | Tüm düğme/alanlarda görünür (`:focus-visible`, 2,4 px) |
| Yana taşma (375 px) | Yok |
| `prefers-reduced-motion` | Geçiş/animasyonlar kapanıyor |

Denetimde bulunup düzeltilenler:
- **Odak kaybı:** tıklanan örnek kaybolunca / netleştirme düğmesi devre dışı kalınca klavye odağı sayfa başına düşüyordu
  (bir sonraki Tab "Hazır" rozetine gidiyordu). Artık sonuç gelince odak yeni netleştirmenin ilk seçeneğine ya da soru
  kutusuna taşınıyor; kullanıcı başka bir öğedeyse dokunulmuyor (`App.tsx`).
- **Ekran okuyucu:** yeni cevaplar duyurulmuyordu → sohbet alanı `role="log"` + `aria-live="polite"`.
- Örnek düğmelerine verilen `role="listitem"` düğme rolünü eziyordu → kaldırıldı (önceki turda).

Eklenen modern öğeler: **koyu tema** (işletim sistemi tercihi; renkler değişkenlerde, metin olarak marka rengi koyu zeminde
açık pembe `--brand-text`), mesajların yumuşak girişi (0,28 sn), SVG favicon, `theme-color` (açık/koyu), sayfa açıklaması,
`color-scheme` (yerel açılır kutular ve kaydırma çubukları temaya uyar).

Görüntü betiği artık temayı sabitliyor (başsız Edge Windows'un koyu tercihini taşıyordu): varsayılan açık, `--koyu` ile koyu.
Koyu tema: `img/46-koyu-{D0,D1,D3c}.png`, telefon `img/46-koyu-mobil-D1.png`. Açık tema `44-yeni-*`, `45-mobil-*` yeniden çekildi.

Bilerek eklenmeyenler (yeni özellik → donma): cevabı kopyala düğmesi, cevabın akarak (streaming) gelmesi, sohbet geçmişinin
saklanması. Denenmeyen: gerçek ekran okuyucu (NVDA/VoiceOver) ile dinleme — yalnızca erişilebilirlik ağacı ve ARIA öznitelikleri
kontrol edildi; Safari/Firefox.

### "Neler sorabilirim?" paneli (18.12.2026, Mehmet "yap")

Kullanıcı sistemin neyi bilip neyi bilmediğini önceden görsün diye: başlıkta **"Neler sorabilirim?"** düğmesi ve boş ekranda
"Tüm konular, örnek sorular ve kaynak belgeler →" bağlantısı sağdan açılan bir panel açar (telefonda tam ekran).

- **4 konu** (Bitirme projesi · Staj · Akademik takvim ve sınavlar · Yönetmelik ve yönergeler): kısa kapsam, tıklanınca sorulan
  3'er örnek soru, dayandığı güncel belgeler (bağlantı + yayın tarihi).
- **Cevaplayamadıkları:** yemekhane/kampüs, yaz okulu, ders içerikleri, kişisel bilgiler.
- **Kullanılmayan eski sürümler (4):** katlanır; neden kullanılmadığı yazılı.
- Örnek soruların **her biri gerçek API'de denendi** ve kaynakla doğrulandı (ör. devam %70/%80 → Yönetmelik Md. 22; UME en erken
  8. yarıyıl → UME Yönergesi Md. 5). "Yatay geçişte başarı puanı nasıl hesaplanır?" alıntı doğrulamasından geçmediği için
  (formül düz metinde bozuk, rehber 02) bilerek konmadı.
- Belge adları/bağlantıları canlı `GET /documents`'tan (sözleşme v1, değişmedi); içerik `web/src/coverage.ts`,
  bileşen `web/src/components/CoverageGuide.tsx`. Yerleşik `<dialog>`: odak panelde kalır, Esc ve arka plana tıklama kapatır,
  odak açan düğmeye döner; bir soru beklenirken örnekler devre dışı.

Denetim: kontrast (panel 53 metin) açık en düşük 5,89, koyu 7,55 → ihlal 0; telefonda yana taşma yok, panel 375×812'yi kaplıyor
ve kendi içinde kayıyor. Görüntüler: `img/47-kapsam-K.png`, `47-kapsam-mobil-K.png`, `47-kapsam-koyu-K.png`; betikte yeni sahne
`K`. `44-yeni-*`, `45-mobil-*` yeni başlık düğmesiyle yeniden çekildi.

Panelin altına **"Nasıl ölçüldü?"** özeti eklendi (Mehmet onayı, 18.12.2026). Sayılar yeni ölçüm değil, mevcut dosyalardan:
doğru kaynak ilk 3'te 36/39 (%92,3) ve sızıntı 0/27 → `sonuclar/tr-erisim-50.json` (hibrit + filtre); insan kontrolüyle cevap
doğruluğu 37/39 ve 36/39 → `gun7-insan-kontrol.md` "Ek — IDF". Değerler `web/src/coverage.ts` `MEASUREMENT`'ta; ölçüm
değişirse elle güncellenmeli. 50 sorunun tamamı panelde gösterilmedi: bir kısmı bilerek cevapsız kalması gereken tuzak sorular,
e20/e21 hâlâ yanlış; panelde yalnız her seferinde doğru cevaplanan örnekler var. Başlık düğmeleri tek satıra sabitlendi
(`white-space: nowrap`), 1000 px altında yalnız simge.
Görüntü: `img/47-kapsam-K-olcum.png` (betikte yeni sahne `K-olcum`: panel sona kaydırılır).
