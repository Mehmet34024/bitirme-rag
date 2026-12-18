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

// Geçici bağlantı hataları: veritabanı açılıyor / ilk kurulumda (initdb) kendini yeniden başlatıyor / henüz dinlemiyor.
// Şifre hatası (28P01) gibi kalıcı hatalar geçici sayılmaz, beklemeden fırlatılır.
const TRANSIENT_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "EPIPE", "57P01", "57P03"]);

export function isTransientDbError(e: unknown): boolean {
  const err = e as { code?: string; message?: string };
  return (err.code !== undefined && TRANSIENT_CODES.has(err.code))
    || /Connection terminated|the database system is (starting up|shutting down)/i.test(err.message ?? "");
}

/** Havuzdan bağlantı alır; geçici hatada timeoutMs dolana kadar delayMs arayla yeniden dener
 *  (ilk "npm run db:up" sonrası "db:migrate" yarışı, sıfırdan kurulum denemesi 18.12.2026). */
export async function connectWithRetry(
  pool: Pick<pg.Pool, "connect">,
  { timeoutMs = 60_000, delayMs = 2_000, log = (m: string) => console.log(m) } = {},
): Promise<pg.PoolClient> {
  const bitis = Date.now() + timeoutMs;
  for (let deneme = 1; ; deneme++) {
    try {
      return await pool.connect();
    } catch (e) {
      if (!isTransientDbError(e) || Date.now() + delayMs > bitis) throw e;
      log(`[db] veritabanı henüz hazır değil (${(e as Error).message}); ${delayMs / 1000} sn sonra yeniden denenecek (deneme ${deneme})`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
