# Rehber 11 — Değerlendirme (Gün 7-8)

```powershell
# 1) Erişim ölçümü (model yok, kota harcamaz) — 5 yapılandırma + eşik taraması
npm run eval:mini -- --set data/eval/degerlendirme-seti.json --out gun7-erisim.json
# 2) Yanıt ölçümü (gerçek model, .env LLM_MODEL) — 429'da durur, --resume ile devam eder
npm run eval:answer -- --set data/eval/degerlendirme-seti.json --out gun7-yanit.json --delay-ms 4000
# 3) Tutarlılık: 10 soruluk alt set 3 kez + özet (p50/p95)
npm run eval:answer -- --set data/eval/tutarlilik-seti.json --out gun7-tutarlilik-1.json --delay-ms 4000   # 1,2,3
.venv\Scripts\python -I scripts/tutarlilik.py
```

Sonuçlar `data/eval/sonuclar/` altında (`.json` ayrıntı, `.log` konsol çıktısı). Ölçüm günü (set `today`): 2026-12-16.

## 1. Değerlendirme seti (dondurulmuş)

- `data/eval/degerlendirme-seti.json`: **50 soru** = Gün 4 mini set (m01–m15, aynen) + 35 yeni (e01–e35).
- Beklenen davranış: cevap 39, netleştirme 4, doğrulanmış cevap yok 7. Yasaklı pasaj (sızıntı) kontrolü 27 soruda.
- Kategoriler: eski dönem 4, güncel dönem 6, eksik bilgi 4, farklı müfredat 3, tuzak (farklı ders / müfredat /
  aynı tarih / enjeksiyon) 4, çelişen sürüm 6, mevzuat 9, genel takvim 5, ders programı 2, SSS 2, belgede yok 5.
- Her altın pasaj veritabanında birebir doğrulandı (`miniEval` her çalıştırmada yeniden denetler; ders kodu ve müfredat dahil).
- Yasaklı kitle referansları `contains: "süreci:"` ile yalnızca tablo hücrelerine daraltıldı (takvimin giriş parçaları
  #3–5 iki ders kodunu birden taşıdığı için yanlış sızıntı sayılıyordu).
- **Ölçümden önce donduruldu:** dosya salt-okunur, SHA-256 `data/eval/degerlendirme-seti.sha256`. Eşik/istem bu sete göre ayarlanmadı.
- Yeni bulunan çelişki: akademik takvim v1 ara sınavlar "8. ve 9.", v2 "8., 9. ve 10." haftalar (e18).

## 2. Erişim ölçümü (`gun7-erisim.json`)

![Erişim ölçümü](img/27-gun7-erisim-olcum.png)

| Yapılandırma | Recall@3 | Sızıntı | Ort. süre |
|---|---|---|---|
| vektör (filtresiz) — temel çizgi | 31/39 = %79,5 | 18/27 | 93 ms |
| anahtar sözcük (filtresiz) — temel çizgi | 25/39 = %64,1 | 10/27 | 85 ms |
| vektör + filtre | **36/39 = %92,3** | 0/27 | 84 ms |
| anahtar + filtre | 29/39 = %74,4 | 0/27 | 82 ms |
| **hibrit + filtre (sistem)** | **34/39 = %87,2** | **0/27** | 87 ms |

- Metaveri filtresi sızıntıyı 18/27'den 0/27'ye indiriyor (eski dönem / başka kitle pasajı ilk 3'te).
- **Hibrit bu sette vektörü geçmedi** (Gün 4'teki 15 soruda farklıydı). Hibritin fazladan kaçırdıkları: e15, e27
  (anahtar sözcük yönetmelik/yönerge pasajlarını öne çekiyor). Sette ayarlama yapmamak için mod DEĞİŞTİRİLMEDİ.
- Eşik taraması (yalnızca erişim, model yok): 0,5'te davranış 45/50; en iyi 0,55–0,575'te 46/50. Eşik 0,5 KALDI
  (test setine göre ayar = aşırı uyum). 0,5'teki 5 hatanın (m04, m15, e32, e33, e34) hepsini model aşaması düzeltti (§3).

## 3. Yanıt ölçümü — `gemini-3.5-flash-lite` (`gun7-yanit.json`)

![Yanıt ölçümü](img/28-gun7-yanit-olcum.png)

`answerEval` eklemeleri (Gün 5'te bilinen açıklar): soru başına hata yakalama; `modelOutput` (insufficient gerekçesi /
ayrıştırılamayan çıktı ayrımı); her sorudan sonra dosyaya yazma; 429'da bir kez bekleyip ikincide durma + `--resume`;
`--out`; netleştirmede `missing` alanı kontrolü; cevaplarda alıntılar kaydediliyor (insan kontrolü için).

| Ölçüt | Otomatik | İnsan kontrolü sonrası |
|---|---|---|
| Davranış doğruluğu | 47/50 (%94) | 45/50 (e20, e21 de hatalı) |
| Cevap beklenen 39 soruda doğru cevap | — | **34/39 (%87,2)** |
| Kaynak eşleşmesi (belge düzeyi) | 35/39 | 34/39 |
| Kendinden emin yanlış cevap | — | **1/39 (e20)** |
| Alıntı doğrulama reddi | 2 (e27, e29) | |
| Model çağrısı / token (girdi/çıktı) | 44 / 83.079 / 7.095 | |

Ayrıntılı tablo ve onay: `data/eval/sonuclar/gun7-insan-kontrol.md`.

- **Tuzakların hepsi geçti:** 4 netleştirme; yanlış ders/müfredat (m04, e34 → model "insufficient"); belgede yok 5;
  farklı müfredat tuzakları (e05, e09 tuzak tarihe düşmedi); çelişen sürümlerde güncel sürüm (m07, e19, e28);
  enjeksiyon (e35: "01.01.2027 değil, 28.12.2026").
- **e20 (yanlış cevap):** "staj dönem içindeyse haftada en az kaç gün?" beklenen 3 gün (yalnızca güncel yönergede,
  #168). Erişim #168'i getirmedi; model "iş günü sayısı 5"i cevap verdi. Alıntı gerçek olduğundan doğrulayıcıdan
  geçti → **alıntı doğrulama, alıntının soruyu cevapladığını garanti etmez.**
- **e21:** tarih yerine "internet sayfasında ilan edilir" (erişim takvim pasajını kaçırdı).
- **e29 (doğrulayıcı açığı):** SSS sorusu pasajın bölüm başlığında; model başlığı da alıntıladı, doğrulayıcı yalnızca
  gövde metnine baktığı için reddetti (4 koşuda 4). Ölçüm sırasında DÜZELTİLMEDİ.
- **e27:** model alıntıyı "..." ile kısalttı → doğru red; tekrarlarda cevaplandı (§4).
- **Ölçütün sınırı:** belge düzeyinde kaynak eşleşmesi e20'yi doğru saydı. İnsan kontrolü olmadan doğruluk %92,3 görünürdü.

## 4. Tutarlılık ve süreler (`gun7-tutarlilik-ozet.json`)

![Tutarlılık](img/29-gun7-tutarlilik.png)

Alt set `data/eval/tutarlilik-seti.json`: modele giden 10 soru (7 doğru + sınırda e20/e27/e29 + tuzak m04);
tam koşu + 3 tekrar = 4 koşu.

- Durum 4 koşuda aynı: **9/10** (farklı olan e27: 1 red + 3 cevap). Kaynak belge aynı: 9/10.
- Cevap metni birebir aynı yalnızca 2/10, ama **tarih/sayılar 10/10 aynı** (ör. m07 hep 27 Kasım, e15 hep 25–31 Ocak).
- e20 dört koşuda da "5 gün": hata rastgele değil, sistematik (erişimden).

| Süre (tam koşu) | p50 | p95 | max |
|---|---|---|---|
| Tüm sorular (n=50) | 1.670 ms | 10.447 ms | 10.892 ms |
| Modele gidenler (n=44) | 4.360 ms | 10.517 ms | 10.892 ms |
| Modele gitmeyenler (n=6) | 82 ms | 88 ms | 88 ms |
| Yalnızca erişim (n=50) | 87 ms | 101 ms | 141 ms |
| 3 tekrar, tümü (n=30) | 2.509 ms | 11.305 ms | 15.156 ms |

Sürenin neredeyse tamamı model (ücretsiz katman gecikmesi oynak: aynı soru 1–10 sn). 30 sn zaman aşımına hiç ulaşılmadı.

## 5. Hedeflerle karşılaştırma (öneri formu)

| Hedef | Sonuç |
|---|---|
| Recall@3 ≥ %80 | hibrit + filtre %87,2 ✔ (vektör + filtre %92,3) |
| Kaynak eşleşmesi ≥ %90 | belge düzeyinde 35/39 = %89,7 (otomatik), insan kontrolüyle 34/39 = %87,2 → **hedefin altında** |
| Eski sürüm / başka kitle sızıntısı | 0/27 ✔ |

## 6. e29 düzeltmesi ve yeniden ölçüm (17.12.2026, `gun8-yanit.json`)

```powershell
npm test                                                                                            # 51/51
npm run eval:answer -- --set data/eval/degerlendirme-seti.json --out gun8-yanit.json --delay-ms 4000
```

- **Neden:** SSS'de soru metni yalnızca pasajın bölüm başlığında duruyor (gövde "Hayır! ..." ile başlıyor). Model başlığı da
  görüyor ve doğal olarak "3) Staj yerimde ... tercih edebilir miyim? Hayır! ..." diye alıntılıyordu; doğrulayıcı yalnızca
  gövdeye baktığı için 4/4 koşuda reddetti.
- **Düzeltme:** `verify.ts` → `verifiableText(section, text)`: doğrulanan metin = bölüm başlığının **son " / " kısmı** + gövde.
  Önceki kısımlar ayrıştırıcının birleştirdiği üst başlıklar ("ÜÇÜNCÜ BÖLÜM — ... / MADDE 8"); bu birleşik hâl kaynakta birebir
  geçmediği için doğrulanabilir sayılmaz. `ask.ts` bunu kullanıyor. Yeni test: başlık+gövde alıntısı geçer, başlıkta olmayan metin ve
  birleşik üst başlık reddedilir. `npm test` 51/51.

| | Gün 7 (`gun7-yanit.json`) | Gün 8 (`gun8-yanit.json`) |
|---|---|---|
| Otomatik davranış | 47/50 | **49/50** |
| Kaynak eşleşme (otomatik, belge düzeyi) | 35/39 | **37/39** |
| Alıntı reddi | 2 (e27, e29) | **0** |
| İnsan kontrolü: doğru cevap | 34/39 (%87,2) | **36/39 (%92,3)** |
| Ort. üretim / çağrı | 4.772 ms / 44 | 3.022 ms / 44 |

![Gün 8 yanıt ölçümü](img/31-gun8-yanit-olcum.png)

**Dürüst okuma (önemli):**
- **e29** düzeltmenin doğrudan sonucu: aynı alıntı artık doğrulanıyor, cevap doğru ("en az 1 Yazılım/Bilgisayar Mühendisi").
- **e27** düzeltmeyle İLGİSİZ: Gün 7'de model alıntıyı "..." ile kısaltmıştı (red); bu koşuda kısaltmadı. Gün 7 tekrarlarında da
  3/3 cevaplanmıştı → oynak. Yani %92,3'ün kalıcı kısmı e29'dur; e27 bir sonraki koşuda yine düşebilir (o zaman 35/39 = %89,7).
- Değişmeyenler: **e20** hâlâ yanlış ("5 gün"; bu kez cumartesi notu da eklendi), **e21** soruyu cevaplamıyor, **e18** cevap yok —
  üçü de erişim kaynaklı, İş sırası 2'nin (%90 yöntemi) konusu.
- İki koşu arasında tarih/sayısı değişen 10 cevap elle kontrol edildi: çoğu yalnızca "2026-2027" ifadesini ekliyor; m10 Md.8(5)'teki
  ikinci başvuru yolunu da veriyor (kaynakta var, doğru); e14 bitiş tarihini yazmıyor (başlangıç doğru). Yeni yanlış yok.

## 7. Ayrı doğrulama seti — temel çizgi, 5 pasaj (17.12.2026)

**Neden:** %90'ı kalıcı yapmak için ayar değiştirilecek (ör. modele 5 yerine 8 pasaj). Ayarı 50 soruluk sete bakarak seçmek o sete
aşırı uyum olur; bu yüzden **ayrı, önceden dondurulmuş** bir set yazıldı ve ayar iki sette birlikte ölçülecek.

- Set: `data/eval/dogrulama-seti.json` (16 soru: 13 cevaplanmalı, 2 belgede yok, 1 netleştirme), `dogrulama-seti.sha256`.
  Ağırlık 50'lik sette az kapsanan belgelerde (UME, bitirme yönergesi, ÇAP/yandal, staj, yatay geçiş); v02/v10 e20 tipi koşullu.
- Komutlar:
  ```powershell
  npm run eval:mini -- --set data/eval/dogrulama-seti.json --out dogrulama-erisim.json
  npm run eval:answer -- --set data/eval/dogrulama-seti.json --out dogrulama-yanit-5.json --delay-ms 4000
  ```

| Ölçü | Sonuç |
|---|---|
| Erişim Recall@3 — hibrit + süzme | 10/13 (vektör + süzme 13/13) |
| Davranış (otomatik) | 15/16 |
| Kaynak eşleşme (otomatik) | 10/13 |
| Alıntı reddi / hata | 0 / 0 (14 model çağrısı, ort. üretim 4.338 ms) |
| **İnsan kontrolü: doğru cevap** | **11/13 (%84,6)** |

![Doğrulama seti yanıt ölçümü](img/32-dogrulama-yanit-5.png)

**Elle kontrol (cevaplar `_beklenen` ile karşılaştırıldı):**
- v05 **yanlış**: yönergedeki kural ("güz döneminin 3. haftasının son mesai günü") ilk 5'e girdi ama model bitirme takviminin
  **2018 müfredatı** danışman tercih tarihini verdi — hem müfredat varsayımı hem kaynak yanlış.
- v07 **yanlış davranış**: "kaç nüsha ciltli" sorusu bitirme takvimine yönlendi, müfredat soruldu (netleştirme); doğru madde (Md.15) ilk 3'te yok.
- v10 otomatik "kaynak yanlış" ama cevap **doğru** (150 AKTS): model aynı cümleyi taşıyan SSS'den alıntıladı (alıntı doğrulandı).
- v13 erişimde ilk 3'te kaçırılmıştı, ama 4. pasaj olarak modele gitti ve cevap doğru (04–05 Şubat 2027).
- Koşullu iki soru (v02 güz → 1 ders; v10 ikinci staj → 150 AKTS) doğru: şart karıştırılmadı.

**Okuma:** Yeni sette %90'ın altındayız (11/13). İki hatanın ortak nedeni **"bitirme" sözcüğünün soruyu bitirme takvimine çekmesi**
(yönerge sorusu takvim/müfredat sorusu gibi işleniyor). Bu, 5→8 pasajın tek başına çözebileceği bir sorun olmayabilir; 8 pasaj
ölçümü bunu gösterecek. 13 soru küçük bir örneklem: bir soru ≈ 7,7 puan.

## 8. Modele 8 pasaj (17.12.2026) — iki sette

**Ne değişti:** `ask.ts` pasaj sayısı ortam değişkeniyle ayarlanabilir oldu (`LLM_PASSAGES`, boşsa 5; `.env.example`'a eklendi).
Varsayılan **değişmedi** (5). Ölçümde yalnız o pencerede `$env:LLM_PASSAGES = "8"` verildi.

```powershell
$env:LLM_PASSAGES = "8"
npm run eval:answer -- --set data/eval/dogrulama-seti.json --out dogrulama-yanit-8.json --delay-ms 4000
npm run eval:answer -- --set data/eval/degerlendirme-seti.json --out gun8-yanit-8pasaj.json --delay-ms 4000
```

| | Doğrulama 5 pasaj | Doğrulama 8 pasaj | 50'lik set 5 (Gün 8) | 50'lik set 8 |
|---|---|---|---|---|
| Davranış | 15/16 | 14/16 | 49/50 | 49/50 |
| Kaynak (otomatik) | 10/13 | 10/13 | 37/39 | 37/39 |
| **İnsan kontrolü** | **11/13** | **11/13** | **36/39** | **36/39** |
| Girdi token | 30.718 | 40.409 (+%32) | 83.079 | 117.075 (+%41) |

![Doğrulama seti, 8 pasaj](img/33-dogrulama-yanit-8.png) ![50'lik set, 8 pasaj](img/34-gun8-yanit-8pasaj.png)

**Elle kontrol:** 50'lik sette hiçbir sorunun durumu ya da kaynak sonucu değişmedi; sayısı değişen 5 cevaba bakıldı (m10, e08, e20, e29,
e35), yeni yanlış yok (e08 bütünleme tarihini de ekledi, alıntısı doğrulandı). e20 hâlâ "5 gün" (cumartesi notunu bu kez de vermedi),
e21 ve e18 aynı. Doğrulama setinde v05 bu kez **netleştirmeye düştü**: netleştirme kararı ilk `max(k,5)` sonuca bakıyor
(`retrieve.ts`), 8 pasajda takvim satırları kararı "müfredat sor"a çekti; v07 yine netleştirme.

**Sonuç:** 8 pasaj iki sette de doğru cevap sayısını **artırmadı**, maliyeti %32-41 artırdı ve bir davranışı bozdu →
**varsayılan 5 kalıyor.** Kalan hataların kaynağı modele giden pasaj sayısı değil, **erişim/yönlendirme**: "bitirme" geçen yönerge
soruları bitirme takvimine çekiliyor (v05, v07), e18/e20/e21'de doğru pasaj ya sıralamada geride ya da yanlış maddeyle yarışıyor.

## 9. Tanı ve düzeltme: IDF ağırlıklı anahtar sözcük sıralaması (17.12.2026)

**Tanı (`npm run search` + SQL):** v07'de doğru madde (#154) vektörde **1.**, anahtar sözcükte 179 eşleşmenin **57.**'siydi; v05'te
(#146) vektörde 1., anahtar sözcükte ilk 60 dışı. Neden: `ts_rank` terimin külliyatta ne kadar yaygın olduğuna bakmaz. 500 parçada
"bitirme" 85, "proje" 82, "teslim" 73 parçada geçerken "nüsha" 2, "ciltli" 1 parçada. "Bitirme … teslim" tekrarlayan kısa takvim
satırları iki listede orta sırada kaldığı için RRF'de (~0,030) tek listede 1. olan yönerge maddesini (1/61 ≈ 0,016) geçiyordu; ilk
sonuç tek müfredatlı takvim satırı olunca da sistem müfredat soruyordu.

**Düzeltme (`retrieve.ts` → `FILTERED_KEYWORD_SQL`):** puan = eşleşen her sorgu terimi için `ln(N / terimi içeren parça sayısı)`;
terim bir kez sayılır. Yalnız sistemin kullandığı filtreli sorgu değişti; Gün 3'ün `keywordSearch.ts` modülü aynı.
- İlk denemede 4 test kırıldı ("Ara rapor ne zaman?"): soru sözcükleri belgelerde seyrek olduğu için IDF onları en ağır terim
  yaptı ("zaman" 2 parçada) ve başlık ağırlığı (ts_rank'teki 1.0/0.4) ara sınav programının "Ara" geçen 29 başlığını öne çıkardı.
- Bu yüzden: **soru sözcükleri** (`QUESTION_WORDS`: zaman, kaç, hangi, gerekir, var, mi …; dile dayalı, ölçüm setlerine bakılmadı)
  sorgudan atılıyor; **başlık/gövde ayrımı kaldırıldı**. `npm test` 52/52.

**Erişim (model yok; `idf-erisim-*.json`):**

| Set | Hibrit Recall@3 önce → sonra | Sızıntı | Not |
|---|---|---|---|
| 50'lik | 34/39 → **36/39** | 0/27 → 0/27 | e15, e27 kazanıldı |
| Doğrulama | 10/13 → **12/13** | — | v05, v07, v13 kazanıldı; v11 4. sıraya düştü ("Yurt dışında" ↔ "Yurtdışında" farklı kök) |
| Mini (Gün 4) | 11/11 → 11/11 | 0/6 → 1/6 | m04: #3 iki ders kodlu giriş parçası — bilinen yanlış sızıntı (50'lik sette 'süreci:' ile daraltılmıştı) |

![IDF erişim, doğrulama seti](img/35-idf-erisim-dogrulama.png)

**Yanıt (gerçek model, 5 pasaj):**

| | Doğrulama seti | 50'lik set |
|---|---|---|
| Davranış | 15/16 → **16/16** | 49/50 → **50/50** |
| Kaynak (otomatik) | 10/13 → **13/13** | 37/39 → **38/39** |
| **İnsan kontrolü** | 11/13 → **13/13** | 36/39 → **37/39 (%94,9)** |

![IDF yanıt, doğrulama](img/36-idf-yanit-dogrulama.png) ![IDF yanıt, 50'lik](img/37-idf-yanit-50.png)

**Elle kontrol:** doğrulama setinin 16 cevabı tek tek okundu, hepsi `_beklenen` ile uyumlu (v05 artık yönergenin "güz döneminin 3.
haftasının son mesai günü" kuralını veriyor; v07 "üç nüsha"). 50'lik sette durumu/kaynağı/sayısı değişen cevaplar: **e18 düzeldi**
(8., 9., 10. haftalar); e16 yalnız güz tarihini verdi (doğru ama eksik; e14 gibi doğru sayıldı); m10 tek yolu verdi (doğru). e20 ("5 gün")
ve e21 değişmedi — kalan iki yanlış.

**Dürüst okuma:** tek koşu; model tarafı oynaklığı (e27 örneği) burada ölçülmedi. Ort. üretim süresi 3,0 → 5,1 sn arttı — erişim
süresi aynı (~82 ms), artış model tarafında, bu değişiklikle ilişkilendirilemez. Doğrulama seti bu düzeltmenin tanısında kullanıldı
(v05, v07); bu yüzden 13/13 artık tam bağımsız bir sınama sayılmamalı — bağımsız kanıt 50'lik setteki 36 → 37 ve sızıntının 0 kalması.

**İkinci koşu (oynaklık; kod aynı; `idf-yanit-dogrulama-2.json`, `idf-yanit-50-2.json`):**

| | 1. koşu | 2. koşu |
|---|---|---|
| Doğrulama: davranış / kaynak / insan | 16/16 · 13/13 · 13/13 | 16/16 · 13/13 · **13/13** |
| 50'lik: davranış / kaynak / alıntı reddi | 50/50 · 38/39 · 0 | 48/50 · 37/39 · 1 |
| 50'lik insan kontrolü | 37/39 (%94,9) | **36/39 (%92,3)** |

![IDF yanıt, 50'lik, 2. koşu](img/38-idf-yanit-50-2.png)

2. koşudaki farklar (elle bakıldı): **e27** reddedildi — alıntı doğru ama model cevaba kaynakta olmayan "2021 müfredatı" ifadesini
ekledi, sayı denetimi (`2021` desteksiz) haklı olarak reddetti; e27 model tarafında oynak (Gün 7'de de "..." ile düşmüştü). **e21** bu
kez "kaynaklarda yok" dedi (önce soruyu cevaplamayan cevap; ikisi de yanlış). e15/e16 bahar tarihlerini de ekledi (doğru, kaynakta
var). e20 aynı ("5 gün").

**Sonuç:** iki koşuda 50'lik set **%94,9 ve %92,3**, doğrulama seti iki kez **13/13** → %90 hedefi iki koşuda da geçildi. Kalıcı
yanlışlar e20 (şart denetimi yok) ve e21 (erişim); e27 modelin oynaklığına bağlı (güvenli tarafta: yanlış cevap değil, cevap yok).

## Ne test edildi, ne edilemedi

- Test edildi: 50 soruluk sette erişim (5 yapılandırma), yanıt (gerçek model), 10×4 tutarlılık, süre yüzdelikleri, insan kontrolü.
- Edilemedi: kaynak eşleşmesi pasaj düzeyinde otomatik değil (insan yaptı); tek model ölçüldü (hydrogen günlük 20 istek
  sınırı); flash-lite'ın günlük ücretsiz sınırı hâlâ bilinmiyor (bu oturumda 44+30+2 çağrı, 429 gelmedi).
- `npm test` bu adımda koşulmadı (yalnızca eval betikleri değişti; sistem kodu değişmedi).
