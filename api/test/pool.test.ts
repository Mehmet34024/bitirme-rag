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
