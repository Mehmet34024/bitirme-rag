// /ask akışı: erişim (Gün 4) -> [yalnızca answered ise] dil modeli -> alıntı doğrulama -> sözleşmedeki cevap + iz kaydı.
// Netleştirme ve "uygun kayıt yok" durumları dil modeline hiç gitmez (hızlı, ücretsiz kotayı harcamaz, uydurma riski yok).
import type pg from "pg";
import type { QueryContext } from "../retrieval/recordSelector.ts";
import { retrieve, type Hit, type Retrieval, type RetrieveOptions } from "../retrieval/retrieve.ts";
import { LlmError, type LlmClient } from "./llm.ts";
import { ANSWER_SCHEMA, SYSTEM_PROMPT, buildInput, describeUserContext, passageId } from "./prompt.ts";
import { verifiableText, verifyAnswer, type Verification } from "./verify.ts";

export interface Citation {
  documentId: string; title: string; url: string; publishedAt: string | null; section: string | null;
  pageFrom: number | null; pageTo: number | null; status: "guncel" | "eski"; quote: string; quoteVerified: boolean;
}
type Timings = { retrieval: number; generation?: number; total: number };
export type AskResponse =
  | { status: "answered"; answer: string; citations: Citation[]; assumptions: string[]; traceId: string; timingsMs: Timings }
  | { status: "needs_clarification"; clarification: { question: string; missing: string[]; options: unknown[] };
      traceId: string; timingsMs: Timings }
  | { status: "no_verified_answer"; message: string;
      reason: "no_matching_source" | "insufficient_evidence" | "quote_verification_failed";
      suggestedSources: Citation[]; traceId: string; timingsMs: Timings };

export const NO_ANSWER_MESSAGE = "İlgili belgelerde bu soru için doğrulanmış bir cevap bulunamadı.";
export const LLM_PASSAGES = 5;            // modele giden pasaj sayısı (erişimin ilk 5'i) — varsayılan
/** Ölçüm için ortam değişkeniyle değiştirilebilir (LLM_PASSAGES=8); geçersiz/boşsa varsayılan. Çağrı anında okunur (.env sonradan yüklenebilir). */
export function llmPassages(): number {
  const n = Number(process.env.LLM_PASSAGES);
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : LLM_PASSAGES;
}
export const LLM_TIMEOUT_MS = 30_000;

interface ModelOutput { status: "answered" | "insufficient"; answer: string; citations: { passage: string; quote: string }[] }

export interface AskOptions extends Pick<RetrieveOptions, "today" | "mode"> { llm: LlmClient | null; log?: boolean }

export async function ask(db: pg.Pool, question: string, context: QueryContext, opts: AskOptions):
  Promise<{ response: AskResponse; trace: Record<string, unknown> }> {
  const t0 = performance.now();
  const r = await retrieve(db, question, { context, k: llmPassages(), mode: opts.mode ?? "hybrid", ...(opts.today ? { today: opts.today } : {}) });
  const retrievalMs = Math.round(performance.now() - t0);
  const trace: Record<string, unknown> = { retrieval: summarizeRetrieval(r) };
  const finish = async (body: Omit<AskResponse, "traceId" | "timingsMs">, generation?: number): Promise<{ response: AskResponse; trace: Record<string, unknown> }> => {
    const timingsMs: Timings = { retrieval: retrievalMs, ...(generation !== undefined ? { generation } : {}),
      total: Math.round(performance.now() - t0) };
    const traceId = opts.log === false ? "kaydedilmedi" : await logQuery(db, question, context, body.status, trace, timingsMs.total);
    return { response: { ...body, traceId, timingsMs } as AskResponse, trace };
  };

  if (r.status === "needs_clarification")
    return finish({ status: "needs_clarification", clarification: { question: r.question, missing: r.missing, options: r.options } });
  if (r.status === "no_verified_answer")
    return finish({ status: "no_verified_answer", message: NO_ANSWER_MESSAGE, reason: r.reason, suggestedSources: [] });

  if (!opts.llm) throw new LlmError("unavailable", "dil modeli yapılandırılmamış (.env: LLM_PROVIDER, LLM_MODEL, LLM_API_KEY)");
  // Kullanıcı bağlamı (sorudan çıkarılan + istemcinin gönderdiği) modele de gider: netleştirmeden sonra soru metni hâlâ belirsizdir.
  const input = buildInput(question, r.hits, r.assumptions, opts.today ?? new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" }),
    r.trace.context);
  const out = await opts.llm.generateJson({ system: SYSTEM_PROMPT, input, schema: ANSWER_SCHEMA as unknown as Record<string, unknown>, timeoutMs: LLM_TIMEOUT_MS });
  const parsed = parseModelOutput(out.text);
  const passages = new Map(r.hits.map((h, i) => [passageId(i), verifiableText(h.section, h.text)]));
  const verification: Verification | null = parsed && parsed.status === "answered"
    ? verifyAnswer(parsed.answer, parsed.citations, passages,
      [...contextTexts(question, r.assumptions, r.hits, parsed.citations), describeUserContext(r.trace.context) ?? ""])
    : null;
  trace.llm = { provider: opts.llm.provider, model: opts.llm.model, latencyMs: out.latencyMs, inputTokens: out.inputTokens,
    outputTokens: out.outputTokens, output: parsed ?? { unparsable: out.text.slice(0, 2000) } };
  trace.verification = verification;

  const suggested = r.hits.slice(0, 3).map((h) => toCitation(h, leadQuote(h.text), true));
  if (!parsed || parsed.status === "insufficient")
    return finish({ status: "no_verified_answer", message: NO_ANSWER_MESSAGE, reason: "insufficient_evidence", suggestedSources: suggested }, out.latencyMs);
  if (!verification!.ok)
    return finish({ status: "no_verified_answer", message: NO_ANSWER_MESSAGE, reason: "quote_verification_failed", suggestedSources: suggested }, out.latencyMs);

  const byId = new Map(r.hits.map((h, i) => [passageId(i), h]));
  const citations = verification!.citations.map((c) => toCitation(byId.get(c.passage)!, c.quote, c.verified));
  return finish({ status: "answered", answer: parsed.answer, citations, assumptions: r.assumptions }, out.latencyMs);
}

export function parseModelOutput(text: string): ModelOutput | null {
  try {
    const o = JSON.parse(text) as Partial<ModelOutput>;
    if ((o.status !== "answered" && o.status !== "insufficient") || typeof o.answer !== "string" || !Array.isArray(o.citations)) return null;
    const citations = o.citations.filter((c): c is { passage: string; quote: string } =>
      typeof c?.passage === "string" && typeof c?.quote === "string");
    if (citations.length !== o.citations.length) return null;
    return { status: o.status, answer: o.answer.trim(), citations };
  } catch { return null; }
}

/** Cevapta izinli bağlam sayıları: soru, varsayımlar, alıntılanan pasajların başlık / bölüm / kitle bilgisi. */
function contextTexts(question: string, assumptions: readonly string[], hits: readonly Hit[],
  cited: readonly { passage: string }[]): string[] {
  const ids = new Set(cited.map((c) => c.passage));
  const meta = hits.filter((_, i) => ids.has(passageId(i)))
    .flatMap((h) => [h.title, h.section ?? "", h.curricula.join(" "), h.courseCodes.join(" ")]);
  return [question, ...assumptions, ...meta];
}

function toCitation(h: Hit, quote: string, verified: boolean): Citation {
  return { documentId: h.documentId, title: h.title, url: h.url, publishedAt: h.publishedAt, section: h.section,
    pageFrom: h.pageFrom, pageTo: h.pageTo, status: h.docStatus, quote, quoteVerified: verified };
}

/** Önerilen kaynaklar için pasajın baştan birebir dilimi (sözcük sınırında, en fazla ~200 karakter). */
function leadQuote(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= 200) return t;
  const cut = t.lastIndexOf(" ", 200);
  return t.slice(0, cut > 100 ? cut : 200);
}

function summarizeRetrieval(r: Retrieval): Record<string, unknown> {
  return {
    status: r.status, ...(r.status === "no_verified_answer" ? { reason: r.reason } : {}),
    parsed: r.trace.parsed, context: r.trace.context, scope: r.trace.scope, assumptions: r.assumptions,
    documents: r.trace.documents, topVectorScore: r.trace.topVectorScore, latencyMs: r.trace.latencyMs,
    ...(r.trace.restoredQuestion ? { restoredQuestion: r.trace.restoredQuestion } : {}),
    hits: r.hits.map((h, i) => ({ passage: passageId(i), chunkId: h.chunkId, documentId: h.documentId, score: h.score,
      vectorScore: h.vectorScore, vectorRank: h.vectorRank, keywordRank: h.keywordRank })),
  };
}

const OUTCOME = { answered: "answered", needs_clarification: "needs_clarification", no_verified_answer: "no_verified_answer" } as const;
async function logQuery(db: pg.Pool, question: string, context: QueryContext, status: AskResponse["status"],
  trace: Record<string, unknown>, latencyMs: number): Promise<string> {
  const { rows } = await db.query(
    `INSERT INTO query_logs (question, context, outcome, trace, latency_ms) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [question, JSON.stringify(context), OUTCOME[status], JSON.stringify(trace), latencyMs]);
  return rows[0].id as string;
}
