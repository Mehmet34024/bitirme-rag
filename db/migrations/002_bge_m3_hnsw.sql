-- 002 — BAAI/bge-m3 (1024 boyut) için HNSW vektör indeksi (Mehmet kararı, 15.12.2026).
-- İdempotent: initdb'de de çalışabilir, npm run db:migrate ile tekrarı zararsızdır.
-- Sorgu aynı ifadeyi kullanmalı: ORDER BY embedding::vector(1024) <=> $1 ... WHERE model = 'BAAI/bge-m3'
CREATE INDEX IF NOT EXISTS chunk_embeddings_bge_m3_hnsw
  ON chunk_embeddings USING hnsw ((embedding::vector(1024)) vector_cosine_ops)
  WHERE model = 'BAAI/bge-m3';
