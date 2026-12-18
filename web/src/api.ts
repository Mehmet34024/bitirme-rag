// API istemcisi — docs/api-sozlesmesi.md (v1). Tipler sözleşmenin birebir karşılığıdır; HTTP hataları tek bir ApiError'a çevrilir.

export type Term = "guz" | "bahar" | "yaz";
export interface QueryContext {
  academicYear?: string;
  term?: Term;
  curriculum?: "2021" | "2018";
  course?: "YMU401" | "YMU414";
}
export type ContextField = keyof QueryContext;

export interface Citation {
  documentId: string; title: string; url: string; publishedAt: string | null; section: string | null;
  pageFrom: number | null; pageTo: number | null; status: "guncel" | "eski"; quote: string; quoteVerified: boolean;
}
export interface ClarificationOption { field: ContextField; value: string; label: string }
type Timings = { retrieval: number; generation?: number; total: number };

export type AskResponse =
  | { status: "answered"; answer: string; citations: Citation[]; assumptions: string[]; traceId: string; timingsMs: Timings }
  | { status: "needs_clarification"; clarification: { question: string; missing: ContextField[]; options: ClarificationOption[] };
      traceId: string; timingsMs: Timings }
  | { status: "no_verified_answer"; message: string;
      reason: "no_matching_source" | "insufficient_evidence" | "quote_verification_failed";
      suggestedSources: Citation[]; traceId: string; timingsMs: Timings };

export interface Health { status: "ok" | "degraded"; db: "ok" | "unavailable"; llm: "ok" | "unconfigured" }

/** /traces/:id — iz, sunucudaki ask() akışının kaydı (alanlar isteğe bağlı: netleştirmede llm/verification yok). */
export interface TraceRecord {
  traceId: string; question: string; context: QueryContext; outcome: AskResponse["status"]; latencyMs: number; createdAt: string;
  trace: {
    retrieval?: {
      status: string; reason?: string; assumptions?: string[]; topVectorScore?: number | null; latencyMs?: number;
      restoredQuestion?: string;
      scope?: { academicYear: string | null; term: Term | null; explicit: boolean };
      context?: QueryContext;
      documents?: { documentId: string; kept: boolean; reason: string }[];
      hits?: { passage: string; chunkId: string; documentId: string; score: number; vectorScore: number | null;
        vectorRank: number | null; keywordRank: number | null }[];
    };
    llm?: { provider: string; model: string; latencyMs: number; inputTokens: number | null; outputTokens: number | null };
    verification?: { ok: boolean; citations: { passage: string; verified: boolean; reason: string }[];
      facts: { value: string; supported: boolean }[] } | null;
  };
}

export type ApiErrorKind = "validation" | "too_large" | "rate_limited" | "unavailable" | "timeout" | "not_found" | "internal" | "network";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly retryAfterSec: number | null;
  constructor(kind: ApiErrorKind, message: string, status: number | null = null, retryAfterSec: number | null = null) {
    super(message); this.kind = kind; this.status = status; this.retryAfterSec = retryAfterSec;
  }
}

export const API_BASE: string = import.meta.env.VITE_API_URL ?? "http://localhost:3000/api/v1";
/** Sunucudaki model zaman aşımı 30 sn; istemci bundan biraz uzun bekler ki 504'ü sunucudan alsın. */
const CLIENT_TIMEOUT_MS = 45_000;

const KIND_BY_STATUS: Record<number, ApiErrorKind> = { 400: "validation", 404: "not_found", 413: "too_large", 429: "rate_limited",
  503: "unavailable", 504: "timeout" };

async function request<T>(path: string, init: RequestInit = {}, okStatuses: number[] = [200]): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_BASE + path, { ...init, signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS) });
  } catch (e) {
    const name = (e as { name?: string }).name;
    if (name === "TimeoutError" || name === "AbortError") throw new ApiError("timeout", "Sunucu zamanında cevap vermedi.");
    throw new ApiError("network", "API'ye ulaşılamadı. Sunucu çalışıyor mu? (npm run api)");
  }
  const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
  if (okStatuses.includes(res.status) && body) return body as T;
  const ra = Number(res.headers.get("retry-after"));
  throw new ApiError(KIND_BY_STATUS[res.status] ?? "internal", body?.error?.message ?? `Beklenmeyen cevap (HTTP ${res.status})`,
    res.status, Number.isFinite(ra) && ra > 0 ? ra : null);
}

export const askQuestion = (question: string, context: QueryContext) =>
  request<AskResponse>("/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, context }) });

/** /health 503 de geçerli bir sağlık cevabıdır (db: unavailable). */
export const getHealth = () => request<Health>("/health", {}, [200, 503]);

export const getTrace = (traceId: string) => request<TraceRecord>(`/traces/${encodeURIComponent(traceId)}`);

/** GET /documents (sözleşme v1): "Neler sorabilirim?" panelindeki belge listesi. */
export interface SourceDocument {
  id: string; title: string; url: string; docType: string; status: "guncel" | "eski";
  publishedAt: string | null; academicYear: string | null; term: Term | null;
}
export const getDocuments = () =>
  request<{ documents: SourceDocument[] }>("/documents").then((r) => r.documents);
