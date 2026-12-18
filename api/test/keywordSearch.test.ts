// Anahtar sözcük araması testleri. Veritabanı testleri tek transaction içinde sahte belge ekler ve
// sonunda ROLLBACK yapar (gerçek veri değişmez). Veritabanı kapalıysa bu testler "skip" görünür.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type pg from "pg";
import { createPool, ROOT } from "../src/db/pool.ts";
import { KEYWORD_SQL, keywordSearch } from "../src/retrieval/keywordSearch.ts";

test("sorgu indeksteki sütunu ve aynı normalizasyonu kullanır, terimleri VEYA ile bağlar", () => {
  assert.match(KEYWORD_SQL, /plainto_tsquery\('turkish', tr_fts_norm\(\$1\)\)/);
  assert.match(KEYWORD_SQL, /replace\(plainto_tsquery\(.*\)::text, ' & ', ' \| '\)::tsquery/);
  assert.match(KEYWORD_SQL, /JOIN chunks c ON c\.fts @@ q\.q/);
  assert.match(KEYWORD_SQL, /ORDER BY score DESC, c\.id\s+LIMIT \$2/);
});

let pool: pg.Pool | undefined;
let client: pg.PoolClient | undefined;
try {
  pool = createPool();
  client = await pool.connect();
} catch (e) {
  console.warn(`Veritabanına bağlanılamadı, DB testleri atlanıyor: ${(e as Error).message}`);
}
const skip = !client && "veritabanı yok (npm run db:up)";

after(async () => {
  if (client) { await client.query("ROLLBACK"); client.release(); }
  await pool?.end();
});

// Gerçek külliyatta geçmeyen uydurma sözcükler: yalnızca test parçaları eşleşir.
const DOC = "test-fts-gecici";
if (client) {
  await client.query("BEGIN");
  await client.query(
    `INSERT INTO documents (id, title, url, doc_type, format, status, retrieved_at, content_sha256, raw_path)
     VALUES ($1, 'Test belgesi', 'https://example.invalid/test-fts', 'diger', 'html', 'guncel', now(), 'x', 'x')`, [DOC]);
  const rows: [number, string | null, string][] = [
    [1, null, "Kuzgunlar şırıngalı bir ışıldak ile ölçülür."],
    [2, null, "Yalnızca şırıngalı sözcüğü burada geçer."],
    [3, "ZIMBIRTI BÖLÜMÜ", "Bu parçada başka hiçbir uydurma sözcük yok."],
    [4, null, "Zımbırtı yalnızca metinde, başlıkta değil; uzun bir cümle ile birlikte duruyor."],
  ];
  for (const [ordinal, section, text] of rows) {
    await client.query("INSERT INTO chunks (document_id, ordinal, section_title, text) VALUES ($1, $2, $3, $4)",
      [DOC, ordinal, section, text]);
  }
}
const ordinals = async (q: string, k = 10) => {
  const hits = await keywordSearch(client!, q, k);
  const { rows } = await client!.query("SELECT id, ordinal FROM chunks WHERE document_id = $1", [DOC]);
  const byId = new Map(rows.map((r) => [Number(r.id), r.ordinal]));
  return hits.filter((h) => h.documentId === DOC).map((h) => byId.get(h.chunkId));
};

test("003 migration tekrar çalıştırılabilir (idempotent)", { skip }, async () => {
  const sql = readFileSync(join(ROOT, "db", "migrations", "003_chunks_fts.sql"), "utf8");
  await client!.query("SAVEPOINT m");
  await client!.query(sql);
  await client!.query("RELEASE SAVEPOINT m");
});

test("tr_fts_norm: I->ı, İ->i, sonra küçük harf", { skip }, async () => {
  const { rows } = await client!.query("SELECT tr_fts_norm('IŞIK İNCİ YARIYILI') AS n");
  assert.equal(rows[0].n, "ışık inci yarıyılı");
});

test("büyük/küçük harf ve İ/ı farkı eşleşmeyi bozmaz", { skip }, async () => {
  assert.deepEqual((await ordinals("ŞIRINGALI KUZGUNLAR")).sort(), [1, 2]);
  assert.deepEqual(await ordinals("ışıldak"), [1]);
  assert.deepEqual(await ordinals("IŞILDAK"), [1]);
});

test("terimler VEYA ile bağlanır; daha çok terim içeren parça üstte", { skip }, async () => {
  const got = await ordinals("şırıngalı kuzgunlar ne zaman ölçülecek");
  assert.equal(got[0], 1);
  assert.ok(got.includes(2), "yalnızca bir terim içeren parça da gelmeli");
});

test("bölüm başlığındaki terim metindekinden yüksek ağırlık alır", { skip }, async () => {
  assert.deepEqual(await ordinals("zımbırtı"), [3, 4]);
});

test("boş veya yalnızca durak sözcüklü sorgu sonuç döndürmez", { skip }, async () => {
  assert.deepEqual(await keywordSearch(client!, "   "), []);
  assert.deepEqual(await keywordSearch(client!, "ve ile için"), []);
});
