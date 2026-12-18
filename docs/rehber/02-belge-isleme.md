# Rehber 2 — Belgeleri metne çevirme (Gün 2)

Amaç: 14 resmî belgeyi (HTML + PDF) **kaynağını kaybetmeden** metne çevirmek. Her metin parçası nereden geldiğini (sayfa, madde, tablo satırı) bilmeli; çünkü sistem cevap verirken alıntı ve kaynak gösterecek.

---

## 1. Belge listesi nerede?

`data/sources/documents.json` — her belge için meta veri:

| Alan | Örnek | Neden var |
|---|---|---|
| `id` | `fu-akademik-takvim-2026-27` | Diğer tablolar bu kimlikle bağlanır |
| `url` | `https://www.firat.edu.tr/documents/1793974235.pdf` | Cevaptaki kaynak bağlantısı |
| `docType` | `takvim` / `yonerge` / `yonetmelik` / `diger` | Ayrıştırma yöntemi ve filtre |
| `status` | `guncel` / `eski` | Eski belge güncel soruya cevap olmasın |
| `validFrom` / `validUntil` | `2026-11-06` / `2027-10-03` | "Bugün hangi belge geçerli?" sorusu |
| `validUntilNote` | "Belgede bitiş yok; son takvim kalemi esas alındı." | Çıkarım yapılan yerler açıkça yazılır |
| `contentSha256` | `90ba31…` | Dosya değişirse fark edilir |
| `rawPath` | `data/raw/pdf/fu_1720427028.pdf` | İndirilen ham dosya |

**Kural:** Belgede yazmayan tarih uydurulmaz → `null` + not.

---

## 2. Ayrıştırıcıyı çalıştırmak

```powershell
cd C:\Users\mehme\dev\bitirme-rag
.venv\Scripts\python -I ingest\parse.py                 # 14 belgenin hepsi
.venv\Scripts\python -I ingest\parse.py yazmf-staj-sss  # tek belge
```
Gerçek çıktı:
```
yazmf-2026-27-guz-bitirme-takvimi: 17 segment, 14425 karakter
fu-lisans-egitim-ogretim-yonetmeligi: 51 segment, 35851 karakter
fu-akademik-takvim-2026-27: 61 segment, 10853 karakter
yazmf-ara-sinav-2026-27-guz: 30 segment, 2867 karakter
... (14 belge)
```
Sonuç: `data/parsed/<id>.json` (git'e girmez; ham dosyadan her zaman yeniden üretilir).

`-I` ne demek: Python'u "yalıtılmış" modda çalıştırır; indirilen klasörlerdeki olası `.py` dosyaları yanlışlıkla yüklenmez.

---

## 3. Belge türüne göre üç yöntem

### a) Yönetmelik / yönerge PDF'leri → madde madde
```
§ İKİNCİ BÖLÜM — Ortak Hükümler / MADDE 6 – Başvuru şartları   (sayfa 2-3)
MADDE 6- (1) Yatay geçiş başvuru şartları bu Yönergede yer alan esaslar çerçevesinde ...
```
- `MADDE n-` satırı yeni bölüm başlatır; hemen üstündeki kısa satır ("Başvuru şartları") madde adıdır.
- Sayfaların yarısından fazlasında tekrarlanan üst/alt bilgi satırları (sayfa no, logo yazısı) atılır.
- Metin içi atıf ("Madde 4'de belirtilen…") yeni madde sayılmaz: yalnızca büyük harf `MADDE` + tire.

**Neden madde madde:** Öğrenci "staj kaç gün?" diye sorunca cevap "Staj Yönergesi Madde 8 (1)" diye kaynak göstermeli.

### b) Takvim PDF'leri → tablo satırı satırı
```
KURUMİÇİ YATAY GEÇİŞLER — Başvuru dönemi: Güz yarıyılı başlangıç: 17 Ağustos 2026 (P.tesi);
Güz yarıyılı bitiş: 19 Ağustos 2026 (Çarş.); Bahar yarıyılı başlangıç: 04 Şubat 2027 (Perş.); ...
```
- pdfplumber `find_tables()` her hücrenin **konumunu** (x koordinatı) verir; değer hücresi altında durduğu başlığa ("Güz yarıyılı / başlangıç") eşlenir.
- İki sütunu kaplayan birleşik hücre (ör. "son tarih") → yalnızca üst başlık: `Güz yarıyılı: 07 Eylül 2026`.
- Dikey yazılmış grup adları ters ve harf harf gelir (`İ Z E K R E M`); harf kümesi bilinen 4 başlıkla eşlenir → `MERKEZİ YATAY GEÇİŞLER`.
- Tablo güvenilmezse (başlık yok / etiketi kaybolmuş satır) o sayfa düz metin alınır → resmî tatiller sayfası böyle.
- Ara sınav programı: sütun başlığı tarihtir (`20.11.26 cum`), 2 başlık satırı `documents.json`'da `tableHeaderRows: 2` ile belirtildi.

### c) HTML sayfaları
- Ana içerik `div.index-content-info` içinden alınır (menü, alt bilgi atılır).
- Tablolar `rowspan/colspan` açılarak satır satır; sütun adları ilk satırdan (2021 Bitirme II / 2021 Bitirme I / 2018).
- S.S.S. sayfasında her "1) …" sorusu ayrı bölüm.

---

## 4. Kontroller ve bulunan sorunlar

| Kontrol | Sonuç |
|---|---|
| 14 belge çevrildi mi | Evet, hatasız |
| Yönerge/yönetmeliklerde her `MADDE n` bölüm başlığı oldu mu | 7 belgede metindeki tüm maddeler = bulunan maddeler |
| Bozuk karakter (`�`, `(cid:…)`) | 0 |
| Takvim satırları ham tabloyla aynı mı | Elle karşılaştırıldı: iki 2026-27 sürümü + ara sınav (5 ders) |
| Sürüm farkları korunuyor mu | Kesin kayıt bitişi 30 Kasım (13.07 sürümü) → 27 Kasım (06.11 sürümü); Staj Yönergesi Md.8 (10) yalnız güncelde |
| Testler | `npm test` 12/12 |

Düzeltilenler ve nedenleri:
1. **Bitişik kelimeler** ("FIRATÜNİVERSİTESİ"): bazı PDF'lerde harf aralığı dar. `extract_text(x_tolerance=1.5)` ile çözüldü (varsayılan 3).
2. **`I` → `İ`** (06.11 takvimi): PDF'in yazı tipi tablosu hatalı; yalnızca doğrulanmış 5 büyük harf sözcük düzeltilir (FIRAT, YILI, YARIYILI, KURUMLARARASI, AÇIKLAMALAR). İki sürüm sözcük sözcük karşılaştırılarak bulundu.
3. **"Yariyili"**: Python'un `.title()` fonksiyonu Türkçe `I/ı` kuralını bilmez → kendi `tr_lower` / `tr_capitalize` fonksiyonlarımız.
4. **Formül harfleri** (`𝑃𝑢𝑎𝑛𝚤`): Unicode matematik harfleri NFKC ile normal harfe (`Puanı`). Not: kesirli formülün yapısı düz metinde kayboluyor (yatay geçiş Md. puan formülü).
5. **Test kırıldı → veri hatası bulundu:** ara sınav programının `validUntil` alanı boştu; seçici onu "süresiz geçerli güz dönemi" sandı. Son sınav günü (24.11.2026) yazıldı, test yeniden geçti.
6. **Kaynakta yazım hatası:** Staj Yönergesi Md.8'de fıkra "(4)" değil "4)" yazılmış (iki sürümde de). Metin çıktıda tam; ayrıştırıcı hatası değil.
