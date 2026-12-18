-- 001_init.sql — temel şema (belgeler, pasajlar, gömmeler, sorgu izi)
-- Tam metin araması (Türkçe normalizasyon) ve vektör indeksleri model seçimi
-- kesinleşince ayrı migration ile eklenir (Gün 3).

CREATE EXTENSION IF NOT EXISTS vector;

-- Belge düzeyi: kaynak ve geçerlilik metaverisi
CREATE TABLE documents (
  id              text PRIMARY KEY,                 -- okunur kimlik, ör. 'yazmf-2026-27-guz-bitirme-takvimi'
  title           text NOT NULL,
  url             text NOT NULL UNIQUE,             -- resmî bağlantı (kullanıcıya gösterilir)
  source_page_url text,                             -- belgenin bağlantı verildiği sayfa
  doc_type        text NOT NULL CHECK (doc_type IN ('duyuru','takvim','yonetmelik','yonerge','sablon','diger')),
  format          text NOT NULL CHECK (format IN ('html','pdf')),
  published_at    date,                             -- sayfada yazan yayın tarihi
  academic_year   text CHECK (academic_year ~ '^\d{4}-\d{4}$'),   -- '2026-2027'
  term            text CHECK (term IN ('guz','bahar','yaz')),
  curricula       text[] NOT NULL DEFAULT '{}',     -- {'2021','2018'}; boş = müfredattan bağımsız
  audience        text,                             -- serbest açıklama
  status          text NOT NULL CHECK (status IN ('guncel','eski')),
  valid_from      date,
  valid_until     date,
  retrieved_at    timestamptz NOT NULL,
  content_sha256  text NOT NULL,                    -- ham dosyanın özeti (değişiklik tespiti)
  raw_path        text NOT NULL,                    -- data/raw altındaki önbellek
  CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from)
);

-- Pasaj düzeyi: alıntı doğrulama ve kaynak gösterimi bu tablodan yapılır
CREATE TABLE chunks (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id    text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  ordinal        int  NOT NULL,                     -- belge içi sıra
  text           text NOT NULL,                     -- özgün metin (alıntı doğrulama buna karşı)
  section_title  text,                              -- madde/başlık
  page_from      int,
  page_to        int,
  -- Tek belgede farklı kitlelere ait sütunlar olabilir (takvim tabloları): pasaj düzeyi ezme
  curricula      text[],                            -- NULL = belgeden devral
  course_codes   text[],                            -- {'YMU401'} / {'YMU414'}
  audience       text,
  token_count    int,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, ordinal),
  CHECK (page_to IS NULL OR page_from IS NULL OR page_to >= page_from)
);
CREATE INDEX chunks_document_idx ON chunks(document_id);

-- Gömmeler ayrı tabloda: birden fazla modeli aynı pasajlar üzerinde karşılaştırabilmek için.
-- Boyutu model belirler; HNSW indeksi model seçilince ifade indeksi olarak eklenir:
--   CREATE INDEX ... USING hnsw ((embedding::vector(N)) vector_cosine_ops) WHERE model = '...';
CREATE TABLE chunk_embeddings (
  chunk_id   bigint NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
  model      text   NOT NULL,
  embedding  vector NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chunk_id, model)
);

-- Sorgu izi: "bu cevap hangi kaydı neden seçti" + değerlendirme ölçümleri
CREATE TABLE query_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question      text NOT NULL,
  context       jsonb NOT NULL DEFAULT '{}',        -- istemcinin verdiği dönem/müfredat/ders
  outcome       text NOT NULL CHECK (outcome IN ('answered','needs_clarification','no_verified_answer','error')),
  trace         jsonb NOT NULL DEFAULT '{}',        -- filtreler, aday pasajlar, skorlar, eleme nedenleri
  latency_ms    int,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX query_logs_created_idx ON query_logs(created_at DESC);
