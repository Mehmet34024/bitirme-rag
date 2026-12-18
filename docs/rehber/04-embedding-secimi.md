# Rehber 4 — Embedding modeli seçimi (Gün 3)

> Durum: **KARAR VERİLDİ (Mehmet, 15.12.2026): BAAI/bge-m3.** Gerekçe aşağıda (öneri formu: "Türkçe destekleyen çok dilli embedding modeli, gerekçeli seçilir").

## 1. Ne arıyoruz?

| Ölçüt | Neden önemli |
|---|---|
| Türkçe **erişim** (retrieval) başarımı | Projenin ana işi doğru parçayı bulmak. Genel ortalama değil, retrieval puanı esas alındı |
| Lisans | Açık kaynak ve ticari/akademik kullanıma serbest olmalı; erişim onayı (gated) gerektirmemeli |
| Boyut (parametre) | Dizüstü bilgisayarda, CPU'da da makul sürede çalışmalı |
| Vektör boyutu | pgvector'de HNSW indeksi `vector` tipi için **en fazla 2.000** boyut alır (`halfvec` 4.000). Kaynak: pgvector README |
| Bağlam uzunluğu | Parçalarımız ≤ 1.500 karakter; model bunu kesmeden almalı |
| Node.js'te çalışabilme | Sorgu anında API (Node) soruyu aynı modelle vektöre çevirmeli. ONNX sürümü varsa bu kolaylaşır |

## 2. Adaylar (doğrulanmış bilgiler)

Lisans, parametre sayısı ve ONNX dosyası: Hugging Face model API'si. Vektör boyutu ve bağlam: modelin `config.json` dosyası (15.12.2026'da okundu).
Türkçe puanlar: **TR-TEB** (LREC 2026, TÜBİTAK BİLGEM, 45 model).

| Model | Lisans | Parametre | Vektör | Bağlam (token) | ONNX | TR-TEB retrieval | TR-TEB ortalama |
|---|---|---|---|---|---|---|---|
| **BAAI/bge-m3** | MIT | 568M | 1024 | 8192 | var | **59,30** | 63,76 |
| intfloat/multilingual-e5-large | MIT | 560M | 1024 | 512 | var | 58,57 | 62,61 |
| intfloat/multilingual-e5-base | MIT | 278M | 768 | 512 | var | (tabloda okunamadı) | — |
| Qwen/Qwen3-Embedding-0.6B | Apache-2.0 | 596M | 1024 | 32768 | yok | (tabloda okunamadı) | — |
| Alibaba-NLP/gte-multilingual-base | Apache-2.0 | 305M | 768 | 8192 | yok | (tabloda okunamadı) | — |
| Qwen3-Embedding-8B (karşılaştırma için) | Apache-2.0 | 7,6B | 4096 | 40960 | — | 59,62 | 64,58 |
| google/embeddinggemma-300m | Gemma (onaylı erişim) | 303M | — | — | — | — | — |

![bge-m3 model kartı: License mit, ONNX, xlm-roberta](img/07-bge-m3-model-karti.jpg)

**Görüntüde neye bakmalı:** Etiketlerde `License: mit` (serbest lisans), `ONNX` (Node.js'te çalıştırılabilir dosya var), `xlm-roberta` (mimari; multilingual-e5 ile aynı aile) ve `sentence-transformers` (Python'da tek satırla yüklenir).

## 3. Öneri: **BAAI/bge-m3**

1. **Türkçe erişimde en iyi orta boy model:** TR-TEB retrieval 59,30. 7,6 milyar parametreli Qwen3-8B'den (59,62) yalnızca 0,32 puan geride, ama ondan ~13 kat küçük.
2. **Lisans MIT**, erişim onayı yok.
3. **1024 boyut:** pgvector HNSW sınırının (2.000) altında; `vector` tipi ve mevcut şemamız olduğu gibi kullanılır.
4. **8192 token bağlam:** 1.500 karakterlik parçalar hiç kesilmez. multilingual-e5'in 512 token sınırında Türkçe uzun parçalar kesilme riski taşır.
5. **Önek gerekmez:** multilingual-e5 "query: " / "passage: " önekleri ister; unutulursa başarım düşer.
6. **ONNX dosyası var:** Sorgu anında Node.js'te çalıştırma seçeneği açık.

**Elenenler:**
- **Qwen3-8B:** 4096 boyut HNSW `vector` sınırını aşar; dizüstünde ağır. Kazancı yalnızca +0,32 puan.
- **embeddinggemma:** Gemma kullanım şartları ve onaylı erişim gerektiriyor.
- **gte-multilingual-base:** Özel mimari (`GteModel`), uzaktan kod çalıştırma (`trust_remote_code`) gerektiriyor; ONNX yok.
- **Qwen3-0.6B:** Türkçe retrieval puanını doğrulayamadım; ONNX yok.

## 4. Doğrulanamayanlar ve riskler

- TR-TEB tablosunun küçük model satırlarını (e5-base, Qwen3-0.6B, gte) PDF görüntüleyicide okuyamadım. Bu yüzden onları puanla değil, diğer ölçütlerle eledim.
- Benchmark çevrilmiş ve genel veri setleri üzerinde yapılmış; **bizim belgelerimizdeki gerçek başarım ölçülmeli.** Gün 4 kontrol noktası: 15 soruluk mini sette Recall@3 ≥ %70.
- Hız (parça/saniye) bu bilgisayarda henüz ölçülmedi.

Kaynaklar: [TR-TEB (LREC 2026)](https://aclanthology.org/2026.lrec-1.862/), [bge-m3](https://huggingface.co/BAAI/bge-m3), [multilingual-e5-large](https://huggingface.co/intfloat/multilingual-e5-large), [Qwen3-Embedding](https://github.com/qwenlm/qwen3-embedding), [pgvector README](https://github.com/pgvector/pgvector).
