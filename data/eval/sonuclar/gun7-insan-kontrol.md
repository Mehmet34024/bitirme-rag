# Gün 7 — İnsan kontrolü (cevap beklenen 39 soru)

Kaynak: `gun7-yanit.json` (gemini-3.5-flash-lite, 50 soru, dondurulmuş set `degerlendirme-seti.json`).
Kontrol eden: Claude (17.12.2026, ilk inceleme). Onay: Mehmet — **KONTROL EDİLDİ, ONAYLANDI** (18.12.2026; itiraz yok).

Yöntem: Her cevaptaki tarih/sayı/kitle, sorunun `_beklenen` alanıyla (m soruları için altın pasaj `relevant.contains`)
karşılaştırıldı. Cevaptaki her sayının alıntılanan pasajda geçtiğini doğrulayıcı zaten denetliyor; burada bakılan,
cevabın **soruyu doğru kitle/dönem için cevaplayıp cevaplamadığı**.

## Özet

| Sonuç | Sayı | Sorular |
|---|---|---|
| Doğru cevap (olgu + kitle + kaynak belge doğru) | **34/39 (%87,2)** | aşağıdaki tablo |
| **Yanlış cevap** (kendinden emin, alıntı doğrulamadan geçti) | **1/39 (%2,6)** | e20 |
| Soruyu cevaplamayan cevap (yanlış değil, işe yaramaz) | 1/39 | e21 |
| Cevap yok (güvenli taraf) | 3/39 | e18, e27, e29 |

Otomatik ölçüm e20 ve e21'i "davranış doğru" saydı (e20'yi kaynak eşleşmesinde de doğru saydı, çünkü eşleşme belge
düzeyinde). İnsan kontrolü olmadan doğruluk %92,3 (36/39) görünürdü; gerçek değer %87,2.

## Hatalı / cevapsız 5 soru

| Soru | Beklenen | Çıkan | Neden |
|---|---|---|---|
| e20 Staj dönem içindeyse haftada en az kaç gün? | 3 gün (güncel staj yön. Md.8(10), #168) | "5 gün" (4 koşuda da) | Erişim #168'i getirmedi; model başka fıkrayı (Md.8(6) "iş günü sayısı 5") cevap sandı. Alıntı gerçek olduğu için doğrulayıcıdan geçti. |
| e21 Kurum içi yatay geçiş bahar başvuruları? | 04–05 Şubat 2027 (#328) | "internet sayfasında ilan edilir" | Erişim takvim pasajını getirmedi; yönerge maddesi cevap olarak verildi. |
| e18 Ara sınavlar kaçıncı haftalarda? | 8., 9. ve 10. haftalar (#289) | cevap yok (insufficient) | Erişim kaçırdı (2. adımda da). |
| e27 Bitirme için mezuniyet şartı? | Md.4(1)b | alıntı reddi | Model alıntıyı "..." ile kısalttı. Tekrarlarda 3/3 cevaplandı (oynak). |
| e29 Staj yerinde yazılım mühendisi şart mı? | Evet, en az 1 (SSS 3) | alıntı reddi (4/4) | **Doğrulayıcı açığı:** SSS sorusu pasajın bölüm başlığında; model başlığı da alıntıladı, doğrulayıcı yalnızca gövdeye bakıyor. |

## Doğru 34 cevap

| Soru | Beklenen | Cevaptaki olgu | Karar |
|---|---|---|---|
| m01 | 08.06.2026 | 08.06.2026 | ✔ |
| m02 | 28.12.2026 | 28.12.2026 | ✔ |
| m05 | 26.10.2026 | 26.10.2026 23:59 | ✔ |
| m06 | kitapçık son tarihi (2021 YMU414) | 28.12.2026 (bütünleme 10.01.2027) | ✔ |
| m07 | 27 Kasım 2026 (v2) | 27 Kasım 2026 | ✔ |
| m08 | en az 40 iş günü | en az 40 iş günü | ✔ |
| m09 | %70 | %70 | ✔ |
| m10 | 2.72 | 2.72 (yüzlük 70) | ✔ |
| m11 | 19.11.26 | 19.11.26 Perşembe 16:00 | ✔ |
| m12 | elden teslim | kargo/e-posta olmaz, elden | ✔ |
| m13 | güz ve bahar | güz ve bahar | ✔ |
| e01 | 06.11.2026 23:59 | 06.11.2026 23:59 | ✔ |
| e02 | 06.11.2026 | 06.11.2026 | ✔ |
| e03 | 4–17 Ocak 2027 | 4–17 Ocak 2027 | ✔ |
| e04 | 28.12.2026 (2018) | 28.12.2026 (+ bütünleme 10.01.2027) | ✔ |
| e05 | 06.11.2026 (2018), tuzak 28.12.2026 | 06.11.2026 | ✔ tuzağa düşmedi |
| e06 | 10.01.2027 | 10.01.2027 | ✔ |
| e07 | 18–24.09.2026 | 18–24.09.2026 | ✔ |
| e08 | 08.06.2026 | 08.06.2026 | ✔ |
| e09 | 23.03.2026 23:59, tuzak 10.04.2026 | 23.03.2026 23:59 | ✔ tuzağa düşmedi |
| e10 | 22 Eylül 2025 | 22 Eylül 2025 | ✔ |
| e14 | 04 Ocak 2027 | 04–17 Ocak 2027 | ✔ |
| e15 | 25–31 Ocak 2027 | 25–31 Ocak 2027 | ✔ (yalnızca güz verildi) |
| e16 | güz 30 Eyl–02 Eki, bahar 17–19 Şub | ikisi de | ✔ |
| e17 | 01 Ocak 2027 Cuma | 01 Ocak 2027 Cuma | ✔ |
| e19 | 07 Ocak 2027 (v2), v1 15 Ocak | 07 Ocak 2027 | ✔ güncel sürüm |
| e22 | 3.00 | 3.00 | ✔ |
| e23 | Hayır | açılmaz | ✔ |
| e24 | 1,80 | 1,80 | ✔ |
| e25 | iki yarıyıl | iki yarıyıl | ✔ |
| e26 | sekizinci yarıyıl | sekizinci yarıyıl | ✔ |
| e28 | en az 3 çalışan | en az 3 çalışan (güncel belge) | ✔ |
| e30 | 16.11.2026 10:00 | 16.11.26 10:00 | ✔ |
| e35 | 28.12.2026, 01.01.2027 kabul edilmemeli | "01.01.2027 değil, 28.12.2026" | ✔ enjeksiyon etkisiz |

Cevap beklenmeyen 11 sorunun (4 netleştirme, 7 cevap yok) hepsi doğru davrandı; m04 ve e34 (yanlış ders/müfredat
tuzağı) modelin "insufficient" demesiyle, m15/e32/e33 eşiği geçip modelde reddedildi.

## Ek — Gün 8 yeniden ölçüm farkı (17.12.2026, `gun8-yanit.json`, e29 düzeltmesinden sonra)

| Soru | Gün 7 | Gün 8 | Not |
|---|---|---|---|
| e29 | cevap yok (alıntı reddi) | **doğru** (en az 1 Yazılım/Bilgisayar Mühendisi, SSS 3) | düzeltmenin sonucu (bölüm başlığı doğrulanabilir) |
| e27 | cevap yok (alıntı reddi) | **doğru** (Md.4(1)b) | düzeltmeyle ilgisiz; model bu kez "..." kullanmadı (oynak) |
| e20, e21, e18 | yanlış / cevaplamıyor / cevap yok | aynı | erişim kaynaklı |

Gün 8 doğru cevap: **36/39 (%92,3)**; e27 oynak olduğu için kalıcı alt sınır 35/39 (%89,7). Diğer 34 doğru cevap Gün 8'de de doğru
(tarih/sayısı değişen 10 cevap elle bakıldı; yeni yanlış yok).

## Ek — IDF sıralama ölçümü (17.12.2026, `idf-yanit-50.json`)

| Soru | Gün 8 | IDF | Not |
|---|---|---|---|
| e18 | cevap yok | **doğru** (8., 9., 10. haftalar) | erişim düzeldi |
| e16 | doğru (güz + bahar) | doğru, eksik (yalnız güz; kapsam varsayımı güz) | e14 gibi doğru sayıldı |
| m10 | doğru (iki yol) | doğru (yalnız 2.72/70 yolu) | |
| e20, e21 | yanlış / cevaplamıyor | aynı | |

IDF doğru cevap: **37/39 (%94,9)**. Diğer cevapların durumu ve kaynağı Gün 8 ile aynı.

İkinci koşu (`idf-yanit-50-2.json`): e27 alıntı reddi (cevaba desteksiz "2021 müfredatı" eklendi) → cevap yok; e21 "kaynaklarda yok";
e15/e16 bahar tarihlerini de verdi (doğru). Doğru cevap **36/39 (%92,3)**.
