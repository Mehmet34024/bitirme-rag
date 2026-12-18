import { test } from "node:test";
import assert from "node:assert/strict";
import { passageText, toPgVector } from "../src/embedding/bgeM3.ts";
import { SEARCH_SQL } from "../src/retrieval/vectorSearch.ts";

test("passageText: belge adı + bölüm + metin; bölüm belge adıyla aynıysa tekrar edilmez", () => {
  assert.equal(passageText("Staj Yönergesi", "MADDE 8", "Metin"), "Staj Yönergesi\nMADDE 8\nMetin");
  assert.equal(passageText("Takvim", "Takvim", "Satır"), "Takvim\nSatır");
  assert.equal(passageText("Takvim", null, "Satır"), "Takvim\nSatır");
});

test("toPgVector: pgvector metin biçimi, sayı olmayan değeri reddeder", () => {
  assert.equal(toPgVector([0.5, -1, 0]), "[0.5,-1,0]");
  assert.throws(() => toPgVector([1, Number.NaN]));
});

test("arama sorgusu 002 HNSW indeksindeki ifadeyi kullanır", () => {
  assert.match(SEARCH_SQL, /FROM chunk_embeddings e\s+WHERE e\.model = '[^']+'\s+ORDER BY e\.embedding::vector\(1024\) <=> \$1::vector\(1024\)\s+LIMIT \$2/);
  assert.match(SEARCH_SQL, /e\.model = 'BAAI\/bge-m3'/);
});
