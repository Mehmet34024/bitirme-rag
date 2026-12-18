// Temel vektör araması (bge-m3, kosinüs), filtresiz: Gün 3 karşılaştırması. Filtreli akış: retrieve.ts.
// Sorgu ifadesi 002 indeksindekiyle AYNI olmalı (embedding::vector(1024), model = 'BAAI/bge-m3').
import type pg from "pg";
import { embed, MODEL_ID, toPgVector } from "../embedding/bgeM3.ts";

export interface VectorHit {
  chunkId: number; documentId: string; title: string; section: string | null;
  curricula: string[] | null; courseCodes: string[] | null; score: number; text: string;
}

// En yakın k komşu önce yalnızca chunk_embeddings üzerinde seçilir (HNSW indeksi burada kullanılabilir),
// sonra metin/metaveri eklenir. Sıralama join'in üstünde olursa planlayıcı indeksi kullanamaz.
export const SEARCH_SQL = `
  WITH nn AS (
    SELECT e.chunk_id, e.embedding::vector(1024) <=> $1::vector(1024) AS distance
    FROM chunk_embeddings e
    WHERE e.model = '${MODEL_ID}'
    ORDER BY e.embedding::vector(1024) <=> $1::vector(1024)
    LIMIT $2
  )
  SELECT c.id AS chunk_id, c.document_id, d.title, c.section_title, c.curricula, c.course_codes, c.text,
         1 - nn.distance AS score
  FROM nn
  JOIN chunks c ON c.id = nn.chunk_id
  JOIN documents d ON d.id = c.document_id
  ORDER BY nn.distance`;

export async function vectorSearch(db: pg.Pool | pg.PoolClient, query: string, k = 5): Promise<VectorHit[]> {
  const [v] = await embed([query]);
  const { rows } = await db.query(SEARCH_SQL, [toPgVector(v), k]);
  return rows.map((r) => ({
    chunkId: Number(r.chunk_id), documentId: r.document_id, title: r.title, section: r.section_title,
    curricula: r.curricula, courseCodes: r.course_codes, score: Number(r.score), text: r.text,
  }));
}
