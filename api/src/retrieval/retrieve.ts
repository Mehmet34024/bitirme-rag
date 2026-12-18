// Erişim akışı (Gün 4): bağlam çıkarımı -> kapsam + belge geçerliliği -> pasaj düzeyi metaveri filtresi ->
// vektör / anahtar sözcük / hibrit (RRF) sıralama -> üç durumlu karar. Her adım iz (trace) olarak döner.
//
// Filtre SQL'de uygulanır (sonradan eleme değil): k sonuç her zaman uygun pasajlardan gelir.
// Not (ölçek): filtreli k-NN'de planlayıcı 500 satırda tam taramayı seçer (kesin sonuç). Külliyat büyürse
// HNSW + filtre için pgvector'ün hnsw.iterative_scan ayarı değerlendirilmeli.
import type pg from "pg";
import { embed, MODEL_ID, toPgVector } from "../embedding/bgeM3.ts";
import type { ContextField, ClarificationOption, CourseCode, QueryContext } from "./recordSelector.ts";
import { mergeContext, parseQuery } from "./queryParser.ts";
import { loadVocabulary, restoreTurkish } from "./turkishRestore.ts";
import { decideDocuments, resolveScope, type DocumentDecision, type DocumentMeta, type Scope } from "./validity.ts";

export type Mode = "vector" | "keyword" | "hybrid";

export interface Hit {
  chunkId: number; documentId: string; ordinal: number; title: string; url: string; section: string | null;
  curricula: string[]; courseCodes: string[]; text: string;
  publishedAt: string | null; pageFrom: number | null; pageTo: number | null; docStatus: "guncel" | "eski";
  score: number;                         // sıralama puanı (vektör: kosinüs, anahtar: IDF ağırlıklı eşleşme, hibrit: RRF)
  vectorScore: number | null;            // kanıt eşiği hep kosinüs üzerinden
  vectorRank: number | null; keywordRank: number | null;
}

export interface RetrieveOptions {
  mode?: Mode; k?: number; today?: string; context?: QueryContext;
  filter?: boolean;                      // false: metaveri filtresi kapalı (yalnızca karşılaştırma için)
  minEvidence?: number;                  // en iyi pasajın kosinüs alt sınırı
}

export interface RetrievalTrace {
  parsed: ReturnType<typeof parseQuery>; context: QueryContext; scope: Scope | null;
  restoredQuestion?: string;             // Türkçe karaktersiz soru düzeltildiyse arama bu metinle yapıldı
  documents: DocumentDecision[]; candidatesPerList: number; latencyMs: number; topVectorScore: number | null;
}

export type Retrieval =
  | { status: "answered"; hits: Hit[]; assumptions: string[]; trace: RetrievalTrace }
  | { status: "needs_clarification"; question: string; missing: ContextField[]; options: ClarificationOption[];
      hits: Hit[]; assumptions: string[]; trace: RetrievalTrace }
  | { status: "no_verified_answer"; reason: "no_matching_source" | "insufficient_evidence";
      hits: Hit[]; assumptions: string[]; trace: RetrievalTrace };

export const BITIRME_COURSES: CourseCode[] = ["YMU401", "YMU414"];
export const RRF_K = 60;                 // Cormack vd. (2009) önerilen sabit
export const CANDIDATES = 20;            // her listeden füzyona giren aday
export const DEFAULT_MIN_EVIDENCE = 0.5; // ölçümle ayarlanır (data/eval/mini-set.json, docs/rehber/07)
const COURSE_LABELS: Record<CourseCode, string> = {
  YMU401: "Bitirme Projesi I (YMÜ401)", YMU414: "Bitirme Projesi II (YMÜ414)",
};

// $3 belge id listesi (null: filtre yok), $4 müfredat, $5 bitirme dersi, $6 bitirme ders kodları.
// Pasajın müfredatı boşsa belgeninki devralınır; ikisi de boşsa müfredattan bağımsızdır.
const FILTER = `
  ($3::text[] IS NULL OR c.document_id = ANY($3::text[]))
  AND ($4::text IS NULL OR cardinality(coalesce(c.curricula, d.curricula)) = 0
       OR $4::text = ANY(coalesce(c.curricula, d.curricula)))
  AND ($5::text IS NULL OR NOT (coalesce(c.course_codes, '{}') && $6::text[]) OR $5::text = ANY(c.course_codes))`;
const COLS = `c.id AS chunk_id, c.document_id, c.ordinal, d.title, d.url, c.section_title,
  coalesce(c.curricula, d.curricula) AS curricula, coalesce(c.course_codes, '{}') AS course_codes, c.text,
  to_char(d.published_at, 'YYYY-MM-DD') AS published_at, c.page_from, c.page_to, d.status AS doc_status`;

export const FILTERED_VECTOR_SQL = `
  SELECT ${COLS}, 1 - (e.embedding::vector(1024) <=> $1::vector(1024)) AS score
  FROM chunk_embeddings e
  JOIN chunks c ON c.id = e.chunk_id
  JOIN documents d ON d.id = c.document_id
  WHERE e.model = '${MODEL_ID}' AND ${FILTER}
  ORDER BY e.embedding::vector(1024) <=> $1::vector(1024), c.id
  LIMIT $2`;

/**
 * Anahtar sözcük sıralaması: IDF ağırlıklı terim eşleşmesi (17.12.2026; önce ts_rank).
 * ts_rank terimin külliyatta ne kadar yaygın olduğuna bakmaz: "bitirme" (500 parçanın 85'inde) ile "ciltli" (1'inde) aynı
 * ağırlıktaydı ve "Bitirme ... teslim" tekrarlayan kısa takvim satırları yönerge maddelerinin önüne geçiyordu (rehber 11 §9).
 * Puan = eşleşen her sorgu terimi için ln(N / terimi içeren parça sayısı); terim başlıkta ya da gövdede bir kez sayılır, tekrar
 * sayılmaz. Başlığa ayrı ağırlık (ts_rank'teki A 1.0 / B 0.4) VERİLMEDİ: ara sınav programının 29 parçasının başlığında "Ara"
 * geçtiği için tek başlık eşleşmesi, gövdede "ara"+"rapor" geçen takvim satırını geçiyordu ("Ara rapor ne zaman?"). Belge sıklığı her sorguda ts_stat ile canlı hesaplanır
 * (500 parçada ucuz; külliyat büyürse önceden hesaplanmış bir tabloya alınmalı). Eşik yok; yalnız QUESTION_WORDS atılır.
 */
/**
 * Soru kalıbı sözcükleri (yalnız sorgu tarafında atılır; 17.12.2026, Mehmet onayı). Belgeler soru sormadığı için bu sözcükler
 * külliyatta seyrektir ve IDF onları en ağır terim yapar ("ne zaman" -> 'zama' 500 parçanın 2'sinde). Liste dile dayanır,
 * ölçüm setlerine bakılarak seçilmedi; Postgres 'turkish' durak listesinin atmadıklarıdır. Aynı sözlükle köke indirilir.
 */
export const QUESTION_WORDS = "zaman kaç kaçta kaçıncı hangi hangisi nedir nerede neresi nereye kim kime mi mı mu mü midir " +
  "mıdır mudur müdür var yok gerekir gerekiyor gerekli lazım olur olabilir olmalı yapmalıyım yapmalı mümkün acaba";

export const FILTERED_KEYWORD_SQL = `
  WITH q AS (SELECT DISTINCT lex FROM unnest(tsvector_to_array(to_tsvector('turkish', tr_fts_norm($1)))) AS lex
             WHERE lex NOT IN (SELECT unnest(tsvector_to_array(to_tsvector('turkish', tr_fts_norm('${QUESTION_WORDS}')))))),
  n AS (SELECT count(*)::float8 AS n FROM chunks),
  w AS (SELECT s.word AS lex, ln(n.n / s.ndoc) AS idf FROM ts_stat('SELECT fts FROM chunks') s JOIN q ON q.lex = s.word, n),
  m AS (SELECT c.id, sum(w.idf) AS score
        FROM chunks c CROSS JOIN LATERAL unnest(c.fts) AS t JOIN w ON w.lex = t.lexeme
        GROUP BY c.id)
  SELECT ${COLS}, m.score
  FROM m
  JOIN chunks c ON c.id = m.id
  JOIN documents d ON d.id = c.document_id
  WHERE ${FILTER} AND m.score > 0
  ORDER BY score DESC, c.id
  LIMIT $2`;

const DOCS_SQL = `SELECT id, title, url, doc_type, status, academic_year, term,
  to_char(valid_from, 'YYYY-MM-DD') AS valid_from, to_char(valid_until, 'YYYY-MM-DD') AS valid_until
  FROM documents ORDER BY id`;

export async function loadDocuments(db: pg.Pool | pg.PoolClient): Promise<DocumentMeta[]> {
  const { rows } = await db.query(DOCS_SQL);
  return rows.map((r) => ({ id: r.id, title: r.title, url: r.url, docType: r.doc_type, status: r.status,
    academicYear: r.academic_year, term: r.term, validFrom: r.valid_from, validUntil: r.valid_until }));
}

const istanbulToday = (): string => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });

export async function retrieve(db: pg.Pool | pg.PoolClient, question: string, opts: RetrieveOptions = {}):
  Promise<Retrieval> {
  const t0 = performance.now();
  const { mode = "hybrid", k = 3, today = istanbulToday(), filter = true, minEvidence = DEFAULT_MIN_EVIDENCE } = opts;
  const searchQuestion = restoreTurkish(question, await loadVocabulary(db));
  const parsed = parseQuery(searchQuestion);
  const context = mergeContext(parsed.context, opts.context);
  const documents = await loadDocuments(db);

  let scope: Scope | null = null, decisions: DocumentDecision[] = [], assumptions: string[] = [];
  let params: unknown[] = [null, null, null, BITIRME_COURSES];
  if (filter) {
    ({ scope, assumptions } = resolveScope(context, documents, today));
    decisions = decideDocuments(documents, scope, today);
    params = [decisions.filter((d) => d.kept).map((d) => d.documentId), context.curriculum ?? null,
      context.course ?? null, BITIRME_COURSES];
  }

  const depth = mode === "hybrid" ? Math.max(CANDIDATES, k) : Math.max(k, 5);
  const [vec, key] = await Promise.all([
    embed([searchQuestion]).then(([v]) => db.query(FILTERED_VECTOR_SQL, [toPgVector(v!), depth, ...params])),
    mode === "vector" ? null : db.query(FILTERED_KEYWORD_SQL, [searchQuestion, depth, ...params]),
  ]);
  const vecHits = vec.rows.map(toHit);
  const keyHits = key ? key.rows.map(toHit) : [];
  const vecScore = new Map(vecHits.map((h, i) => [h.chunkId, [h.score, i + 1] as const]));
  const keyRank = new Map(keyHits.map((h, i) => [h.chunkId, i + 1]));

  let ranked: Hit[];
  if (mode === "vector") ranked = vecHits;
  else if (mode === "keyword") ranked = keyHits;
  else {
    const all = new Map<number, Hit>();
    for (const h of [...vecHits, ...keyHits]) if (!all.has(h.chunkId)) all.set(h.chunkId, h);
    ranked = [...all.values()]
      .map((h) => {
        const vr = vecScore.get(h.chunkId)?.[1], kr = keyRank.get(h.chunkId);
        return { ...h, score: (vr ? 1 / (RRF_K + vr) : 0) + (kr ? 1 / (RRF_K + kr) : 0) };
      })
      .sort((a, b) => b.score - a.score || a.chunkId - b.chunkId);
  }
  // Anahtar sözcük isabetlerinin kosinüs puanı vektör listesinde yoksa (derinlik dışı) boş kalır.
  const hits = ranked.map((h) => ({ ...h, vectorScore: vecScore.get(h.chunkId)?.[0] ?? null,
    vectorRank: vecScore.get(h.chunkId)?.[1] ?? null, keywordRank: keyRank.get(h.chunkId) ?? null }));
  const top = hits.slice(0, k);

  const topVectorScore = vecHits[0]?.score ?? null;
  const trace: RetrievalTrace = { parsed, context, scope, documents: decisions, candidatesPerList: depth,
    latencyMs: 0, topVectorScore, ...(searchQuestion !== question ? { restoredQuestion: searchQuestion } : {}) };
  const done = <T extends Retrieval>(r: T): T => { r.trace.latencyMs = Math.round(performance.now() - t0); return r; };

  if (hits.length === 0) return done({ status: "no_verified_answer", reason: "no_matching_source", hits: [], assumptions, trace });
  // Kanıt eşiği, filtre sonrası en yakın pasajın kosinüsü üzerinden (füzyon puanı ölçeksiz olduğu için).
  if (topVectorScore === null || topVectorScore < minEvidence)
    return done({ status: "no_verified_answer", reason: "insufficient_evidence", hits: top, assumptions, trace });

  const clar = clarification(hits.slice(0, Math.max(k, 5)), context);
  if (clar) return done({ status: "needs_clarification", ...clar, hits: top, assumptions, trace });
  return done({ status: "answered", hits: top, assumptions, trace });
}

/**
 * Netleştirme: en iyi pasaj belirli bir kitleye aitse (tek müfredat / tek bitirme dersi) ve ilk sıralardaki
 * pasajlar bu alanda farklı değerlere ayrışıyorsa, kullanıcının o alanı vermesi gerekir. Önce müfredat.
 */
export function clarification(hits: readonly Hit[], context: QueryContext):
  { question: string; missing: ContextField[]; options: ClarificationOption[] } | null {
  const first = hits[0];
  if (!first) return null;
  if (context.curriculum === undefined && first.curricula.length === 1) {
    const values = [...new Set(hits.filter((h) => h.curricula.length === 1).map((h) => h.curricula[0]!))];
    if (values.length > 1) return {
      question: "Hangi müfredata tabisiniz?", missing: ["curriculum"],
      options: values.sort().reverse().map((v) => ({ field: "curriculum", value: v, label: `${v} müfredatı` })),
    };
  }
  const bitirme = (h: Hit) => h.courseCodes.filter((c) => (BITIRME_COURSES as string[]).includes(c));
  if (context.course === undefined && bitirme(first).length === 1) {
    const values = [...new Set(hits.map(bitirme).filter((c) => c.length === 1).map((c) => c[0]!))] as CourseCode[];
    if (values.length > 1) return {
      question: "Bu dönem hangi bitirme dersini alıyorsunuz?", missing: ["course"],
      options: values.sort().map((v) => ({ field: "course", value: v, label: COURSE_LABELS[v] })),
    };
  }
  return null;
}

function toHit(r: Record<string, any>): Hit {
  return { chunkId: Number(r.chunk_id), documentId: r.document_id, ordinal: r.ordinal, title: r.title, url: r.url,
    section: r.section_title, curricula: r.curricula ?? [], courseCodes: r.course_codes ?? [], text: r.text,
    publishedAt: r.published_at, pageFrom: r.page_from, pageTo: r.page_to, docStatus: r.doc_status,
    score: Number(r.score), vectorScore: null, vectorRank: null, keywordRank: null };
}
