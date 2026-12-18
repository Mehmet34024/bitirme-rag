// Gün 6: arayüzün dayandığı HTTP sözleşmesi (docs/api-sozlesmesi.md v1) uçtan uca — gerçek HTTP sunucusu + gerçek DB + SAHTE model.
// answer.test.ts'teki HTTP testi doğrulama/404/413/429/CORS'u kapsar; burada: üç durumun tam cevap şekli, netleştirme -> ikinci tur,
// /traces iz yapısı (arayüzdeki "Neden bu kaynak?" paneli), 503/504/500 eşlemesi, preflight, bozuk gövde, DB kapalıyken davranış.
// Yazılan tek şey query_logs satırlarıdır; test sonunda yalnızca bu testin traceId'leri silinir. DB kapalıysa "skip".
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { createPool } from "../src/db/pool.ts";
import { LlmError, type LlmClient, type LlmRequest } from "../src/answer/llm.ts";
import { createApp, type AppDeps } from "../src/server.ts";

let pool: pg.Pool | undefined;
try { pool = createPool(); await pool.query("SELECT 1"); }
catch (e) { console.warn(`Veritabanına bağlanılamadı, DB testleri atlanıyor: ${(e as Error).message}`); await pool?.end(); pool = undefined; }
const skip = !pool && "veritabanı yok (npm run db:up)";
const TODAY = "2026-12-16";
const ORIGIN = "http://localhost:5173";
const traceIds: string[] = [];
after(async () => {
  if (pool && traceIds.length) await pool.query("DELETE FROM query_logs WHERE id = ANY($1::uuid[])", [traceIds]);
  await pool?.end();
});

/** Sahte model: istemdeki pasajlardan `needle`'ı içeren ilkinden birebir alıntı yapar. */
function quotingLlm(answer: string, needle: string): LlmClient & { calls: number; lastInput: string } {
  return {
    provider: "sahte", model: "test", calls: 0, lastInput: "",
    async generateJson(req: LlmRequest) {
      this.calls++;
      this.lastInput = req.input;
      const passages = [...req.input.matchAll(/<pasaj id="(P\d+)"[^>]*>\n([\s\S]*?)\n<\/pasaj>/g)];
      const hit = passages.find((m) => m[2]!.includes(needle));
      const out = hit
        ? { status: "answered", answer, citations: [{ passage: hit[1], quote: hit[2]!.slice(Math.max(0, hit[2]!.indexOf(needle) - 40), hit[2]!.indexOf(needle) + needle.length) }] }
        : { status: "insufficient", answer: "Pasajlarda yok.", citations: [] };
      return { text: JSON.stringify(out), inputTokens: 1, outputTokens: 1, latencyMs: 1 };
    },
  };
}
const throwing = (e: Error): LlmClient => ({ provider: "sahte", model: "t", async generateJson() { throw e; } });

async function withServer(deps: AppDeps, fn: (api: { base: string; post(p: string, body: unknown): Promise<Response> }) => Promise<void>) {
  const server = createServer(createApp(deps, ORIGIN));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  const post = (p: string, body: unknown) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body) });
  try { await fn({ base, post }); } finally { await new Promise((r) => server.close(r)); }
}
const ask = async (post: (p: string, b: unknown) => Promise<Response>, body: unknown) => {
  const r = await post("/ask", body);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type") ?? "", /application\/json/);
  const j = await r.json();
  traceIds.push(j.traceId);
  return j;
};
const CITATION_KEYS = ["documentId", "pageFrom", "pageTo", "publishedAt", "quote", "quoteVerified", "section", "status", "title", "url"];

test("üç durum HTTP üzerinden sözleşmedeki şekille döner; netleştirme seçimi ikinci turda cevaplanır", { skip }, async () => {
  const llm = quotingLlm("2026-2027 Güz döneminde 2021 müfredatı Bitirme I için birinci ara rapor son tarihi 28.12.2026.", "28.12.2026");
  await withServer({ db: pool!, llm, today: TODAY }, async ({ post }) => {
    // (b) eksik bilgi -> netleştirme; model çağrılmaz
    const c = await ask(post, { question: "Ara rapor ne zaman?" });
    assert.equal(c.status, "needs_clarification");
    assert.equal(llm.calls, 0);
    assert.ok(c.clarification.question.length > 0);
    assert.ok(c.clarification.missing.length > 0);
    for (const o of c.clarification.options) {
      assert.deepEqual(Object.keys(o).sort(), ["field", "label", "value"]);
      assert.ok(c.clarification.missing.includes(o.field));
    }
    assert.equal(typeof c.timingsMs.total, "number");

    // arayüz akışı: seçilen seçenek(ler) context'e eklenip aynı soru yeniden sorulur
    const a = await ask(post, { question: "Ara rapor ne zaman?", context: { curriculum: "2021", course: "YMU401" } });
    assert.equal(a.status, "answered");
    assert.equal(llm.calls, 1);
    // regresyon (Gün 6 canlı demoda bulundu): seçilen bağlam modele iletilmeli; soru metni tek başına hâlâ belirsiz
    const baglam = /<baglam>([\s\S]*?)<\/baglam>/.exec(llm.lastInput)![1]!;
    assert.match(baglam, /Kullanıcının bağlamı: .*2021 müfredatı; ders Bitirme Projesi I \(YMU401\)/);
    assert.deepEqual(Object.keys(a.citations[0]).sort(), CITATION_KEYS);
    assert.equal(a.citations[0].documentId, "yazmf-2026-27-guz-bitirme-takvimi");
    assert.equal(a.citations[0].quoteVerified, true);
    assert.ok(a.citations[0].quote.includes("28.12.2026"));
    assert.ok(Array.isArray(a.assumptions));
    assert.equal(typeof a.timingsMs.generation, "number");

    // (c) belgede yok -> doğrulanmış cevap yok (önerilen kaynaklar Citation şeklinde)
    const n = await ask(post, { question: "Erasmus başvuruları ne zaman yapılıyor?" });
    assert.equal(n.status, "no_verified_answer");
    assert.equal(n.reason, "insufficient_evidence");
    assert.ok(n.message.length > 0);
    for (const s of n.suggestedSources) assert.deepEqual(Object.keys(s).sort(), CITATION_KEYS);
  });
});

test("/traces: arayüzün 'Neden bu kaynak?' panelindeki alanlar izde var", { skip }, async () => {
  const llm = quotingLlm("Son tarih 28.12.2026.", "28.12.2026");
  await withServer({ db: pool!, llm, today: TODAY }, async ({ base, post }) => {
    const a = await ask(post, { question: "2021 müfredatındayım, Bitirme I alıyorum. Birinci ara rapor ne zaman?" });
    assert.equal(a.status, "answered");
    const r = await fetch(`${base}/traces/${a.traceId}`);
    assert.equal(r.status, 200);
    const t = await r.json();
    assert.equal(t.outcome, "answered");
    const ret = t.trace.retrieval;
    assert.deepEqual(ret.scope, { academicYear: "2026-2027", term: "guz", explicit: false });
    assert.ok(ret.documents.some((d: { kept: boolean }) => d.kept) && ret.documents.some((d: { kept: boolean }) => !d.kept));
    assert.ok(ret.documents.every((d: { reason: string }) => d.reason.length > 0));
    assert.ok(ret.hits.length > 0 && ret.hits.every((h: { passage: string; score: number }) => /^P\d+$/.test(h.passage) && h.score > 0));
    assert.equal(t.trace.llm.model, "test");
    assert.equal(t.trace.verification.ok, true);
    // olmayan / bozuk iz kimliği
    assert.equal((await fetch(`${base}/traces/00000000-0000-0000-0000-000000000000`)).status, 404);
    assert.equal((await fetch(`${base}/traces/abc`)).status, 404);
  });
});

test("model hataları: yapılandırılmamış -> 503, zaman aşımı -> 504, beklenmeyen -> 500; hata gövdesi sözleşme şeklinde", { skip }, async () => {
  const Q = "2021 müfredatındayım, Bitirme I alıyorum. Birinci ara rapor ne zaman?";
  const cases: [LlmClient | null, number, string][] = [
    [null, 503, "DEPENDENCY_UNAVAILABLE"],
    [throwing(new LlmError("timeout", "x")), 504, "UPSTREAM_TIMEOUT"],
    [throwing(new LlmError("unavailable", "x")), 503, "DEPENDENCY_UNAVAILABLE"],
    [throwing(new Error("beklenmeyen")), 500, "INTERNAL_ERROR"],
  ];
  const origError = console.error;
  console.error = () => {};                                         // 5xx sunucu günlüğü test çıktısını kirletmesin
  try {
    for (const [llm, status, code] of cases) {
      await withServer({ db: pool!, llm, today: TODAY }, async ({ post }) => {
        const r = await post("/ask", { question: Q });
        assert.equal(r.status, status, code);
        const body = await r.json();
        assert.equal(body.error.code, code);
        assert.equal(typeof body.error.message, "string");
        assert.equal(typeof body.error.details, "object");
        if (status === 500) assert.ok(!body.error.message.includes("beklenmeyen"));   // iç hata metni dışarı sızmaz
      });
    }
  } finally { console.error = origError; }
});

test("istek doğrulama ve CORS ön uçuş", { skip }, async () => {
  await withServer({ db: pool!, llm: null, today: TODAY }, async ({ base, post }) => {
    const pre = await fetch(base + "/ask", { method: "OPTIONS", headers: { origin: ORIGIN, "access-control-request-method": "POST" } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), ORIGIN);
    assert.match(pre.headers.get("access-control-allow-methods") ?? "", /POST/);
    assert.match(pre.headers.get("access-control-allow-headers") ?? "", /content-type/);
    assert.equal(pre.headers.get("access-control-expose-headers"), "retry-after");   // arayüz 429'da bekleme süresini okur

    const bad: [unknown, RegExp][] = [
      ["{bozuk", /JSON/], ["", /JSON gövde gerekli/], ["[1,2]", /JSON nesnesi/],
      [{ question: 12 }, /metin/], [{ question: "  ab  " }, /en az 3/],
      [{ question: "Ara rapor ne zaman?", context: "2021" }, /nesne/],
      [{ question: "Ara rapor ne zaman?", context: { academicYear: "2026-2028" } }, /ardışık/],
      [{ question: "Ara rapor ne zaman?", context: { term: "kis" } }, /bilinmeyen değer/],
      [{ question: "Ara rapor ne zaman?", context: { ogrenciNo: "123" } }, /bilinmeyen alan/],
    ];
    for (const [body, msg] of bad) {
      const r = await post("/ask", body);
      assert.equal(r.status, 400, String(body));
      const j = await r.json();
      assert.equal(j.error.code, "VALIDATION_ERROR");
      assert.match(j.error.message, msg);
    }
    assert.equal((await fetch(base + "/ask")).status, 404);                       // GET /ask yok
    assert.equal((await fetch(base + "/documents/olmayan-belge")).status, 404);
    const docs = await (await fetch(base + "/documents")).json();
    assert.equal(docs.documents.length, 14);
  });
});

test("veritabanı kapalı: /health 503 degraded, /ask 503 DEPENDENCY_UNAVAILABLE", async () => {
  const dead = new pg.Pool({ host: "127.0.0.1", port: 1, user: "x", database: "x", connectionTimeoutMillis: 1000 });
  const origError = console.error;
  console.error = () => {};
  try {
    await withServer({ db: dead, llm: null, today: TODAY }, async ({ base, post }) => {
      const h = await fetch(base + "/health");
      assert.equal(h.status, 503);
      assert.deepEqual(await h.json(), { status: "degraded", db: "unavailable", llm: "unconfigured" });
      const r = await post("/ask", { question: "Toplam staj süresi kaç iş günü?" });
      assert.equal(r.status, 503);
      assert.equal((await r.json()).error.code, "DEPENDENCY_UNAVAILABLE");
    });
  } finally { console.error = origError; await dead.end(); }
});
