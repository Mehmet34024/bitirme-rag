import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { selectRecord } from "../src/retrieval/recordSelector.ts";
import type { CalendarRecord, QueryContext, SourceDocument } from "../src/retrieval/recordSelector.ts";

const dataDir = join(import.meta.dirname, "..", "..", "data");
const readJson = (p: string): any => JSON.parse(readFileSync(join(dataDir, p), "utf8"));

const documents: SourceDocument[] = readJson("sources/documents.json");
const records: CalendarRecord[] = readJson("sources/takvim-kayitlari.json").records;
const questions: any[] = readJson("eval/ornek-sorular.json").questions;

const TODAY = "2026-12-15";
const OLD_DOC = "yazmf-2025-26-bahar-bitirme-duyurusu";
const select = (event: string, ctx: QueryContext, today = TODAY) =>
  selectRecord(event, ctx, records, documents, today);

for (const q of questions) {
  test(`${q.id} (${q.category}) → ${q.expectedBehavior}`, () => {
    const r = select(q.parsed.event, q.parsed.context);
    assert.equal(r.status, q.expectedBehavior);
    if (r.status === "answered") {
      assert.equal(r.document.id, q.expectedDocumentId);
      assert.equal(r.record.id, q.expectedRecordId);
      assert.equal(r.record.date, q.expectedDate);
    }
    if (r.status === "needs_clarification") {
      assert.deepEqual(r.missing, q.expectedMissing);
    }
  });
}

test("güncel soruda eski dönem belgesi seçilmez ve izde nedeni yazar", () => {
  const contexts: QueryContext[] = [
    { curriculum: "2021", course: "YMU401" },
    { curriculum: "2021", course: "YMU414" },
    { curriculum: "2018" },
  ];
  for (const event of ["birinci_ara_rapor", "ikinci_ara_rapor", "kitapcik_teslim"]) {
    for (const ctx of contexts) {
      const r = select(event, ctx);
      if (r.status === "answered") assert.notEqual(r.document.id, OLD_DOC);
      for (const t of r.trace.filter((t) => t.recordId.startsWith("bahar2526"))) {
        assert.equal(t.kept, false, `${t.recordId} elenmeliydi`);
      }
    }
  }
});

test("dönem belirtilmezse varsayım cevapta açıkça yazılır", () => {
  const r = select("birinci_ara_rapor", { curriculum: "2021", course: "YMU401" });
  assert.equal(r.status, "answered");
  assert.match(r.assumptions.join(" "), /2026-2027 Güz/);
});

test("2021 müfredatında ders belirtilmezse ders sorulur", () => {
  const r = select("birinci_ara_rapor", { curriculum: "2021" });
  assert.equal(r.status, "needs_clarification");
  assert.deepEqual(r.missing, ["course"]);
  assert.deepEqual(r.options.map((o) => o.value), ["YMU401", "YMU414"]);
});

test("2018 müfredatında ders sorulmadan cevaplanır", () => {
  const r = select("birinci_ara_rapor", { curriculum: "2018" });
  assert.equal(r.status, "answered");
  assert.equal(r.record.date, "2026-11-06");
});

test("yalnızca yıl verilirse dönem sorulur", () => {
  const r = select("birinci_ara_rapor", { academicYear: "2025-2026", curriculum: "2021" });
  assert.equal(r.status, "needs_clarification");
  assert.deepEqual(r.missing, ["term"]);
});

test("koleksiyonda olmayan dönem → doğrulanmış cevap yok", () => {
  const r = select("birinci_ara_rapor", { academicYear: "2019-2020", term: "guz", curriculum: "2021", course: "YMU401" });
  assert.equal(r.status, "no_verified_answer");
});

test("hiçbir takvimin geçerli olmadığı tarihte uydurma yapılmaz", () => {
  const r = select("birinci_ara_rapor", { curriculum: "2021", course: "YMU401" }, "2027-03-01");
  assert.equal(r.status, "no_verified_answer");
});

// Ham sayfalar data/raw önbelleğinde (repoya girmez); yoksa test atlanır.
const rawPath = (d: SourceDocument) => join(dataDir, "..", (d as any).rawPath);
test("her kaydın alıntısı ham belgede birebir geçiyor ve tarihle tutarlı", {
  skip: !documents.every((d) => existsSync(rawPath(d))) && "data/raw önbelleği yok",
}, () => {
  const raw = new Map(documents.map((d) => [d.id, readFileSync(rawPath(d), "utf8")]));
  for (const r of records) {
    assert.ok(raw.get(r.documentId)!.includes(r.quote), `${r.id}: alıntı belgede yok`);
    const [y, m, d] = r.date.split("-");
    assert.equal(r.quote, `${d}.${m}.${y}`, `${r.id}: tarih/alıntı uyuşmuyor`);
  }
});
