// Havuz hata dinleyicisi: boştaki bağlantı koptuğunda süreç çökmemeli (canlı deneme hatası, 18.12.2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPool } from "../src/db/pool.ts";

test("pg havuzu 'error' olayını dinler; boştaki bağlantı hatası süreci çökertmez", async () => {
  process.env.DATABASE_URL ??= "postgres://kullanici:sifre@127.0.0.1:1/yok";   // bağlanmaz; yalnız havuz nesnesi
  const pool = createPool();
  try {
    assert.ok(pool.listenerCount("error") >= 1);
    const errors: string[] = [];
    const orig = console.error;
    console.error = (m: string) => { errors.push(m); };
    try {
      // Dinleyici olmasaydı EventEmitter.emit("error") burada fırlatırdı (= üretimde "Unhandled 'error' event").
      assert.doesNotThrow(() => pool.emit("error", new Error("terminating connection due to administrator command"), {} as never));
    } finally { console.error = orig; }
    assert.match(errors[0] ?? "", /boştaki bağlantı hatası.*administrator command/);
  } finally { await pool.end(); }
});

// İlk kurulumda "npm run db:up" ardından "db:migrate", veritabanı initdb sonrası yeniden başlarken bağlanıp düşüyordu
// ("Connection terminated unexpectedly", sıfırdan kurulum denemesi 18.12.2026). Geçici hata yeniden denenir, kalıcı hata denenmez.
test("connectWithRetry geçici bağlantı hatasında yeniden dener, sonra bağlanır", async () => {
  const { connectWithRetry } = await import("../src/db/pool.ts");
  const hatalar = [new Error("Connection terminated unexpectedly"), Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" })];
  let cagri = 0;
  const sahte = { connect: async () => { cagri++; const h = hatalar.shift(); if (h) throw h; return "istemci" as never; } };
  const gunluk: string[] = [];
  const istemci = await connectWithRetry(sahte, { timeoutMs: 1000, delayMs: 5, log: (m) => gunluk.push(m) });
  assert.equal(istemci, "istemci");
  assert.equal(cagri, 3);
  assert.equal(gunluk.length, 2);
});

test("connectWithRetry kalıcı hatada (şifre yanlış) beklemeden fırlatır; süre dolunca son hatayı verir", async () => {
  const { connectWithRetry } = await import("../src/db/pool.ts");
  let cagri = 0;
  const sifre = { connect: async () => { cagri++; throw Object.assign(new Error("password authentication failed"), { code: "28P01" }); } };
  await assert.rejects(connectWithRetry(sifre, { timeoutMs: 1000, delayMs: 5, log: () => {} }), /password authentication failed/);
  assert.equal(cagri, 1);
  const hep = { connect: async () => { throw new Error("Connection terminated unexpectedly"); } };
  await assert.rejects(connectWithRetry(hep, { timeoutMs: 30, delayMs: 10, log: () => {} }), /Connection terminated/);
});
