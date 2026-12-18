# Rehber 8 — Dil modeli seçimi (Gün 5 araştırması, 16.12.2026)

**Görev:** Erişimin bulduğu 3–5 pasajdan (~3.000 girdi token'ı) kısa Türkçe cevap üretmek; yalnızca pasaja dayanmak, kaynak
göstermek, alıntıları doğrulanabilir vermek, pasajdaki talimatları yok saymak. Zor bir akıl yürütme işi değil; **sadakat** ve
**Türkçe** önemli.

## 1. Adaylar (fiyatlar resmî sayfalardan, 16.12.2026)

| Aday | Girdi / Çıktı ($ / 1M token) | Soru başına* | Not |
|---|---|---|---|
| Claude Haiku 5.5 (`claude-haiku-5-5`) | 0,10 / 0,50 (≤100K istem) | ~$0,0005 | En ucuz Claude |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | 2 / 10 | ~$0,009 | |
| Claude Opus 5.5 (`claude-opus-5-5`) | 4 / 20 | ~$0,018 | Düşünme kapatılamaz (gecikme) |
| Gemini 3.5 Flash-Lite | ücretsiz katman / ücretli 0,30 / 2,50 | $0 – ~$0,002 | Ücretsiz katmanda içerik "ürün geliştirmede kullanılır" |
| Gemini 3.6 / 3.8 Flash | ücretsiz / 0,75 / 3,75 → **1 Ocak 2027'den itibaren 1,50 / 7,50** | | Fiyat ay sonunda ikiye katlanıyor |
| Açık model, yerel (Ollama, ör. Qwen3-8B / Gemma) | $0 | $0 | RTX 4050 **6 GB VRAM**: ~8B 4-bit sığar, 12B+ CPU'ya taşar (yavaş) |

\* 3.000 girdi + 300 çıktı token'ı varsayımı (tahmin; gerçek sayı ölçülecek). 50 soruluk set × 10 tekrar = 500 çağrı:
Haiku ~$0,25, Sonnet ~$4,5, Opus ~$9.

**Hesap koşulu:** Claude API'de ücretsiz katman yok, en az $5 kredi alınır (resmî fiyat sayfası). Gemini ücretsiz katmanı kart istemez
ama hız sınırlı ve içeriği eğitim/ürün için kullanabilir (belgelerimiz kamuya açık, sorular kişisel veri içermemeli).

## 2. Proje gereksinimine göre özellik farkı

| Gereksinim (öneri formu) | Claude | Gemini | Yerel açık model |
|---|---|---|---|
| Alıntı doğrulama (kapsam 6) | **Citations API:** pasajlar `document` bloğu olarak verilir, cevap `cited_text` + karakter aralığıyla döner → doğrulama birebir alt dize kontrolü | Yerleşik eşdeğerini doğrulamadım; JSON çıktıyla biz isteriz | JSON ile biz isteriz, uyum modele bağlı |
| Prompt enjeksiyonu savunması (iyileştirme e) | Belge metni ayrı `document` bloğunda (talimattan ayrık) | Sistem talimatı + ayrı bölüm | Aynı, ama küçük modeller talimata daha az uyar |
| Yapılandırılmış çıktı | `output_config.format` (Citations ile **birlikte kullanılamaz**, 400) | var | modele bağlı |

## 3. Türkçe kalite kanıtı (dürüst durum)

- **TurkBench** (arXiv 2601.07020, 27 açık model): en iyiler DeepSeek-V3.1 94,9, Qwen3-235B-Instruct 94,5; 6 GB'a sığan
  boyutlarda Qwen2.5-7B-Instruct 61,8, Llama-3.1-8B 71,9, gemma-2-9b-it 73,6. **Kapalı modeller (Claude, Gemini) ölçülmemiş.**
  Tablonun sütun hizası belirsiz (Qwen3-14B 32,1 tutarsız görünüyor) → bu sayılar yön gösterir, kesin değil.
- **Cetvel** (EACL 2026): 33 açık model; kapalı model yok.
- Claude ve Gemini için güvenilir, güncel bir Türkçe RAG ölçümü **bulamadım**. Bu yüzden seçim kendi mini setimizde ölçülmeli.

## 4. Öneri

1. **Ana model: Claude** — tek gerekçe kalite değil, Citations API'nin "alıntı doğrulama" gereksinimini doğrudan karşılaması
   (model alıntıyı kendi sözcükleriyle değil pasajdaki karakter aralığıyla verir; biz yine de alt dize kontrolü yaparız).
2. **Hangi Claude:** Haiku 5.5 / Sonnet 5.5 / Opus 5.5'i mini set (15 soru) üzerinde ölç: davranış doğruluğu (m04, m15 dahil),
   alıntı doğrulama geçme oranı, gecikme, maliyet. Toplam deneme maliyeti < $1. Sonuca göre karar.
3. **Açık model denemesi** (kesim sırası 3): Ollama + ~8B Türkçe-yetkin model, ana hedef bittikten sonra aynı setle karşılaştırma.
4. Gemini: ücretsiz katman cazip ama alıntı doğrulama için yerleşik destek doğrulanmadı ve Flash fiyatı 1 Ocak'ta ikiye katlanıyor
   → yedek seçenek.

## Kaynaklar
- Claude fiyatları: https://platform.claude.com/docs/en/about-claude/pricing
- Gemini fiyatları: https://aistudio.google.com/docs/pricing
- TurkBench: https://arxiv.org/html/2601.07020v2 (liderlik tablosu: https://huggingface.co/turkbench)
- Cetvel: https://aclanthology.org/2026.eacl-long.46
- Yerel donanım: `nvidia-smi` → RTX 4050 Laptop 6141 MiB; RAM 15,6 GB; i7-13650HX.

## 5. KARAR (Mehmet, 16.12.2026): ücretsiz yol

- **Ana model: Gemini API ücretsiz katmanı.** Türkiye desteklenen bölgeler listesinde (resmî liste:
  https://ai.google.dev/gemini-api/docs/available-regions, "Türkiye" satırı doğrulandı). Ücretsiz katmanda içerik Google'ın ürün
  geliştirmesinde kullanılır: belgelerimiz kamuya açık; kullanıcı sorusu kişisel veri içermemeli (arayüzde not düşülecek).
- Ücretsiz katmanda olan metin modelleri (fiyat sayfası): Gemini 4 Hydrogen, 3.8 Flash, 3.6 Flash, 3.5 Flash-Lite, 3.1 Flash-Lite,
  3 Flash Preview, 2.5 Flash-Lite. Hangisi: mini sette en az ikisi ölçülüp seçilecek.
- Model başına ücretsiz hız sınırları (RPM/RPD) resmî belgede tablo hâlinde değil, AI Studio'da proje bazında gösteriliyor
  (https://ai.google.dev/gemini-api/docs/rate-limits) → anahtar alınınca oradan okunup buraya yazılacak. Sınır proje başınadır.
- **Karşılaştırma: yerel açık model** (Ollama, ~8B) — öneri formundaki "açık model denemesi"; ana hedef bittikten sonra.
- Kod sağlayıcıdan bağımsız yazılacak (tek arayüz): ücretsiz koşullar değişirse sağlayıcı değişimi tek dosya.
