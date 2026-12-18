// Yükleme: data/sources/documents.json + data/chunks/*.json -> documents, chunks, chunk_embeddings (bge-m3).
// Tekrar çalıştırılabilir: belge upsert; her belgenin parçaları tek transaction'da silinip yeniden yazılır
// (embedding'ler CASCADE ile gider). Çalıştır: npm run ingest:load [belge-id ...]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createPool, ROOT } from "../db/pool.ts";
import { embed, MODEL_ID, passageText, tokenCount, toPgVector } from "../embedding/bgeM3.ts";

interface DocMeta {
  id: string; title: string; url: string; sourcePageUrl?: string | null; docType: string; format: string;
  publishedAt?: string | null; academicYear?: string | null; term?: string | null; curricula?: string[];
  audience?: string | null; status: string; validFrom?: string | null; validUntil?: string | null;
  retrievedAt: string; contentSha256: string; rawPath: string;
}
interface Chunk {
  ordinal: number; section: string | null; pageFrom: number | null; pageTo: number | null;
  curricula: string[] | null; courseCodes: string[]; audience: string | null; text: string;
}

const docs: DocMeta[] = JSON.parse(readFileSync(join(ROOT, "data", "sources", "documents.json"), "utf8"));
const wanted = new Set(process.argv.slice(2));
const pool = createPool();
const t0 = performance.now();
let totalChunks = 0;

try {
  for (const d of docs.filter((x) => wanted.size === 0 || wanted.has(x.id))) {
    const file = join(ROOT, "data", "chunks", `${d.id}.json`);
    const chunks: Chunk[] = JSON.parse(readFileSync(file, "utf8")).chunks;
    const inputs = chunks.map((c) => passageText(d.title, c.section, c.text));
    const te = performance.now();
    const vectors = await embed(inputs);
    const tokens = await Promise.all(inputs.map(tokenCount));
    const embedMs = performance.now() - te;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO documents (id, title, url, source_page_url, doc_type, format, published_at, academic_year, term,
           curricula, audience, status, valid_from, valid_until, retrieved_at, content_sha256, raw_path)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, url=EXCLUDED.url, source_page_url=EXCLUDED.source_page_url,
           doc_type=EXCLUDED.doc_type, format=EXCLUDED.format, published_at=EXCLUDED.published_at,
           academic_year=EXCLUDED.academic_year, term=EXCLUDED.term, curricula=EXCLUDED.curricula,
           audience=EXCLUDED.audience, status=EXCLUDED.status, valid_from=EXCLUDED.valid_from,
           valid_until=EXCLUDED.valid_until, retrieved_at=EXCLUDED.retrieved_at,
           content_sha256=EXCLUDED.content_sha256, raw_path=EXCLUDED.raw_path`,
        [d.id, d.title, d.url, d.sourcePageUrl ?? null, d.docType, d.format, d.publishedAt ?? null,
         d.academicYear ?? null, d.term ?? null, d.curricula ?? [], d.audience ?? null, d.status,
         d.validFrom ?? null, d.validUntil ?? null, d.retrievedAt, d.contentSha256, d.rawPath]);
      await client.query("DELETE FROM chunks WHERE document_id = $1", [d.id]);
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        const { rows } = await client.query(
          `INSERT INTO chunks (document_id, ordinal, text, section_title, page_from, page_to, curricula, course_codes,
             audience, token_count) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
          [d.id, c.ordinal, c.text, c.section, c.pageFrom, c.pageTo, c.curricula, c.courseCodes, c.audience, tokens[i]]);
        await client.query("INSERT INTO chunk_embeddings (chunk_id, model, embedding) VALUES ($1, $2, $3)",
          [rows[0].id, MODEL_ID, toPgVector(vectors[i])]);
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
    totalChunks += chunks.length;
    console.log(`${d.id}: ${chunks.length} parça, en uzun ${Math.max(...tokens)} token, ` +
      `embedding ${(embedMs / 1000).toFixed(1)} sn`);
  }
  console.log(`TOPLAM: ${totalChunks} parça, ${((performance.now() - t0) / 1000).toFixed(1)} sn`);
} finally {
  await pool.end();
}
