// Yanıt ölçümü (gerçek dil modeli): npm run eval:answer -- [--models m1,m2] [--delay-ms 4000] [--set data/eval/mini-set.json]
// Her soru /ask akışından geçer (erişim + model + alıntı doğrulama). Ölçütler: üç durumlu davranış doğruluğu, cevaplananlarda
// kaynak eşleşmesi (beklenen pasaj alıntılandı mı), alıntı doğrulama reddi sayısı, gecikme, token. İz kaydı yazılmaz.
// Ücretsiz katman dakikalık istek sınırı için çağrılar arası bekleme (--delay-ms) vardır; 429 gelirse bir kez Retry-After
// (yoksa 60 sn) bekler, ikinci 429'da (günlük kota) sonuçları kaydedip DURUR. --resume ile aynı --out dosyasından kalınan
// yerden devam edilir (hatalı sorular yeniden denenir). Sonuç dosyası her sorudan sonra yazılır; soru başına hata koşuyu düşürmez.
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createPool, loadEnv, ROOT } from "../db/pool.ts";
import { getExtractor } from "../embedding/bgeM3.ts";
import { ask, type AskResponse } from "../answer/ask.ts";
import { GeminiClient, LlmError } from "../answer/llm.ts";

const arg = (f: string) => { const i = process.argv.indexOf(f); return i > 0 ? process.argv[i + 1] : undefined; };
loadEnv();
const key = process.env.LLM_API_KEY?.trim();
if (process.env.LLM_PROVIDER !== "gemini" || !key) throw new Error(".env: LLM_PROVIDER=gemini ve LLM_API_KEY gerekli");
const models = (arg("--models") ?? process.env.LLM_MODEL ?? "").split(",").map((m) => m.trim()).filter(Boolean);
if (!models.length) throw new Error("--models veya .env LLM_MODEL gerekli");
const delayMs = Number(arg("--delay-ms") ?? 4000);
const setPath = arg("--set") ?? "data/eval/mini-set.json";
const outName = arg("--out") ?? "gun5-yanit.json";
const resume = process.argv.includes("--resume");

interface Q { id: string; category: string; question: string; expectedBehavior: AskResponse["status"];
  expectedMissing?: string[]; relevant?: { documentId: string; contains: string }[] }
const set = JSON.parse(readFileSync(join(ROOT, setPath), "utf8")) as { today: string; questions: Q[] };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Row = Record<string, unknown> & { id: string };
type LlmTrace = { inputTokens?: number; outputTokens?: number; latencyMs?: number; output?: unknown };
const outDir = join(ROOT, "data", "eval", "sonuclar");
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, outName);

// --resume: önceki dosyadaki hatasız satırlar korunur, kalan / hatalı sorular çalıştırılır.
const previous = new Map<string, Row[]>();
if (resume) {
  if (!existsSync(outPath)) throw new Error(`--resume: ${outName} yok`);
  const p = JSON.parse(readFileSync(outPath, "utf8")) as { set: string; models: { model: string; perQuestion: Row[] }[] };
  if (p.set !== setPath) throw new Error(`--resume: dosya başka set için (${p.set})`);
  for (const m of p.models) previous.set(m.model, m.perQuestion.filter((r) => !r.error));
}

const summarize = (rows: Row[]) => {
  const judged = rows.filter((x) => x.sourceOk === true || x.sourceOk === false);
  const llm = rows.map((x) => x.llm as LlmTrace | undefined).filter((x): x is LlmTrace => !!x);
  const genMs = llm.reduce((s, x) => s + (x.latencyMs ?? 0), 0);
  return {
    done: `${rows.length}/${set.questions.length}`,
    behavior: `${rows.filter((x) => x.behaviorOk).length}/${rows.length}`,
    sourceMatch: `${judged.filter((x) => x.sourceOk).length}/${judged.length}`,
    quoteRejected: rows.filter((x) => x.reason === "quote_verification_failed").length,
    errors: rows.filter((x) => x.error).length,
    avgGenerationMs: llm.length ? Math.round(genMs / llm.length) : null, llmCalls: llm.length,
    inputTokens: llm.reduce((s, x) => s + (x.inputTokens ?? 0), 0), outputTokens: llm.reduce((s, x) => s + (x.outputTokens ?? 0), 0),
  };
};

const pool = createPool();
let stopped: string | null = null;
const report: Record<string, unknown>[] = [];
const save = () => writeFileSync(outPath, JSON.stringify({ set: setPath, today: set.today, complete: !stopped && report.length === models.length &&
  report.every((m) => (m.perQuestion as Row[]).length === set.questions.length), stoppedReason: stopped, models: report }, null, 2));
try {
  await getExtractor();
  for (const model of models) {
    const llm = new GeminiClient(model, key);
    const done = new Map((previous.get(model) ?? []).map((r) => [r.id, r]));
    const rows: Row[] = [];
    const entry: Record<string, unknown> = { model, perQuestion: rows };
    report.push(entry);
    for (const q of set.questions) {
      const old = done.get(q.id);
      if (old) { rows.push(old); continue; }
      let res: { response: AskResponse; trace: Record<string, unknown> } | null = null;
      let error: string | null = null;
      for (let attempt = 0; attempt < 2 && !res && !error && !stopped; attempt++) {
        try { res = await ask(pool, q.question, {}, { llm, today: set.today, log: false }); }
        catch (e) {
          if (e instanceof LlmError && e.kind === "rate_limited") {
            if (attempt === 0) { const w = e.retryAfterSec ?? 60; console.log(`${model}  ${q.id} 429 -> ${w} sn bekleniyor`); await sleep(w * 1000); }
            else stopped = `${model} ${q.id}: ikinci 429 (${e.message.slice(0, 300)})`;
          } else error = e instanceof LlmError ? `${e.kind}: ${e.message}` : e instanceof Error ? e.message : String(e);
        }
      }
      if (stopped) break;
      const expectSource = q.expectedBehavior === "answered" && !!q.relevant?.length;
      if (!res) {
        rows.push({ id: q.id, expected: q.expectedBehavior, got: null, error, behaviorOk: false, sourceOk: expectSource ? false : null });
        console.log(`${model}  ${q.id} ✘ HATA: ${error}`);
      } else {
        const r = res.response, lt = res.trace.llm as LlmTrace | undefined;
        const missingOk = r.status !== "needs_clarification" || q.expectedMissing === undefined ||
          JSON.stringify(r.clarification.missing) === JSON.stringify(q.expectedMissing);
        const behaviorOk = r.status === q.expectedBehavior && missingOk;
        const srcOk = expectSource
          ? r.status === "answered" && r.citations.some((c) => q.relevant!.some((x) => c.documentId === x.documentId)) : null;
        rows.push({ id: q.id, expected: q.expectedBehavior, got: r.status,
          ...(r.status === "no_verified_answer" ? { reason: r.reason } : {}),
          ...(r.status === "needs_clarification" ? { missing: r.clarification.missing } : {}),
          behaviorOk, sourceOk: srcOk, answer: r.status === "answered" ? r.answer : undefined,
          citations: r.status === "answered" ? r.citations.map((c) => ({ documentId: c.documentId, quote: c.quote, verified: c.quoteVerified })) : undefined,
          // "insufficient" / ayrıştırılamayan çıktı / alıntı reddi ayrımı için modelin ham (ayrıştırılmış) çıktısı
          modelOutput: r.status === "no_verified_answer" ? lt?.output : undefined,
          verification: res.trace.verification,
          llm: lt ? { latencyMs: lt.latencyMs, inputTokens: lt.inputTokens, outputTokens: lt.outputTokens } : undefined,
          retrievalMs: r.timingsMs.retrieval, totalMs: r.timingsMs.total });
        console.log(`${model}  ${q.id} ${behaviorOk ? "✔" : "✘"} beklenen ${q.expectedBehavior}, çıkan ${r.status}` +
          `${r.status === "no_verified_answer" ? ` (${r.reason})` : ""}${srcOk === false ? "  [kaynak yanlış]" : ""}  ${r.timingsMs.total} ms`);
      }
      Object.assign(entry, summarize(rows));
      save();
      if (!res || res.trace.llm) await sleep(delayMs);
    }
    Object.assign(entry, summarize(rows));
    const s = summarize(rows);
    console.log(`\n== ${model}: yapılan ${s.done}, davranış ${s.behavior}, kaynak eşleşme ${s.sourceMatch}, alıntı reddi ${s.quoteRejected}, ` +
      `hata ${s.errors}, ort. üretim ${s.avgGenerationMs} ms, ${s.llmCalls} çağrı, token ${s.inputTokens}/${s.outputTokens}\n`);
    if (stopped) break;
  }
  save();
  if (stopped) {
    console.log(`DURDU: ${stopped}\nDevam: npm run eval:answer -- --set ${setPath} --out ${outName} --delay-ms ${delayMs}` +
      `${arg("--models") ? ` --models ${models.join(",")}` : ""} --resume`);
    process.exitCode = 2;
  }
  console.log(`Ayrıntı: data/eval/sonuclar/${outName}`);
} finally {
  await pool.end();
}
