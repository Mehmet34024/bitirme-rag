-- 003 — Anahtar sözcük araması (temel çizgi / baseline) için tam metin indeksi (Mehmet onayı, 15.12.2026).
-- İdempotent: npm run db:migrate ile tekrarı zararsızdır.
--
-- Türkçe normalizasyon: veritabanı en_US.utf8; lower('I') = 'i' olur (doğrusu 'ı'), bu yüzden
-- 'YARIYILI' -> 'yariyili' ile metindeki 'yarıyılı' eşleşmez. Önce I->ı, İ->i, sonra lower.
-- Sorgu tarafı (api/src/retrieval/keywordSearch.ts) AYNI fonksiyonu kullanmalı.
-- IMMUTABLE: generated column ve indeks için gerekli; translate sabit, lower yalnızca dotless/dotted
-- dışındaki harflerde collation'a bağlı (ctype değişirse REINDEX + sütun yeniden üretimi gerekir).
CREATE OR REPLACE FUNCTION tr_fts_norm(t text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
  RETURN lower(translate(t, 'Iİ', 'ıi'));

-- Bölüm başlığı (A) metinden (B) daha ağırlıklı. Belge adı documents tablosunda; generated column
-- başka tabloya erişemediği için dahil değil (vektör girdisinde var: karşılaştırmada not edilir).
ALTER TABLE chunks ADD COLUMN IF NOT EXISTS fts tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('turkish'::regconfig, tr_fts_norm(coalesce(section_title, ''))), 'A') ||
  setweight(to_tsvector('turkish'::regconfig, tr_fts_norm(text)), 'B')
) STORED;

CREATE INDEX IF NOT EXISTS chunks_fts_gin ON chunks USING gin (fts);
