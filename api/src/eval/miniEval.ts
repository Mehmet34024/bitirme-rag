// Mini set ölçümü: npm run eval:mini [-- --set data/eval/mini-set.json]
// Beş yapılandırma karşılaştırılır: vektör / anahtar sözcük (filtresiz = Gün 3 temel çizgisi), aynıları
// metaveri filtresiyle, hibrit (filtre + RRF). Ölçütler: Recall@3, yasaklı pasaj sızıntısı (ilk 3'te eski
// sürüm / başka kitle), üç durumlu davranış doğruluğu (yalnızca hibrit), ortalama süre.
// Kanıt eşiği: tüm sorgular eşiksiz (minEvidence=0) çalıştırılır, durum eşik taramasıyla sonradan hesaplanır
// (eşik yalnızca "en iyi kosinüs < eşik -> insufficient_evidence" kuralını etkiler).
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createPool, ROOT } from "../db/pool.ts";
import { getExtractor } from "../embedding/bgeM3.ts";
import { retrieve, DEFAULT_MIN_EVIDENCE, type Hit, type Mode, type Retrieval } from "../retrieval/retrieve.ts";

interface PassageRef { documentId?: string; contains?: string; courseCode?: string; curriculum?: string }
interface Question {
  id: string; category: string; question: string; expectedBehavior: Retrieval["status"];
  expectedMissing?: string[]; relevant?: PassageRef[]; forbidden?: PassageRef[];
}
const setPath = (() => { const i = process.argv.indexOf("--set"); return i > 0 ? process.argv[i + 1]! : "data/eval/mini-set.json"; })();
// --out: sonuç dosyası adı (data/eval/sonuclar altında); verilmezse Gün 4 adı korunur.
const outName = (() => { const i = process.argv.indexOf("--out"); return i > 0 ? process.argv[i + 1]! : "gun4-mini.json"; })();
const set = JSON.parse(readFileSync(join(ROOT, setPath), "utf8")) as { today: string; questions: Question[] };
const K = 3;

const matches = (h: Hit, r: PassageRef): boolean =>
  (r.documentId === undefined || h.documentId === r.documentId) &&
  (r.contains === undefined || h.text.includes(r.contains)) &&
  (r.courseCode === undefined || h.courseCodes.includes(r.courseCode)) &&
  (r.curriculum === undefined || h.curricula.includes(r.curriculum));

const CONFIGS: { name: string; mode: Mode; filter: boolean }[] = [
  { name: "vektör (filtresiz)", mode: "vector", filter: false },
  { name: "anahtar (filtresiz)", mode: "keyword", filter: false },
  { name: "vektör + filtre", mode: "vector", filter: true },
  { name: "anahtar + filtre", mode: "keyword", filter: true },
  { name: "hibrit + filtre", mode: "hybrid", filter: true },
];

const pool = createPool();
try {
  // 1) Altın pasajlar veritabanında gerçekten var mı (metin parçası birebir)?
  for (const q of set.questions) for (const r of q.relevant ?? []) {
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM chunks c JOIN documents d ON d.id = c.document_id
       WHERE c.document_id = $1 AND strpos(c.text, $2) > 0
         AND ($3::text IS NULL OR $3 = ANY(coalesce(c.course_codes, '{}')))
         AND ($4::text IS NULL OR $4 = ANY(coalesce(c.curricula, d.curricula)))`,
      [r.documentId, r.contains, r.courseCode ?? null, r.curriculum ?? null]);
    if (rows[0].n === 0) throw new Error(`${q.id}: altın pasaj bulunamadı (${r.documentId}: "${r.contains}")`);
  }
  await getExtractor();

  const report: Record<string, unknown>[] = [];
  const hybridRuns: { q: Question; r: Retrieval }[] = [];
  for (const cfg of CONFIGS) {
    let found = 0, judged = 0, leaks = 0, ms = 0;
    const perQ: Record<string, unknown>[] = [];
    for (const q of set.questions) {
      const r = await retrieve(pool, q.question, { mode: cfg.mode, filter: cfg.filter, k: K, today: set.today, minEvidence: 0 });
      ms += r.trace.latencyMs;
      const top = r.hits.slice(0, K);
      const hit = q.relevant?.length ? top.some((h) => q.relevant!.some((ref) => matches(h, ref))) : null;
      if (hit !== null) { judged++; if (hit) found++; }
      const leak = top.filter((h) => (q.forbidden ?? []).some((ref) => matches(h, ref))).map((h) => h.chunkId);
      if (leak.length) leaks++;
      if (cfg.mode === "hybrid") hybridRuns.push({ q, r });
      perQ.push({ id: q.id, recall: hit, leak, top: top.map((h) => `#${h.chunkId} ${h.documentId}`),
        topCos: r.trace.topVectorScore, status: r.status });
    }
    const leakable = set.questions.filter((q) => q.forbidden?.length).length;
    console.log(`${cfg.name.padEnd(20)} Recall@3 ${found}/${judged} = ${(100 * found / judged).toFixed(1)}%   ` +
      `sızıntı ${leaks}/${leakable}   ort. süre ${(ms / set.questions.length).toFixed(0)} ms`);
    for (const p of perQ) if (p.recall === false || (p.leak as number[]).length)
      console.log(`    ${p.id}: ${p.recall === false ? "kaçırdı" : ""}${(p.leak as number[]).length ? " sızıntı " + (p.leak as number[]).join(",") : ""}  ilk3: ${(p.top as string[]).join(" | ")}`);
    report.push({ config: cfg.name, recallAt3: found / judged, found, judged, leaks, leakable, avgMs: ms / set.questions.length, perQuestion: perQ });
  }

  // 2) Kanıt eşiği taraması (hibrit + filtre). Durum = eşik altıysa insufficient_evidence, değilse eşiksiz durum.
  console.log("\nEn iyi kosinüs (hibrit + filtre, filtre sonrası):");
  for (const { q, r } of hybridRuns)
    console.log(`  ${q.id} ${q.category.padEnd(18)} ${r.trace.topVectorScore?.toFixed(3)}  beklenen ${q.expectedBehavior}`);
  const statusAt = (r: Retrieval, t: number) =>
    r.trace.topVectorScore === null || r.trace.topVectorScore < t ? "no_verified_answer" : r.status;
  console.log("\nEşik  davranış doğruluğu");
  const sweep: Record<string, number> = {};
  for (let t = 0.40; t <= 0.651; t += 0.025) {
    const ok = hybridRuns.filter(({ q, r }) => statusAt(r, t) === q.expectedBehavior).length;
    sweep[t.toFixed(3)] = ok;
    console.log(`  ${t.toFixed(3)}  ${ok}/${hybridRuns.length}${Math.abs(t - DEFAULT_MIN_EVIDENCE) < 1e-9 ? "   <- varsayılan" : ""}`);
  }
  console.log(`\nVarsayılan eşikte (${DEFAULT_MIN_EVIDENCE}) hatalı davranışlar:`);
  for (const { q, r } of hybridRuns) {
    const s = statusAt(r, DEFAULT_MIN_EVIDENCE);
    const missingOk = s !== "needs_clarification" || r.status !== "needs_clarification" ||
      JSON.stringify(r.missing) === JSON.stringify(q.expectedMissing);
    if (s !== q.expectedBehavior || !missingOk) console.log(`  ${q.id}: beklenen ${q.expectedBehavior}, çıkan ${s}`);
  }

  const out = join(ROOT, "data", "eval", "sonuclar");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, outName), JSON.stringify({ set: setPath, today: set.today, k: K,
    minEvidence: DEFAULT_MIN_EVIDENCE, configs: report, thresholdSweep: sweep }, null, 2));
  console.log(`\nAyrıntı: data/eval/sonuclar/${outName}`);
} finally {
  await pool.end();
}
