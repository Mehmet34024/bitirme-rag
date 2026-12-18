# Rehber 3 — Parçalama (chunking) (Gün 3)

**Girdi:** `data/parsed/<id>.json`, yani `ingest/parse.py` çıktısı (madde, tablo satırı ve metin segmentleri).
**Çıktı:** `data/chunks/<id>.json`, yani embedding'e girecek parçalar. Klasör `.gitignore`'da; ham dosyadan her zaman yeniden üretilir.
**Kod:** `ingest/chunk.py`. **Test:** `ingest/test_chunk.py`.

```powershell
npm run ingest:parse     # gerekirse: ham HTML/PDF -> data/parsed
npm run ingest:chunk     # data/parsed -> data/chunks
npm run test:ingest      # Python testleri
```

---

## 1. Neden parçalıyoruz?

Embedding modeli bir metni tek bir vektöre çevirir. Metin çok uzunsa (30 maddelik bir yönetmelik gibi) vektör "her şey hakkında biraz" olur ve arama isabeti düşer. Metin çok kısa ya da yanlış yerden kesilmişse ("MADDE 4-" tek başına) anlamı kaybolur.
**İyi parça:** Tek bir konuyu anlatır, kendi başına okunur ve nereden geldiği bellidir (belge, bölüm, sayfa).

## 2. Kurallar

| Kural | Ne yapar | Neden |
|---|---|---|
| Madde = parça | Her MADDE ya da tablo satırı ayrı parça olur | Resmî belgelerde anlam birimi maddedir; cevapta "Md. 8" diye kaynak gösterebiliriz |
| En fazla 1.500 karakter | Uzun madde önce **fıkra** "(1) (2)…", sonra paragraf, sonra cümle sınırından bölünür | Çok dilli embedding modellerinin ~512 token sınırının altında kalır (Türkçede 1.500 karakter ≈ 350–450 token) |
| Birebir dilim | Parça metni kaynaktan kesilir, yeniden yazılmaz | **Alıntı doğrulama** (Gün 5) cevaptaki ifadeyi bu metinde arayacak |
| Atıf kesmez | "…(5) nci fıkrası…" gibi sıra dışı numarada kesilmez | Yalnızca (1)→(2)→(3) sırası fıkra başlangıcıdır |
| Takvim sütunu = parça | Bitirme takvimi satırı müfredat/ders sütunlarına bölünür | **28.12.2026 tuzağı** (aşağıda) |
| Ekler ayrılır | Son maddeye yapışmış form ekleri (UME Md.20) ayrı "EK" parçası olur | Yürütme maddesi ile değerlendirme formu karışmaz |
| Başlık atlanır | "İzinli Sayılma, Kayıt Sildirme…" gibi cümlesiz ara başlıklar parça olmaz | Bilgi taşımaz, aramada gürültü yapar |

**Embedding girdisi parçada saklanmaz.** Yükleme adımında "belge adı + bölüm + metin" olarak üretilecek. Böylece "YMÜ403 … Sınıflar: Proje" gibi kısa satırlar da hangi belgeye ait olduklarını taşır, `text` alanı ise saf kalır.

## 3. Çalıştırma

![Parçalama çıktısı](img/04-parcalama-calistirma.png)

**Görüntüde neye bakmalı:**
- **`17 segment -> 34 parça` (bitirme takvimleri):** 16 tablo satırı, 3 sütuna bölündü. "-" hücreler atıldı, giriş metni de paragraflardan bölündü.
- **`61 segment -> 61 parça` (akademik takvimler):** Sütunlar "Güz/Bahar yarıyılı" olduğu ve müfredat içermediği için satırlar bütün kaldı.
- **`en uzun` sütunu:** Hiçbiri 1.500'ü aşmıyor (en uzun 1.497, UME eki).
- **TOPLAM: 500 parça** (14 belge).

## 4. Testler

![Parçalama testleri](img/05-parcalama-testleri.png)

14 test, üç grupta:
- **ColumnMetaTest:** Sütun adından müfredat ve ders kodu çıkarılıyor. Güz ve Bahar duyurularındaki farklı yazımlar ("Projesi–II" / "Projesi – II") da tanınıyor.
- **SplitTest:** Bölme sınırları. "MADDE 7- (1)" başlığı ilk fıkradan kopmuyor, atıflarda kesilmiyor, parçalar birleşince kaynak metnin aynısı çıkıyor.
- **RealDataTest:** Gerçek `data/chunks` üzerinde iki kontrol. Her parça kaynakta birebir var mı ve 28.12 tuzağı. `data/chunks` yoksa bu grup atlanır.

## 5. Asıl kazanç: 28.12.2026 tuzağı

![28.12.2026 içeren parçalar](img/06-tuzak-28-12-parcalari.png)

Aynı takvimde aynı tarih iki farklı anlama geliyor. Parçalamadan önce üç sütun tek metindeydi; "ara rapor ne zaman?" sorusu kitapçık satırını da getirebilirdi.
Şimdi her parça kendi etiketini taşıyor:

| Parça | curricula | courseCodes | Anlamı |
|---|---|---|---|
| Birinci ara rapor … 28.12.2026 | 2021 | YMU401 | Bitirme I'i ilk kez alan veya yeniden başlayan → **ara rapor** |
| Kitapçık teslimi … 28.12.2026 | 2021 | YMU414 | Bitirme II alan → **kitapçık** |
| Kitapçık teslimi … 28.12.2026 | 2018 | (boş) | 2018 müfredatı → **kitapçık** |

Gün 4'te erişim önce bu alanlara göre süzecek (öğrenci 2021 ve YMÜ401 ise yalnızca ilk satır aday olur), sonra anlamsal arama yapacak.
2018 müfredatının ders kodu belgede yazmadığı için **boş bırakıldı, uydurulmadı.**
YMU401 ve YMU414 kodları takvimin kendi giriş metninden alındı ("YMÜ401 Bitirme Projesi I", "YMÜ414 Bitirme Projesi II").

## 6. Ayrıştırıcıda yapılan küçük değişiklik

`parse.py` HTML tablolarında satırı yalnızca düz metin olarak veriyordu; PDF tablolarındaki gibi yapılandırılmış `row` (etiket + sütun → değer) yoktu. Bu alan eklendi ve `PARSER_VERSION` 2 oldu.
**Doğrulama:** Yeniden üretilen 14 dosyada metin alanları eski çıktıyla karşılaştırıldı, **fark 0** çıktı. Yalnızca `row` alanı eklendi.

## 7. Bilinen sınırlar

- Belge başı künye parçaları ("Senato Karar No: … Sayfa: 1/3") parça olarak kaldı. Bazılarında ilk yayın tarihi gibi işe yarar bilgi var.
- UME form ekleri tablo yapısını kaybetmiş düz metin. Soru-cevapta düşük öncelikli; kaynak gösterimi için yeterli.
- `token_count` henüz boş. Embedding modeli seçilince o modelin tokenizer'ıyla doldurulacak.
