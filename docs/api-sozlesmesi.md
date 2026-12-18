# API Sözleşmesi — v1

Taban yol: `/api/v1` · Biçim: JSON (UTF-8) · Kimlik doğrulama: yok (yerel/demo).
Bu dosya arayüz ile API arasındaki tek sözleşmedir; değişiklik önce burada yapılır.

## Ortak tipler

```ts
type Term = "guz" | "bahar" | "yaz";
type Curriculum = "2021" | "2018";
type CourseCode = "YMU401" | "YMU414";          // Bitirme I / Bitirme II

interface QueryContext {                           // hepsi isteğe bağlı
  academicYear?: string;                           // "2026-2027"
  term?: Term;                                     // academicYear ile birlikte verilir
  curriculum?: Curriculum;
  course?: CourseCode;
}

interface Citation {
  documentId: string;
  title: string;
  url: string;                                     // resmî bağlantı
  publishedAt: string | null;                      // "YYYY-MM-DD"
  section: string | null;                          // başlık / madde / tablo satırı
  pageFrom: number | null;
  pageTo: number | null;
  status: "guncel" | "eski";
  quote: string;                                   // pasajdan birebir alıntı
  quoteVerified: boolean;                          // alıntının pasajda geçtiği otomatik doğrulandı mı
}
```

## POST `/ask` — soru sor

İstek:
```json
{ "question": "Birinci ara rapor ne zaman?", "context": { "curriculum": "2021", "course": "YMU401" } }
```
Kurallar: `question` 3–500 karakter (kırpılır). `context` verilmezse dönem **bugünün geçerli dönemi** kabul edilir ve cevapta bu varsayım belirtilir.

Cevap `200` — `status` alanı üç durumdan biridir:

```jsonc
// (a) bilgi tam
{
  "status": "answered",
  "answer": "2021 müfredatında 2026-2027 Güz döneminde Bitirme I'i alan öğrenciler için birinci ara raporun danışmana son teslim tarihi 28.12.2026'dır.",
  "citations": [ /* Citation[] — en az 1 */ ],
  "assumptions": ["Dönem belirtilmediği için 2026-2027 Güz (güncel) esas alındı."],
  "traceId": "uuid",
  "timingsMs": { "retrieval": 120, "generation": 900, "total": 1050 }
}

// (b) bilgi eksik → netleştirme
{
  "status": "needs_clarification",
  "clarification": {
    "question": "Hangi müfredata tabisiniz?",
    "missing": ["curriculum"],                     // QueryContext alan adları
    "options": [ { "field": "curriculum", "value": "2021", "label": "2021 müfredatı" },
                 { "field": "curriculum", "value": "2018", "label": "2018 müfredatı" } ]
  },
  "traceId": "uuid",
  "timingsMs": { "retrieval": 80, "total": 85 }
}

// (c) uygun kayıt yok
{
  "status": "no_verified_answer",
  "message": "İlgili belgelerde bu soru için doğrulanmış bir cevap bulunamadı.",
  "reason": "no_matching_source",                  // no_matching_source | insufficient_evidence | quote_verification_failed
  "suggestedSources": [ /* Citation[] — olabilir, boş olabilir */ ],
  "traceId": "uuid",
  "timingsMs": { "retrieval": 90, "total": 95 }
}
```
Netleştirme akışı: istemci aynı `question`'ı, seçilen değerleri `context`'e ekleyerek tekrar gönderir. Sunucu oturum tutmaz.

## POST `/search` — yalnızca erişim (değerlendirme ve hata ayıklama)

İstek: `{ "query": "...", "context": QueryContext, "mode": "vector" | "keyword" | "hybrid", "k": 3 }` (`k` 1–20, varsayılan 3)
Cevap `200`: `{ "results": [ { "chunkId": 1, "documentId": "...", "score": 0.83, "text": "...", "section": "...", "pageFrom": null } ], "filtersApplied": {...}, "timingsMs": {...} }`

## GET `/documents` · GET `/documents/:id`

Koleksiyondaki belgelerin metaverisi (`documents` tablosu alanları, camelCase). Bulunamazsa `404`.

## GET `/traces/:traceId`

Bir sorunun baştan sona izi: uygulanan filtreler, aday pasajlar ve skorları, elenenler ve nedenleri, seçilen kaynak, alıntı doğrulama sonucu. Bulunamazsa `404`.

## GET `/health`

`200 { "status": "ok", "db": "ok", "llm": "ok" | "unconfigured" }` · bağımlılık yoksa `503` aynı gövdeyle.

## Hatalar

Gövde her zaman: `{ "error": { "code": "VALIDATION_ERROR", "message": "insan okunur açıklama", "details": {} } }`

| HTTP | code | Ne zaman |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Eksik/geçersiz alan, boş soru, bilinmeyen `context` değeri |
| 404 | `NOT_FOUND` | Belge / iz yok |
| 413 | `PAYLOAD_TOO_LARGE` | Gövde > 16 KB |
| 429 | `RATE_LIMITED` | İstek sınırı (`Retry-After` başlığı) |
| 500 | `INTERNAL_ERROR` | Beklenmeyen hata (ayrıntı loglanır, istemciye sızmaz) |
| 503 | `DEPENDENCY_UNAVAILABLE` | Veritabanı veya dil modeli erişilemez |
| 504 | `UPSTREAM_TIMEOUT` | Dil modeli zaman aşımı |

Not: "Cevap bulunamadı" bir hata değildir; `200` + `no_verified_answer` döner.
