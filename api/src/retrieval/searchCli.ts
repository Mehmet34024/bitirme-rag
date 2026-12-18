// Deneme araması: npm run search -- "soru" [k] [--mode vector|keyword|both|hybrid] [--no-filter] [--today YYYY-MM-DD]
//   both   : Gün 3 karşılaştırması (filtresiz vektör + anahtar sözcük, ham puanlar)
//   hybrid : Gün 4 akışı (bağlam çıkarımı + metaveri filtresi + RRF + üç durumlu karar); --mode vector|keyword
//            de aynı akışı o tek listeyle çalıştırır. --no-filter metaveri filtresini kapatır (karşılaştırma için).
import { createPool } from "../db/pool.ts";
import { getExtractor } from "../embedding/bgeM3.ts";
import { vectorSearch, type VectorHit } from "./vectorSearch.ts";
import { keywordSearch } from "./keywordSearch.ts";
import { retrieve, type Hit, type Mode } from "./retrieve.ts";
import { scopeLabel } from "./validity.ts";

const args = process.argv.slice(2);
const take = (flag: string, withValue: boolean): string | undefined => {
  const i = args.indexOf(flag);
  return i < 0 ? undefined : args.splice(i, withValue ? 2 : 1)[withValue ? 1 : 0];
};
const mode = take("--mode", true) ?? "hybrid";
const today = take("--today", true);
const filter = take("--no-filter", false) === undefined;
// PowerShell 5.1 -> npm.cmd tırnakları düşürür ve soru sözcüklere bölünür: sondaki sayı k, kalan sözcükler soru.
const k = args.length > 1 && /^\d+$/.test(args.at(-1)!) ? args.pop()! : "3";
const query = args.join(" ").trim();
if (!query || !["vector", "keyword", "both", "hybrid"].includes(mode) || Number(k) < 1 || Number(k) > 20) {
  throw new Error('Kullanım: npm run search -- "soru" [k] [--mode vector|keyword|both|hybrid] [--no-filter] [--today YYYY-MM-DD]');
}

const short = (t: string): string => {
  t = t.replace(/\s+/g, " ");
  return t.length > 170 ? t.slice(0, 95) + " … " + t.slice(-70) : t;   // takvimde tarih sonda
};
const meta = (cur: string[] | null, codes: string[] | null): string =>
  [cur?.length && `müfredat ${cur.join(",")}`, codes?.length && codes.join(",")].filter(Boolean).join(" | ");

function printRaw(label: string, hits: VectorHit[], ms: number): void {
  console.log(`=== ${label} (${ms.toFixed(0)} ms) ===`);
  if (!hits.length) console.log("   (sonuç yok)\n");
  hits.forEach((h, i) => {
    const m = meta(h.curricula, h.courseCodes);
    console.log(`${i + 1}. [${h.score.toFixed(3)}] #${h.chunkId} ${h.documentId}${m ? "  (" + m + ")" : ""}`);
    console.log(`   ${short(h.text)}\n`);
  });
}

function printHits(hits: Hit[]): void {
  hits.forEach((h, i) => {
    const m = meta(h.curricula, h.courseCodes);
    const ranks = `vektör ${h.vectorRank ?? "-"}${h.vectorScore !== null ? ` (${h.vectorScore.toFixed(3)})` : ""}, anahtar ${h.keywordRank ?? "-"}`;
    console.log(`${i + 1}. [${h.score.toFixed(4)}] #${h.chunkId} ${h.documentId}${m ? "  (" + m + ")" : ""}  <- ${ranks}`);
    console.log(`   ${short(h.text)}\n`);
  });
}

const pool = createPool();
try {
  console.log(`Soru: ${query}\n`);
  await getExtractor();                       // model yükleme süresi sorgu süresine karışmasın
  if (mode === "both") {
    let t0 = performance.now();
    printRaw("VEKTÖR (bge-m3, kosinüs, filtresiz)", await vectorSearch(pool, query, Number(k)), performance.now() - t0);
    t0 = performance.now();
    printRaw("ANAHTAR SÖZCÜK (FTS turkish, ts_rank, filtresiz)", await keywordSearch(pool, query, Number(k)), performance.now() - t0);
  } else {
    const r = await retrieve(pool, query, { mode: mode as Mode, k: Number(k), filter, ...(today ? { today } : {}) });
    const t = r.trace;
    console.log(`Çıkarılan bağlam : ${JSON.stringify(t.parsed.context)}  ${JSON.stringify(t.parsed.matched)}`);
    console.log(`Kapsam           : ${t.scope ? scopeLabel(t.scope) + (t.scope.explicit ? " (açık)" : " (varsayılan)") : "filtre kapalı"}`);
    for (const a of r.assumptions) console.log(`Varsayım         : ${a}`);
    if (t.documents.length) {
      console.log("Belgeler         :");
      for (const d of t.documents) console.log(`   ${d.kept ? "+" : "-"} ${d.documentId.padEnd(38)} ${d.reason}`);
    }
    console.log(`En iyi kosinüs   : ${t.topVectorScore?.toFixed(3) ?? "-"}`);
    console.log(`\n=== ${mode.toUpperCase()}${filter ? " + metaveri filtresi" : " (filtresiz)"} (${t.latencyMs} ms) ===`);
    console.log(`DURUM: ${r.status}${r.status === "no_verified_answer" ? ` (${r.reason})` : ""}`);
    if (r.status === "needs_clarification")
      console.log(`Netleştirme: ${r.question}  seçenekler: ${r.options.map((o) => o.label).join(" / ")}`);
    console.log();
    printHits(r.hits);
  }
} finally {
  await pool.end();
}
