// Türkçe karaktersiz yazılmış soruyu külliyatın kendi sözcükleriyle düzeltir ("final sinavlari" -> "final sınavları").
// Neden: canlı denemede (18.12.2026) öğrencinin hızlı yazımı ("butunleme ne zaman") hiç anahtar sözcük eşleşmesi
// üretmiyor, vektör benzerliği de eşiğin (0,5) altına düşüyordu -> "doğrulanmış cevap yok".
// Kural (dar tutuldu): yalnızca soruda HİÇ Türkçe özel harf (çğıöşü) yoksa çalışır. Her sözcük için ASCII katlanmış
// biçimi aynı olan ve külliyatta Türkçe harf içeren en sık sözcük aday olur; aday, sözcüğün kendisinden (külliyatta)
// daha sıksa yerine konur. Sözlük/kural tablosu yok: yalnız külliyatın sözcük sıklığı.
import type pg from "pg";

const TR_SPECIAL = /[çğıöşüÇĞİÖŞÜ]/;
const lowerTr = (s: string): string => s.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
export const foldTr = (s: string): string =>
  s.replace(/[çÇ]/g, "c").replace(/[ğĞ]/g, "g").replace(/[ıİ]/g, "i").replace(/[öÖ]/g, "o").replace(/[şŞ]/g, "s").replace(/[üÜ]/g, "u");

export interface Vocabulary { count: Map<string, number>; best: Map<string, string> }

/** Metinlerden sözlük: sözcük sıklığı + katlanmış biçim -> Türkçe harfli en sık sözcük. */
export function buildVocabulary(texts: Iterable<string>): Vocabulary {
  const count = new Map<string, number>();
  for (const t of texts) for (const w of lowerTr(t).match(/\p{L}+/gu) ?? []) count.set(w, (count.get(w) ?? 0) + 1);
  const best = new Map<string, string>();
  for (const [w, n] of count) {
    if (!TR_SPECIAL.test(w)) continue;
    const f = foldTr(w), cur = best.get(f);
    if (cur === undefined || n > count.get(cur)! || (n === count.get(cur)! && w < cur)) best.set(f, w);
  }
  return { count, best };
}

/** Soru Türkçe harf içeriyorsa aynen döner; değilse sözcük sözcük düzeltir. */
export function restoreTurkish(question: string, vocab: Vocabulary): string {
  if (TR_SPECIAL.test(question)) return question;
  return question.replace(/\p{L}+/gu, (word) => {
    const w = lowerTr(word), cand = vocab.best.get(foldTr(w));   // "MUFREDATI" -> "mufredatı" -> katlanınca "mufredati"
    if (!cand || (vocab.count.get(cand) ?? 0) <= (vocab.count.get(w) ?? 0)) return word;
    return cand;
  });
}

let cached: Promise<Vocabulary> | null = null;
/** Külliyat sözlüğü süreç başına bir kez okunur (500 parça; ingest sonrası API yeniden başlatılır). */
export function loadVocabulary(db: pg.Pool | pg.PoolClient): Promise<Vocabulary> {
  cached ??= db.query(`SELECT coalesce(section_title, '') || ' ' || text AS t FROM chunks UNION ALL SELECT title FROM documents`)
    .then(({ rows }) => buildVocabulary(rows.map((r) => r.t as string)))
    .catch((e) => { cached = null; throw e; });
  return cached;
}
