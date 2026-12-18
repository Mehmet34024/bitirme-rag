// Migration aracı: db/migrations/NNN_*.sql dosyalarını sırayla, her biri ayrı transaction'da uygular
// ve schema_migrations tablosuna yazar. Çalıştır: npm run db:migrate
//
// Not: docker-compose ilk açılışta (boş volume) aynı klasörü initdb ile çalıştırır. Bu yüzden:
//  - 001 tablosu zaten varsa (documents) 001 çalıştırılmadan "uygulandı" diye işaretlenir (taban çizgisi);
//  - 002 ve sonrası İDEMPOTENT yazılmalıdır (IF NOT EXISTS), initdb'de çalışmış olsa da tekrar zararsızdır.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { connectWithRetry, createPool, ROOT } from "./pool.ts";

const DIR = join(ROOT, "db", "migrations");

async function main(): Promise<void> {
  const pool = createPool();
  const client = await connectWithRetry(pool);
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Map<string, string>(
      (await client.query("SELECT name, sha256 FROM schema_migrations")).rows.map((r) => [r.name, r.sha256]));
    const files = readdirSync(DIR).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
    for (const name of files) {
      const sql = readFileSync(join(DIR, name), "utf8");
      const sha = createHash("sha256").update(sql).digest("hex");
      if (done.has(name)) {
        if (done.get(name) !== sha) console.warn(`UYARI: ${name} uygulandıktan sonra değişmiş (yeni migration yazın)`);
        continue;
      }
      await client.query("BEGIN");
      try {
        const baseline = name.startsWith("001_") &&
          (await client.query("SELECT to_regclass('public.documents') IS NOT NULL AS ok")).rows[0].ok;
        if (!baseline) await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name, sha256) VALUES ($1, $2)", [name, sha]);
        await client.query("COMMIT");
        console.log(`${name}: ${baseline ? "zaten kurulu (initdb), işaretlendi" : "uygulandı"}`);
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`${name} uygulanamadı: ${(e as Error).message}`);
      }
    }
    console.log(`Migration tamam (${files.length} dosya).`);
  } finally {
    client.release();
    await pool.end();
  }
}

await main();
