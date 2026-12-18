// Veritabanı bağlantısı: DATABASE_URL kök .env'den okunur (şifre koda girmez).
import { existsSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

export const ROOT = join(import.meta.dirname, "..", "..", "..");

export function loadEnv(): void {
  const file = join(ROOT, ".env");
  if (!process.env.DATABASE_URL && existsSync(file)) process.loadEnvFile(file);
}

export function createPool(): pg.Pool {
  loadEnv();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL tanımlı değil (.env.example'a bakın)");
  const pool = new pg.Pool({ connectionString: url, max: 4 });
  // Boştaki bir bağlantı koparsa (veritabanı durdu / yeniden başladı) pg havuzu 'error' olayı yayar; dinleyici yoksa Node süreci
  // çöker (canlı deneme, 18.12.2026). Günlüğe yazılır, süreç yaşar; sonraki sorgu yeni bağlantı açar, /health durumu gösterir.
  pool.on("error", (err) => console.error(`[db] boştaki bağlantı hatası (süreç devam ediyor): ${err.message}`));
  return pool;
}
