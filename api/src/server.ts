// REST API (docs/api-sozlesmesi.md, v1). Çatı yok: node:http + küçük yönlendirici; bağımlılık yüzeyi dar tutuldu.
// Başlat: npm run api   (API_PORT, CORS_ORIGIN .env'den; varsayılan 3000 ve http://localhost:5173)
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type pg from "pg";
import { createPool, loadEnv } from "./db/pool.ts";
import { getExtractor } from "./embedding/bgeM3.ts";
import { ask } from "./answer/ask.ts";
import { createLlmFromEnv, LlmError, type LlmClient } from "./answer/llm.ts";
import type { QueryContext } from "./retrieval/recordSelector.ts";
import { retrieve, type Mode } from "./retrieval/retrieve.ts";

const BASE = "/api/v1";
const MAX_BODY = 16 * 1024;

export class HttpError extends Error {
  readonly status: number; readonly code: string; readonly details: Record<string, unknown>; readonly headers: Record<string, string>;
  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
    super(message); this.status = status; this.code = code; this.details = details; this.headers = headers;
  }
}
const invalid = (message: string, details: Record<string, unknown> = {}) => new HttpError(400, "VALIDATION_ERROR", message, details);

// --- Doğrulama -------------------------------------------------------------------------------------------------
const ENUMS = { term: ["guz", "bahar", "yaz"], curriculum: ["2021", "2018"], course: ["YMU401", "YMU414"] } as const;
export function parseContext(v: unknown): QueryContext {
  if (v === undefined || v === null) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw invalid("context bir nesne olmalı");
  const o = v as Record<string, unknown>, out: QueryContext = {};
  for (const k of Object.keys(o)) {
    const val = o[k];
    if (val === undefined || val === null) continue;
    if (k === "academicYear") {
      const m = typeof val === "string" ? /^(\d{4})-(\d{4})$/.exec(val) : null;
      if (!m || Number(m[2]) !== Number(m[1]) + 1) throw invalid("context.academicYear 'YYYY-YYYY' biçiminde ardışık yıllar olmalı", { field: k });
      out.academicYear = val as string;
    } else if (k === "term" || k === "curriculum" || k === "course") {
      if (!(ENUMS[k] as readonly unknown[]).includes(val)) throw invalid(`context.${k} bilinmeyen değer`, { field: k, allowed: ENUMS[k] });
      (out as Record<string, unknown>)[k] = val;
    } else throw invalid(`context içinde bilinmeyen alan: ${k}`, { field: k });
  }
  return out;
}
function parseQuestion(v: unknown, field: string): string {
  if (typeof v !== "string") throw invalid(`${field} metin olmalı`, { field });
  const q = v.trim().slice(0, 500);
  if (q.length < 3) throw invalid(`${field} en az 3 karakter olmalı`, { field });
  return q;
}

// --- HTTP yardımcıları -----------------------------------------------------------------------------------------
async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const declared = Number(req.headers["content-length"] ?? 0);
  if (declared > MAX_BODY) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Gövde 16 KB'tan büyük");
  const chunks: Buffer[] = []; let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Gövde 16 KB'tan büyük");
    chunks.push(c as Buffer);
  }
  if (size === 0) throw invalid("JSON gövde gerekli");
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch { throw invalid("Gövde geçerli bir JSON nesnesi değil"); }
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(body));
}

function toHttpError(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  if (e instanceof LlmError) {
    if (e.kind === "timeout") return new HttpError(504, "UPSTREAM_TIMEOUT", "Dil modeli zamanında cevap vermedi");
    if (e.kind === "rate_limited") return new HttpError(429, "RATE_LIMITED", "Dil modeli istek sınırına ulaşıldı", {},
      { "retry-after": String(e.retryAfterSec ?? 60) });
    return new HttpError(503, "DEPENDENCY_UNAVAILABLE", e.message);
  }
  const code = (e as { code?: string })?.code;
  if (code === "ECONNREFUSED" || code === "57P01" || code === "08006") return new HttpError(503, "DEPENDENCY_UNAVAILABLE", "Veritabanına erişilemiyor");
  return new HttpError(500, "INTERNAL_ERROR", "Beklenmeyen hata");
}

// --- Uç noktalar -----------------------------------------------------------------------------------------------
export interface AppDeps { db: pg.Pool; llm: LlmClient | null; today?: string }

export function createApp(deps: AppDeps, corsOrigin = "http://localhost:5173") {
  return async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const cors = { "access-control-allow-origin": corsOrigin, "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type", "access-control-expose-headers": "retry-after" };
    for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
      if (!url.pathname.startsWith(BASE + "/")) throw new HttpError(404, "NOT_FOUND", "Uç nokta yok");
      const path = url.pathname.slice(BASE.length);

      if (req.method === "POST" && path === "/ask") {
        const b = await readJson(req);
        const { response } = await ask(deps.db, parseQuestion(b.question, "question"), parseContext(b.context),
          { llm: deps.llm, ...(deps.today ? { today: deps.today } : {}) });
        return send(res, 200, response);
      }
      if (req.method === "POST" && path === "/search") {
        const b = await readJson(req);
        const mode = (b.mode ?? "hybrid") as Mode;
        if (!["vector", "keyword", "hybrid"].includes(mode)) throw invalid("mode: vector | keyword | hybrid", { field: "mode" });
        const k = b.k ?? 3;
        if (!Number.isInteger(k) || (k as number) < 1 || (k as number) > 20) throw invalid("k 1–20 arası tam sayı olmalı", { field: "k" });
        const r = await retrieve(deps.db, parseQuestion(b.query, "query"), { context: parseContext(b.context), mode, k: k as number,
          ...(deps.today ? { today: deps.today } : {}) });
        return send(res, 200, {
          status: r.status,
          results: r.hits.map((h) => ({ chunkId: h.chunkId, documentId: h.documentId, score: h.score, vectorScore: h.vectorScore,
            text: h.text, section: h.section, pageFrom: h.pageFrom })),
          filtersApplied: { context: r.trace.context, scope: r.trace.scope, documents: r.trace.documents },
          assumptions: r.assumptions, timingsMs: { total: r.trace.latencyMs },
        });
      }
      if (req.method === "GET" && (path === "/documents" || path.startsWith("/documents/"))) {
        const id = path === "/documents" ? null : decodeURIComponent(path.slice("/documents/".length));
        const { rows } = await deps.db.query(`SELECT id, title, url, source_page_url AS "sourcePageUrl", doc_type AS "docType", format,
            to_char(published_at, 'YYYY-MM-DD') AS "publishedAt", academic_year AS "academicYear", term, curricula, audience, status,
            to_char(valid_from, 'YYYY-MM-DD') AS "validFrom", to_char(valid_until, 'YYYY-MM-DD') AS "validUntil", retrieved_at AS "retrievedAt"
          FROM documents ${id ? "WHERE id = $1" : ""} ORDER BY id`, id ? [id] : []);
        if (id && !rows.length) throw new HttpError(404, "NOT_FOUND", "Belge yok");
        return send(res, 200, id ? rows[0] : { documents: rows });
      }
      if (req.method === "GET" && path.startsWith("/traces/")) {
        const id = path.slice("/traces/".length);
        if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "NOT_FOUND", "İz yok");
        const { rows } = await deps.db.query(`SELECT id AS "traceId", question, context, outcome, trace, latency_ms AS "latencyMs",
          created_at AS "createdAt" FROM query_logs WHERE id = $1`, [id]);
        if (!rows.length) throw new HttpError(404, "NOT_FOUND", "İz yok");
        return send(res, 200, rows[0]);
      }
      if (req.method === "GET" && path === "/health") {
        let db = "ok";
        try { await deps.db.query("SELECT 1"); } catch { db = "unavailable"; }
        const body = { status: db === "ok" ? "ok" : "degraded", db, llm: deps.llm ? "ok" : "unconfigured" };
        return send(res, db === "ok" ? 200 : 503, body);
      }
      throw new HttpError(404, "NOT_FOUND", "Uç nokta yok");
    } catch (e) {
      const he = toHttpError(e);
      if (he.status >= 500) console.error(`[${new Date().toISOString()}] ${req.method} ${req.url}`, e);
      send(res, he.status, { error: { code: he.code, message: he.message, details: he.details } }, he.headers);
    }
  };
}

if (import.meta.main) {
  loadEnv();
  const port = Number(process.env.API_PORT || 3000);
  const db = createPool();
  const llm = createLlmFromEnv();
  await getExtractor();                       // model ilk istekte değil, açılışta yüklensin
  const server = createServer(createApp({ db, llm }, process.env.CORS_ORIGIN || "http://localhost:5173"));
  server.listen(port, () => console.log(`API hazır: http://localhost:${port}${BASE}  (dil modeli: ${llm ? `${llm.provider}/${llm.model}` : "yapılandırılmamış"})`));
  const stop = () => server.close(() => db.end().then(() => process.exit(0)));
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
}
