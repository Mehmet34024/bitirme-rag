// Gün 4 erişim mantığı: bağlam çıkarımı, kapsam/geçerlilik kararları, netleştirme kuralı (saf, DB'siz).
// Uçtan uca (DB + model) davranış: npm run eval:mini.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQuery, mergeContext } from "../src/retrieval/queryParser.ts";
import { decideDocuments, resolveScope, yearOf, type DocumentMeta } from "../src/retrieval/validity.ts";
import { clarification, FILTERED_VECTOR_SQL, FILTERED_KEYWORD_SQL, type Hit } from "../src/retrieval/retrieve.ts";

test("bağlam çıkarımı: yıl, dönem, müfredat, bitirme dersi", () => {
  assert.deepEqual(parseQuery("2025-2026 bahar döneminde 2021 müfredatıyla Bitirme I'i alan öğrenci").context,
    { academicYear: "2025-2026", term: "bahar", curriculum: "2021", course: "YMU401" });
  assert.deepEqual(parseQuery("2021 müfredatı Bitirme II öğrencisiyim").context, { curriculum: "2021", course: "YMU414" });
  assert.deepEqual(parseQuery("YMÜ414 kitapçık 2025/26 güzde").context,
    { academicYear: "2025-2026", term: "guz", course: "YMU414" });
  assert.deepEqual(parseQuery("Bitirme Projesi–I ara rapor").context, { course: "YMU401" });
  assert.deepEqual(parseQuery("BİTİRME PROJESİ II YAZ OKULU").context, { term: "yaz", course: "YMU414" });
});

test("bağlam çıkarımı: belirsiz ifadeler bağlam üretmez", () => {
  for (const q of ["2021 staj yönergesi neyi değiştirdi?", "Raporu nasıl yazmalıyım?", "Güzel bir konu seçtim",
    "Bitirme için kaç AKTS gerekir?", "Bitirme ile ilgili belgeler", "Bitirme projesi 2026 takvimi", "2024-2026 arası"]) {
    assert.deepEqual(parseQuery(q).context, {}, q);
  }
});

test("istemci bağlamı sorudan çıkarılanı ezer", () => {
  assert.deepEqual(mergeContext({ curriculum: "2021", course: "YMU401" }, { course: "YMU414", term: undefined }),
    { curriculum: "2021", course: "YMU414" });
});

const doc = (id: string, o: Partial<DocumentMeta>): DocumentMeta => ({ id, title: id, url: `https://x/${id}`,
  docType: "takvim", status: "guncel", academicYear: null, term: null, validFrom: null, validUntil: null, ...o });
const DOCS: DocumentMeta[] = [
  doc("bitirme-guz", { academicYear: "2026-2027", term: "guz", validFrom: "2026-09-18", validUntil: "2027-01-31" }),
  doc("bitirme-bahar-eski", { status: "eski", academicYear: "2025-2026", term: "bahar", validFrom: "2026-02-13", validUntil: "2026-07-12" }),
  doc("akademik-v2", { academicYear: "2026-2027", validFrom: "2026-11-06", validUntil: "2027-10-03" }),
  doc("akademik-v1", { status: "eski", academicYear: "2026-2027", validFrom: "2026-07-13", validUntil: "2026-11-05" }),
  doc("ara-sinav", { academicYear: "2026-2027", term: "guz", validFrom: "2026-11-05", validUntil: "2026-11-24" }),
  doc("staj-guncel", { docType: "yonerge" }),
  doc("staj-eski", { docType: "yonerge", status: "eski", validFrom: "2021-03-18" }),
];
const kept = (ds: ReturnType<typeof decideDocuments>) => ds.filter((d) => d.kept).map((d) => d.documentId);

test("dönem verilmezse bugünün dönemi varsayılır ve yazılır", () => {
  const { scope, assumptions } = resolveScope({}, DOCS, "2026-12-16");
  assert.deepEqual(scope, { academicYear: "2026-2027", term: "guz", explicit: false });
  assert.match(assumptions[0]!, /2026-2027 Güz/);
  assert.deepEqual(kept(decideDocuments(DOCS, scope, "2026-12-16")), ["bitirme-guz", "akademik-v2", "ara-sinav", "staj-guncel"]);
});

test("geçerlilik bitişi boş dönemlik belge 'bugünün dönemi'ni belirlemez (süresiz sayılmaz)", () => {
  const docs = [doc("bitis-yok", { academicYear: "2027-2028", term: "guz", validFrom: "2026-01-01" })];
  const { scope } = resolveScope({}, docs, "2026-12-16");
  assert.deepEqual(scope, { academicYear: null, term: null, explicit: false });
  // Dönemi açıkça sorulursa tutulur ama iz uyarı taşır.
  const d = decideDocuments(docs, { academicYear: "2027-2028", term: "guz", explicit: true }, "2026-12-16")[0]!;
  assert.equal(d.kept, true);
  assert.match(d.reason, /geçerlilik bitişi belgede yok/);
});

test("eski dönem yalnızca açıkça sorulunca; yerine geçen sürüm varsa hiçbir zaman", () => {
  const explicitOld = resolveScope({ academicYear: "2025-2026", term: "bahar" }, DOCS, "2026-12-16").scope;
  assert.deepEqual(kept(decideDocuments(DOCS, explicitOld, "2026-12-16")), ["bitirme-bahar-eski", "staj-guncel"]);
  const explicitNow = resolveScope({ academicYear: "2026-2027" }, DOCS, "2026-12-16").scope;
  const ds = decideDocuments(DOCS, explicitNow, "2026-12-16");
  assert.deepEqual(kept(ds), ["bitirme-guz", "akademik-v2", "ara-sinav", "staj-guncel"]);
  assert.match(ds.find((d) => d.documentId === "akademik-v1")!.reason, /yerine geçen: akademik-v2/);
});

test("yalnızca dönem adı verilirse içinde bulunulan akademik yıl esas alınır", () => {
  const { scope, assumptions } = resolveScope({ term: "bahar" }, DOCS, "2026-12-16");
  assert.deepEqual(scope, { academicYear: "2026-2027", term: "bahar", explicit: true });
  assert.match(assumptions[0]!, /2026-2027/);
  assert.deepEqual(kept(decideDocuments(DOCS, scope, "2026-12-16")), ["akademik-v2", "staj-guncel"]);
  assert.equal(yearOf("2027-08-31"), "2026-2027");
  assert.equal(yearOf("2027-09-01"), "2027-2028");
});

const hit = (id: number, curricula: string[], courseCodes: string[] = []): Hit => ({ chunkId: id, documentId: "d",
  ordinal: id, title: "t", url: "u", section: null, curricula, courseCodes, text: "", score: 1,
  publishedAt: null, pageFrom: null, pageTo: null, docStatus: "guncel",
  vectorScore: null, vectorRank: null, keywordRank: null });

test("netleştirme: önce müfredat, sonra bitirme dersi; ayrışma yoksa sorulmaz", () => {
  const mixed = [hit(18, ["2018"]), hit(19, ["2021"], ["YMU414"]), hit(17, ["2021"], ["YMU401"])];
  assert.deepEqual(clarification(mixed, {})?.missing, ["curriculum"]);
  assert.deepEqual(clarification(mixed, {})?.options.map((o) => o.value), ["2021", "2018"]);
  const c = clarification(mixed.slice(1), { curriculum: "2021" });
  assert.deepEqual(c?.missing, ["course"]);
  assert.deepEqual(c?.options.map((o) => o.value), ["YMU401", "YMU414"]);
  assert.equal(clarification(mixed.slice(1), { curriculum: "2021", course: "YMU401" }), null);
  // En iyi pasaj genel (müfredattan bağımsız) ise soru sorulmaz.
  assert.equal(clarification([hit(1, []), ...mixed], {}), null);
  // Ders ara sınav kodu (bitirme dışı) netleştirme sebebi değildir.
  assert.equal(clarification([hit(2, [], ["YMU2101"]), hit(3, [], ["YMU403"])], {}), null);
});

test("filtre SQL'i vektör ve anahtar sözcükte aynı, belge listesi + müfredat devri + bitirme dersi", () => {
  for (const sql of [FILTERED_VECTOR_SQL, FILTERED_KEYWORD_SQL]) {
    assert.match(sql, /c\.document_id = ANY\(\$3::text\[\]\)/);
    assert.match(sql, /coalesce\(c\.curricula, d\.curricula\)/);
    assert.match(sql, /NOT \(coalesce\(c\.course_codes, '\{\}'\) && \$6::text\[\]\)/);
  }
  assert.match(FILTERED_KEYWORD_SQL, /to_tsvector\('turkish', tr_fts_norm\(\$1\)\)/);
});

test("anahtar sözcük sıralaması IDF ağırlıklı: ts_stat belge sıklığı, ln(N/df), başlık/gövde ayrımı yok, soru sözcükleri sorgudan atılır", () => {
  assert.match(FILTERED_KEYWORD_SQL, /ts_stat\('SELECT fts FROM chunks'\)/);
  assert.match(FILTERED_KEYWORD_SQL, /ln\(n\.n \/ s\.ndoc\)/);
  assert.match(FILTERED_KEYWORD_SQL, /sum\(w\.idf\) AS score/);
  assert.doesNotMatch(FILTERED_KEYWORD_SQL, /ts_rank/);
  assert.match(FILTERED_KEYWORD_SQL, /lex NOT IN \(SELECT unnest\(tsvector_to_array\(to_tsvector\('turkish', tr_fts_norm\('zaman kaç/);
});
