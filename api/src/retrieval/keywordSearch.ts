// Anahtar sözcük araması: karşılaştırma için temel çizgi (baseline). PostgreSQL tam metin, 'turkish' yapılandırması.
// Metaveri filtresi ve hibrit birleştirme Gün 4'te; bu modül bilerek yalın tutuldu.
//
// - Normalizasyon: 003'teki tr_fts_norm (I->ı, İ->i, lower) sorguya da uygulanır; indeksle AYNI olmalı.
// - Terimler VEYA ile bağlanır: plainto_tsquery VE (&) üretir ve doğal dil sorusunda ("ne zaman teslim
//   edilecek") hiçbir parça tüm terimleri içermez. Metin biçimindeki & -> | çevrilip ::tsquery ile geri
//   okunur (sözcükler zaten kök hâlinde, yeniden kök bulma yapılmaz).
// - Sıralama: ts_rank, normalizasyon 1 (1 + log(belge uzunluğu)); eşitlikte parça id'si (deterministik).
import type pg from "pg";
import type { VectorHit } from "./vectorSearch.ts";

export type KeywordHit = VectorHit;

export const KEYWORD_SQL = `
  WITH q AS (
    SELECT replace(plainto_tsquery('turkish', tr_fts_norm($1))::text, ' & ', ' | ')::tsquery AS q
  )
  SELECT c.id AS chunk_id, c.document_id, d.title, c.section_title, c.curricula, c.course_codes, c.text,
         ts_rank(c.fts, q.q, 1) AS score
  FROM q
  JOIN chunks c ON c.fts @@ q.q
  JOIN documents d ON d.id = c.document_id
  ORDER BY score DESC, c.id
  LIMIT $2`;

export async function keywordSearch(db: pg.Pool | pg.PoolClient, query: string, k = 5): Promise<KeywordHit[]> {
  if (!query.trim()) return [];
  const { rows } = await db.query(KEYWORD_SQL, [query, k]);
  return rows.map((r) => ({
    chunkId: Number(r.chunk_id), documentId: r.document_id, title: r.title, section: r.section_title,
    curricula: r.curricula, courseCodes: r.course_codes, score: Number(r.score), text: r.text,
  }));
}
